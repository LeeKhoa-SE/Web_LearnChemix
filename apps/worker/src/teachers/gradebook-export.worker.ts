import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { escapeExcelFormulaCell } from "@learnchemix/shared-validation";
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import ExcelJS from "exceljs";
import Redis from "ioredis";
import { Pool } from "pg";
import {
  WorkerEnvService,
  buildBullConnectionOptions,
} from "../config/env";

const EXPORT_POLL_QUEUE = "gradebook-export-maintenance";
const EXPORT_CLEANUP_QUEUE = "gradebook-export-cleanup";
const REDIS_EXPORT_QUEUE_KEY = "lc:queue:gradebook-export";
const REDIS_EXPORT_STATUS_PREFIX = "lc:gradebook-export:";
const SIGNED_URL_TTL_SECONDS = 300; // <= 5 phút theo lc-quiz-teacher
const AUTO_DELETE_DELAY_MS = 15 * 60 * 1000; // Tự xóa sau 15 phút

interface QueuedExportJob {
  jobId: string;
  groupId: string;
  teacherId: string;
}

interface GradebookExportBuildResult {
  buffer: Buffer;
  fileName: string;
  rowCount: number;
}

/**
 * BullMQ Worker xuất bảng điểm Excel cho Giáo viên (lc-quiz-teacher, QD-14, QD-22):
 * - Chỉ xuất tên hiển thị (display_name) và điểm (0 email, 0 PII thừa).
 * - Thoát ký tự đầu `= + - @ \t \r` bằng `escapeExcelFormulaCell` (chống Formula Injection).
 * - Upload lên bucket S3/MinIO riêng tư, cấp Signed URL <= 5 phút và tự xóa sau 15 phút.
 */
@Injectable()
export class GradebookExportWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GradebookExportWorker.name);
  private pool: Pool | null = null;
  private redis: Redis | null = null;
  private s3: S3Client | null = null;
  private pollQueue: Queue | null = null;
  private pollWorker: Worker | null = null;
  private cleanupQueue: Queue | null = null;
  private cleanupWorker: Worker | null = null;

  constructor(private readonly env: WorkerEnvService) {}

  private ensureClients(): { pool: Pool; redis: Redis; s3: S3Client } {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }
    if (!this.redis) {
      this.redis = new Redis(this.env.redisUrl, { maxRetriesPerRequest: 2 });
    }
    if (!this.s3) {
      this.s3 = new S3Client({
        endpoint: this.env.s3Endpoint,
        region: this.env.s3Region,
        forcePathStyle: true,
        credentials: {
          accessKeyId: this.env.s3AccessKey,
          secretAccessKey: this.env.s3SecretKey,
        },
      });
    }
    return { pool: this.pool, redis: this.redis, s3: this.s3 };
  }

  async onModuleInit(): Promise<void> {
    this.ensureClients();

    if (this.env.nodeEnv === "test") {
      return;
    }

    const connection = buildBullConnectionOptions(this.env.redisUrl);
    this.pollQueue = new Queue(EXPORT_POLL_QUEUE, { connection });
    this.cleanupQueue = new Queue(EXPORT_CLEANUP_QUEUE, { connection });

    this.pollWorker = new Worker(
      EXPORT_POLL_QUEUE,
      async () => {
        const processed = await this.drainQueuedExportsOnce();
        return { processed };
      },
      { connection },
    );

    this.cleanupWorker = new Worker(
      EXPORT_CLEANUP_QUEUE,
      async (job) => {
        const key = (job.data as { storageKey?: string }).storageKey;
        if (key) {
          await this.deleteExportObject(key);
        }
        return { deletedKey: key ?? null };
      },
      { connection },
    );

    await this.pollQueue.upsertJobScheduler(
      "poll-gradebook-exports-every-3s",
      { every: 3_000 },
      { name: "drain-gradebook-exports" },
    );
  }

  async drainQueuedExportsOnce(): Promise<number> {
    const { redis } = this.ensureClients();
    let count = 0;
    for (let i = 0; i < 10; i++) {
      const raw = await redis.lpop(REDIS_EXPORT_QUEUE_KEY);
      if (!raw) break;
      const payload = JSON.parse(raw) as QueuedExportJob;
      await this.processSingleExport(payload);
      count += 1;
    }
    return count;
  }

  async processSingleExport(job: QueuedExportJob): Promise<{
    storageKey: string;
    downloadUrl: string;
    fileName: string;
  }> {
    const { redis, s3 } = this.ensureClients();
    const statusKey = `${REDIS_EXPORT_STATUS_PREFIX}${job.jobId}`;

    try {
      await redis.set(
        statusKey,
        JSON.stringify({
          jobId: job.jobId,
          groupId: job.groupId,
          teacherId: job.teacherId,
          status: "PROCESSING",
          downloadUrl: null,
          expiresAt: null,
          fileName: null,
          errorMessage: null,
        }),
        "EX",
        900,
      );

      const built = await this.buildGradebookWorkbookBuffer(
        job.groupId,
        job.teacherId,
      );
      const storageKey = `exports/gradebooks/${job.groupId}/${job.jobId}.xlsx`;

      await this.ensureBucket(s3);
      await s3.send(
        new PutObjectCommand({
          Bucket: this.env.s3Bucket,
          Key: storageKey,
          Body: built.buffer,
          ContentType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );

      const downloadUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: this.env.s3Bucket,
          Key: storageKey,
        }),
        { expiresIn: SIGNED_URL_TTL_SECONDS },
      );
      const expiresAt = new Date(
        Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
      ).toISOString();

      await redis.set(
        statusKey,
        JSON.stringify({
          jobId: job.jobId,
          groupId: job.groupId,
          teacherId: job.teacherId,
          status: "COMPLETED",
          downloadUrl,
          expiresAt,
          fileName: built.fileName,
          errorMessage: null,
        }),
        "EX",
        900,
      );

      if (this.cleanupQueue) {
        await this.cleanupQueue.add(
          "delete-temp-gradebook",
          { storageKey },
          { delay: AUTO_DELETE_DELAY_MS, removeOnComplete: true },
        );
      }

      return { storageKey, downloadUrl, fileName: built.fileName };
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Lỗi xuất bảng điểm Excel.";
      this.logger.error(`Xuất bảng điểm job=${job.jobId} thất bại: ${msg}`);
      await redis.set(
        statusKey,
        JSON.stringify({
          jobId: job.jobId,
          groupId: job.groupId,
          teacherId: job.teacherId,
          status: "FAILED",
          downloadUrl: null,
          expiresAt: null,
          fileName: null,
          errorMessage: "Không thể tạo tệp bảng điểm. Vui lòng thử lại.",
        }),
        "EX",
        900,
      );
      throw error;
    }
  }

  async buildGradebookWorkbookBuffer(
    groupId: string,
    teacherId: string,
  ): Promise<GradebookExportBuildResult> {
    const { pool } = this.ensureClients();

    const groupRes = await pool.query<{
      id: string;
      name: string;
      code_badge: string;
      owner_id: string;
    }>(
      `SELECT id, name, code_badge, owner_id FROM study_groups WHERE id = $1`,
      [groupId],
    );
    const group = groupRes.rows[0];
    if (!group || group.owner_id !== teacherId) {
      throw new Error("Không có quyền xuất bảng điểm cho lớp này.");
    }

    const assignmentsRes = await pool.query<{ id: string; title: string }>(
      `SELECT id, title FROM group_assignments WHERE group_id = $1 ORDER BY created_at ASC`,
      [groupId],
    );
    const assignments = assignmentsRes.rows;

    const studentsRes = await pool.query<{
      user_id: string;
      display_name: string;
    }>(
      `SELECT gm.user_id, u.display_name
       FROM group_members gm
       INNER JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = $1 AND gm.membership_status = 'ACTIVE' AND gm.member_role = 'MEMBER'
       ORDER BY u.display_name ASC`,
      [groupId],
    );

    const subsRes = await pool.query<{
      assignment_id: string;
      student_id: string;
      status: string;
      score_10: string | null;
    }>(
      `SELECT s.assignment_id, s.student_id, s.status, s.score_10
       FROM assignment_submissions s
       INNER JOIN group_assignments a ON a.id = s.assignment_id
       WHERE a.group_id = $1`,
      [groupId],
    );

    const subMap = new Map<string, { status: string; score: number | null }>();
    for (const s of subsRes.rows) {
      subMap.set(`${s.student_id}:${s.assignment_id}`, {
        status: s.status,
        score: s.score_10 !== null ? Number(s.score_10) : null,
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "LearnChemix";
    workbook.created = new Date();
    const sheet = workbook.addWorksheet("BangDiem");

    // Chỉ có STT, Họ tên hiển thị (display_name) và điểm — 0 email, 0 PII thừa (lc-quiz-teacher)
    const headers = [
      "STT",
      "Học sinh (Tên hiển thị)",
      ...assignments.map((a) => escapeExcelFormulaCell(a.title)),
      "Điểm trung bình",
    ];
    sheet.addRow(headers);

    for (let idx = 0; idx < studentsRes.rows.length; idx++) {
      const stu = studentsRes.rows[idx]!;
      let sum = 0;
      let cnt = 0;
      const scores = assignments.map((a) => {
        const found = subMap.get(`${stu.user_id}:${a.id}`);
        if (!found || found.score === null) return "Chưa nộp";
        sum += found.score;
        cnt += 1;
        return found.status === "LATE"
          ? `${found.score.toFixed(2)} (Trễ)`
          : Number(found.score.toFixed(2));
      });
      const avg = cnt > 0 ? Number((sum / cnt).toFixed(2)) : "";
      sheet.addRow([
        idx + 1,
        escapeExcelFormulaCell(stu.display_name),
        ...scores,
        avg,
      ]);
    }

    const rawBuffer = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.from(rawBuffer as ArrayBuffer);
    const safeBadge = group.code_badge.replace(/[^A-Za-z0-9_-]/g, "");
    const fileName = `bang-diem-${safeBadge || "lop"}-${new Date().toISOString().slice(0, 10)}.xlsx`;

    return { buffer, fileName, rowCount: studentsRes.rows.length };
  }

  async deleteExportObject(storageKey: string): Promise<void> {
    const { s3 } = this.ensureClients();
    await s3.send(
      new DeleteObjectCommand({
        Bucket: this.env.s3Bucket,
        Key: storageKey,
      }),
    );
  }

  private async ensureBucket(s3: S3Client): Promise<void> {
    try {
      await s3.send(new HeadBucketCommand({ Bucket: this.env.s3Bucket }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: this.env.s3Bucket }));
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pollWorker) await this.pollWorker.close();
    if (this.cleanupWorker) await this.cleanupWorker.close();
    if (this.pollQueue) await this.pollQueue.close();
    if (this.cleanupQueue) await this.cleanupQueue.close();
    if (this.redis) await this.redis.quit();
    if (this.pool) await this.pool.end();
  }
}
