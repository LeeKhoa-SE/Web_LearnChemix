import { randomUUID } from "node:crypto";
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { GradebookExportJobDto } from "@learnchemix/api-contracts";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";

export const GRADEBOOK_EXPORT_QUEUE_KEY = "lc:queue:gradebook-export";
export const GRADEBOOK_EXPORT_STATUS_PREFIX = "lc:gradebook-export:";
const EXPORT_JOB_TTL_SECONDS = 900; // 15 phút

interface StoredExportJobRecord {
  jobId: string;
  groupId: string;
  teacherId: string;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
  downloadUrl: string | null;
  expiresAt: string | null;
  fileName: string | null;
  errorMessage: string | null;
}

/**
 * Điều phối yêu cầu xuất Excel bảng điểm sang Worker BullMQ/Redis (`apps/worker`).
 * - Chỉ chủ lớp `VERIFIED` mới được yêu cầu và tra cứu trạng thái job (chống IDOR).
 * - File Excel chỉ chứa `display_name` & điểm, thoát formula injection, tự xóa sau 15 phút.
 */
@Injectable()
export class GradebookExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async requestExport(
    teacher: AuthenticatedUser,
    groupId: string,
  ): Promise<GradebookExportJobDto> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      select: { id: true, ownerId: true },
    });
    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy lớp học.",
      });
    }
    if (group.ownerId !== teacher.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền xuất bảng điểm lớp của giáo viên khác.",
      });
    }

    const jobId = randomUUID();
    const record: StoredExportJobRecord = {
      jobId,
      groupId,
      teacherId: teacher.userId,
      status: "QUEUED",
      downloadUrl: null,
      expiresAt: null,
      fileName: null,
      errorMessage: null,
    };

    const client = this.redis.getClient();
    await client.set(
      `${GRADEBOOK_EXPORT_STATUS_PREFIX}${jobId}`,
      JSON.stringify(record),
      "EX",
      EXPORT_JOB_TTL_SECONDS,
    );
    await client.rpush(
      GRADEBOOK_EXPORT_QUEUE_KEY,
      JSON.stringify({ jobId, groupId, teacherId: teacher.userId }),
    );

    return {
      jobId: record.jobId,
      groupId: record.groupId,
      status: record.status,
      downloadUrl: null,
      expiresAt: null,
      fileName: null,
      errorMessage: null,
    };
  }

  async getExportStatus(
    teacher: AuthenticatedUser,
    jobId: string,
  ): Promise<GradebookExportJobDto> {
    const client = this.redis.getClient();
    const raw = await client.get(`${GRADEBOOK_EXPORT_STATUS_PREFIX}${jobId}`);
    if (!raw) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy yêu cầu xuất bảng điểm hoặc tệp đã hết hạn.",
      });
    }

    const record = JSON.parse(raw) as StoredExportJobRecord;
    if (record.teacherId !== teacher.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền tải tệp bảng điểm của giáo viên khác.",
      });
    }

    return {
      jobId: record.jobId,
      groupId: record.groupId,
      status: record.status,
      downloadUrl: record.downloadUrl,
      expiresAt: record.expiresAt,
      fileName: record.fileName,
      errorMessage: record.errorMessage,
    };
  }
}
