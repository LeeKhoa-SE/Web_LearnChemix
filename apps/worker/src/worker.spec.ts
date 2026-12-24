import { randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import { parseWorkerEnv } from "@learnchemix/shared-validation";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import { AnalyticsAggregationService } from "./analytics/analytics-aggregation.service";
import { WorkerAppModule } from "./app.module";
import { buildBullConnectionOptions, WorkerEnvService } from "./config/env";
import { ExpireGameSessionsService } from "./games/expire-game-sessions.service";
import { LeaderboardSnapshotService } from "./groups-realtime/leaderboard-snapshot.service";
import { RoomTimeoutMaintenanceService } from "./groups-realtime/room-timeout-maintenance.service";
import { SubscriptionMaintenanceService } from "./monetization/subscription-maintenance.service";
import { ExpireQuizAttemptsService } from "./quizzes/expire-quiz-attempts.service";
import { GradebookExportWorker } from "./teachers/gradebook-export.worker";

describe("Worker Bootstrap, Env & Overdue Cleanup", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it("khởi tạo WorkerAppModule kèm ExpireGameSessionsService và ExpireQuizAttemptsService thành công", async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      DATABASE_URL:
        originalEnv["DATABASE_URL"] ??
        "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev",
      REDIS_URL: originalEnv["REDIS_URL"] ?? "redis://localhost:6379",
    };

    const ctx = await NestFactory.createApplicationContext(WorkerAppModule, {
      logger: false,
    });
    try {
      const env = ctx.get(WorkerEnvService);
      const redis = new URL(originalEnv["REDIS_URL"] ?? "redis://localhost:6379");
      expect(env.nodeEnv).toBe("test");
      expect(env.timezone).toBe("Asia/Ho_Chi_Minh");
      expect(ctx.get(ExpireGameSessionsService)).toBeDefined();
      expect(ctx.get(ExpireQuizAttemptsService)).toBeDefined();
      expect(buildBullConnectionOptions(env.redisUrl)).toMatchObject({
        host: redis.hostname,
        port: Number(redis.port || 6379),
      });
    } finally {
      await ctx.close();
    }
  });

  it("dùng cổng 6379 khi URL Redis không chỉ định cổng", () => {
    expect(buildBullConnectionOptions("redis://localhost")).toEqual({
      host: "localhost",
      port: 6379,
    });
  });

  it("chuyển đúng quiz_attempts quá hạn sang TIMED_OUT trên PostgreSQL thật và giữ nguyên phiên còn hạn", async () => {
    const dbUrl =
      originalEnv["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev";
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      DATABASE_URL: dbUrl,
      REDIS_URL: originalEnv["REDIS_URL"] ?? "redis://localhost:6379",
    };

    const pool = new Pool({ connectionString: dbUrl });
    const runTag = randomUUID().slice(0, 8);
    const userId = randomUUID();
    const quizId = randomUUID();
    const overdueAttemptId = randomUUID();
    const activeAttemptId = randomUUID();

    try {
      const gradeRes = await pool.query<{ id: string }>(
        `SELECT id FROM grades WHERE code = 'GRADE_8' LIMIT 1`,
      );
      const gradeId = gradeRes.rows[0]!.id;

      await pool.query(
        `INSERT INTO users (id, auth_user_id, email, display_name, status, created_at, updated_at)
         VALUES ($1, $2, $3, 'Worker Quiz Test', 'ACTIVE', NOW(), NOW())`,
        [userId, randomUUID(), `worker-${runTag}@test.learnchemix.local`],
      );
      await pool.query(
        `INSERT INTO quizzes (id, creator_id, quiz_source, title, grade_id, difficulty_filter, visibility, question_count, status, created_at, updated_at)
         VALUES ($1, $2, 'CUSTOM_USER', 'Worker Timeout Test Quiz', $3, 'MIXED', 'PRIVATE', 1, 'PUBLISHED', NOW(), NOW())`,
        [quizId, userId, gradeId],
      );
      await pool.query(
        `INSERT INTO quiz_attempts (id, quiz_id, user_id, status, total_questions, started_at, expires_at)
         VALUES
           ($1, $3, $4, 'IN_PROGRESS', 1, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 minute'),
           ($2, $3, $4, 'IN_PROGRESS', 1, NOW(), NOW() + INTERVAL '30 minutes')`,
        [overdueAttemptId, activeAttemptId, quizId, userId],
      );

      const ctx = await NestFactory.createApplicationContext(WorkerAppModule, {
        logger: false,
      });
      const expireQuizService = ctx.get(ExpireQuizAttemptsService);

      const affected = await expireQuizService.expireOverdueAttemptsOnce();
      expect(affected).toBeGreaterThanOrEqual(1);

      const checkRes = await pool.query<{ id: string; status: string }>(
        `SELECT id, status FROM quiz_attempts WHERE id = ANY($1::uuid[])`,
        [[overdueAttemptId, activeAttemptId]],
      );
      const statusById = new Map(checkRes.rows.map((r) => [r.id, r.status]));
      expect(statusById.get(overdueAttemptId)).toBe("TIMED_OUT");
      expect(statusById.get(activeAttemptId)).toBe("IN_PROGRESS");

      await ctx.close();
    } finally {
      await pool.query(`DELETE FROM quiz_attempts WHERE id = ANY($1::uuid[])`, [
        [overdueAttemptId, activeAttemptId],
      ]);
      await pool.query(`DELETE FROM quizzes WHERE id = $1`, [quizId]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await pool.end();
    }
  });

  it("xuất bảng điểm ExcelJS thoát Formula Injection (=CMD), upload MinIO riêng tư, tải về đúng nội dung và xóa sạch", async () => {
    const dbUrl =
      originalEnv["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev";
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      DATABASE_URL: dbUrl,
      REDIS_URL: originalEnv["REDIS_URL"] ?? "redis://localhost:6379",
    };

    const pool = new Pool({ connectionString: dbUrl });
    const runTag = randomUUID().slice(0, 8);
    const teacherId = randomUUID();
    const studentId = randomUUID();
    const groupId = randomUUID();
    const assignmentId = randomUUID();
    const jobId = randomUUID();
    let uploadedKey: string | null = null;

    try {
      const gradeRes = await pool.query<{ id: string }>(
        `SELECT id FROM grades WHERE code = 'GRADE_8' LIMIT 1`,
      );
      const gradeId = gradeRes.rows[0]!.id;

      await pool.query(
        `INSERT INTO users (id, auth_user_id, email, display_name, status, created_at, updated_at)
         VALUES
           ($1, $3, $4, 'GV Export Test', 'ACTIVE', NOW(), NOW()),
           ($2, $5, $6, '=CMD|calc!A0', 'ACTIVE', NOW(), NOW())`,
        [
          teacherId,
          studentId,
          randomUUID(),
          `gv-exp-${runTag}@test.learnchemix.local`,
          randomUUID(),
          `hs-exp-${runTag}@test.learnchemix.local`,
        ],
      );
      await pool.query(
        `INSERT INTO study_groups (id, name, code_badge, grade_id, invite_code, owner_id, status, created_at)
         VALUES ($1, 'Lớp Excel Test', 'XL8', $2, $3, $4, 'ACTIVE', NOW())`,
        [groupId, gradeId, `XL${runTag.toUpperCase()}`, teacherId],
      );
      await pool.query(
        `INSERT INTO group_members (id, group_id, user_id, member_role, membership_status, joined_at)
         VALUES ($1, $3, $4, 'OWNER', 'ACTIVE', NOW()), ($2, $3, $5, 'MEMBER', 'ACTIVE', NOW())`,
        [randomUUID(), randomUUID(), groupId, teacherId, studentId],
      );
      await pool.query(
        `INSERT INTO group_assignments (id, group_id, teacher_id, assignment_type, target_id, title, status, created_at)
         VALUES ($1, $2, $3, 'QUIZ', $4, '+SUM(1,2) Quiz', 'OPEN', NOW())`,
        [assignmentId, groupId, teacherId, randomUUID()],
      );
      await pool.query(
        `INSERT INTO assignment_submissions (id, assignment_id, student_id, status, score_10, submitted_at)
         VALUES ($1, $2, $3, 'SUBMITTED', 9.25, NOW())`,
        [randomUUID(), assignmentId, studentId],
      );

      const ctx = await NestFactory.createApplicationContext(WorkerAppModule, {
        logger: false,
      });
      const worker = ctx.get(GradebookExportWorker);
      const result = await worker.processSingleExport({
        jobId,
        groupId,
        teacherId,
      });
      uploadedKey = result.storageKey;

      expect(result.downloadUrl).toContain("X-Amz-Signature");
      const dlRes = await fetch(result.downloadUrl);
      expect(dlRes.status).toBe(200);
      const buf = Buffer.from(await dlRes.arrayBuffer());

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const sheet = wb.getWorksheet("BangDiem")!;
      expect(sheet.getRow(1).getCell(3).value).toBe("'+SUM(1,2) Quiz");
      expect(sheet.getRow(2).getCell(2).value).toBe("'=CMD|calc!A0");
      expect(sheet.getRow(2).getCell(3).value).toBe(9.25);
      // Không được chứa email học sinh trong toàn bộ file Excel
      expect(JSON.stringify(sheet.getRow(2).values)).not.toContain("@test.");

      await worker.deleteExportObject(uploadedKey);
      uploadedKey = null;
      await ctx.close();
    } finally {
      await pool.query(`DELETE FROM assignment_submissions WHERE assignment_id = $1`, [assignmentId]);
      await pool.query(`DELETE FROM group_assignments WHERE id = $1`, [assignmentId]);
      await pool.query(`DELETE FROM group_members WHERE group_id = $1`, [groupId]);
      await pool.query(`DELETE FROM study_groups WHERE id = $1`, [groupId]);
      await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [[teacherId, studentId]]);
      await pool.end();
    }
  });

  it("hạ trạng thái user_subscriptions quá hạn sang EXPIRED và đóng giao dịch PENDING quá 30 phút", async () => {
    const dbUrl =
      originalEnv["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev";
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      DATABASE_URL: dbUrl,
      REDIS_URL: originalEnv["REDIS_URL"] ?? "redis://localhost:6379",
    };

    const pool = new Pool({ connectionString: dbUrl });
    const runTag = randomUUID().slice(0, 8);
    const userId = randomUUID();
    const expiredSubId = randomUUID();
    const pendingSubId = randomUUID();
    const staleTxId = randomUUID();

    try {
      const planRes = await pool.query<{ id: string }>(
        `SELECT id FROM subscription_plans WHERE code = 'STUDENT_PREMIUM' LIMIT 1`,
      );
      const planId = planRes.rows[0]!.id;

      await pool.query(
        `INSERT INTO users (id, auth_user_id, email, display_name, status, created_at, updated_at)
         VALUES ($1, $2, $3, 'Worker Sub Test', 'ACTIVE', NOW(), NOW())`,
        [userId, randomUUID(), `worker-sub-${runTag}@test.learnchemix.local`],
      );
      await pool.query(
        `INSERT INTO user_subscriptions (id, user_id, plan_id, billing_cycle, status, starts_at, expires_at, auto_renew, created_at)
         VALUES
           ($1, $3, $4, 'MONTHLY', 'ACTIVE', NOW() - INTERVAL '31 days', NOW() - INTERVAL '1 minute', false, NOW() - INTERVAL '31 days'),
           ($2, $3, $4, 'MONTHLY', 'PENDING_PAYMENT', NOW() - INTERVAL '45 minutes', NOW() + INTERVAL '30 days', false, NOW() - INTERVAL '45 minutes')`,
        [expiredSubId, pendingSubId, userId, planId],
      );
      await pool.query(
        `INSERT INTO payment_transactions (id, user_id, subscription_id, provider, provider_txn_ref, amount_vnd, status, created_at)
         VALUES ($1, $2, $3, 'VNPAY', $4, 49000, 'PENDING', NOW() - INTERVAL '45 minutes')`,
        [staleTxId, userId, pendingSubId, `LC-STALE-${runTag}`],
      );

      const ctx = await NestFactory.createApplicationContext(WorkerAppModule, {
        logger: false,
      });
      const subMaint = ctx.get(SubscriptionMaintenanceService);
      const res = await subMaint.runMaintenanceOnce();
      expect(res.expiredSubscriptions).toBeGreaterThanOrEqual(1);
      expect(res.failedStalePayments).toBeGreaterThanOrEqual(1);

      const subCheck = await pool.query<{ id: string; status: string }>(
        `SELECT id, status FROM user_subscriptions WHERE id = ANY($1::uuid[])`,
        [[expiredSubId, pendingSubId]],
      );
      const subMap = new Map(subCheck.rows.map((r) => [r.id, r.status]));
      expect(subMap.get(expiredSubId)).toBe("EXPIRED");
      expect(subMap.get(pendingSubId)).toBe("CANCELLED");

      const txCheck = await pool.query<{ status: string }>(
        `SELECT status FROM payment_transactions WHERE id = $1`,
        [staleTxId],
      );
      expect(txCheck.rows[0]?.status).toBe("FAILED");

      await ctx.close();
    } finally {
      await pool.query(`DELETE FROM payment_transactions WHERE id = $1`, [staleTxId]);
      await pool.query(`DELETE FROM user_subscriptions WHERE id = ANY($1::uuid[])`, [
        [expiredSubId, pendingSubId],
      ]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await pool.end();
    }
  });

  it("chạy idempotent 3 Worker GĐ3 trên Postgres thật: dọn phòng quá hạn 30p, chốt leaderboard_snapshots và tổng hợp analytics_daily_summary", async () => {
    const dbUrl =
      originalEnv["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev";
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      DATABASE_URL: dbUrl,
      REDIS_URL: originalEnv["REDIS_URL"] ?? "redis://localhost:6379",
    };

    const ctx = await NestFactory.createApplicationContext(WorkerAppModule, {
      logger: false,
    });
    try {
      const roomMaint = ctx.get(RoomTimeoutMaintenanceService);
      const snapService = ctx.get(LeaderboardSnapshotService);
      const analyticsAgg = ctx.get(AnalyticsAggregationService);

      const cancelled = await roomMaint.cancelInactiveRoomsOnce();
      expect(cancelled).toBeGreaterThanOrEqual(0);

      // Chạy snapshot 2 lần liên tiếp để chứng minh idempotency (không lỗi trùng khóa UNIQUE)
      await snapService.captureCurrentWeekSnapshotsOnce();
      const snap2 = await snapService.captureCurrentWeekSnapshotsOnce();
      expect(snap2).toBeGreaterThanOrEqual(0);

      // Tổng hợp analytics_daily_summary 2 lần liên tiếp idempotent
      const agg1 = await analyticsAgg.aggregateDateOnce("2026-12-18");
      const agg2 = await analyticsAgg.aggregateDateOnce("2026-12-18");
      expect(agg1.metricDate).toBe("2026-12-18");
      expect(agg2.metricDate).toBe("2026-12-18");
      expect(agg2.subscriptionRevenueVnd).toBeGreaterThanOrEqual(0);
      expect(agg2.adRevenueVnd).toBeGreaterThanOrEqual(0);
    } finally {
      await ctx.close();
    }
  });

  it("từ chối khởi động khi thiếu REDIS_URL", () => {
    expect(() =>
      parseWorkerEnv({
        NODE_ENV: "development",
        DATABASE_URL:
          "postgresql://learnchemix:learnchemix_dev@localhost:5432/learnchemix_dev",
      }),
    ).toThrow(/Cấu hình Worker không hợp lệ/);
  });
});
