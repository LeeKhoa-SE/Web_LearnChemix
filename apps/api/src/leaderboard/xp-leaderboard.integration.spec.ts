import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  getGlobalAllLeaderboardKey,
  getGlobalWeeklyLeaderboardKey,
  getVietnamIsoWeekInfo,
} from "@learnchemix/shared-validation";
import {
  EducationLevel,
  GameDifficulty,
  GameLevelStatus,
  GameStepType,
  GradeCode,
  LessonStatus,
  RoleCode,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";
import { LeaderboardService } from "./leaderboard.service";

describe("XP Immutable Ledger, Streak, Redis Leaderboard & Tie-Break (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let leaderboardService: LeaderboardService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-xp-test-kid";
  const runPrefix = `t15-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let topicId: string;
  let lessonId: string;
  let lessonSlug: string;
  let lessonSectionId: string;
  let gameLevelId: string;
  let gameStepId: string;

  const actors = {} as Record<
    "studentA" | "studentB" | "superAdmin" | "contentEditor",
    { userId: string; authUserId: string; email: string }
  >;

  async function signToken(input: {
    authUserId: string;
    email: string;
    aal?: "aal1" | "aal2";
  }): Promise<string> {
    return new SignJWT({
      email: input.email,
      email_verified: true,
      aal: input.aal ?? "aal1",
      app_metadata: { provider: "email" },
    })
      .setProtectedHeader({ alg: "RS256", kid: keyId })
      .setSubject(input.authUserId)
      .setIssuer(jwksIssuer)
      .setAudience("authenticated")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(privateKey);
  }

  async function seedActor(params: {
    key: keyof typeof actors;
    roleCode: RoleCode;
    displayName: string;
  }): Promise<void> {
    const authUserId = randomUUID();
    const email = `${runPrefix}-${params.key}@test.learnchemix.local`;
    const role = await prisma.role.findUniqueOrThrow({
      where: { code: params.roleCode },
    });
    const user = await prisma.user.create({
      data: {
        authUserId,
        email,
        displayName: params.displayName,
        gradeId: grade8Id,
        status: UserStatus.ACTIVE,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date(),
        userRoles: { create: { roleId: role.id } },
        preferences: { create: { showOnGlobalLeaderboard: true } },
      },
    });
    actors[params.key] = { userId: user.id, authUserId, email };
  }

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = keyId;
    publicJwk.use = "sig";
    publicJwk.alg = "RS256";

    jwksServer = createServer((req, res) => {
      if (req.url === "/auth/v1/.well-known/jwks.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ keys: [publicJwk] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolveListen) => {
      jwksServer.listen(0, "127.0.0.1", () => resolveListen());
    });
    const addr = jwksServer.address() as AddressInfo;
    const baseSupabaseUrl = `http://127.0.0.1:${addr.port}`;
    jwksIssuer = `${baseSupabaseUrl}/auth/v1`;

    process.env["NODE_ENV"] = "test";
    process.env["APP_TIMEZONE"] = "Asia/Ho_Chi_Minh";
    process.env["API_PORT"] = "4006";
    process.env["CORS_ORIGINS"] = "http://localhost:3000";
    process.env["SWAGGER_ENABLED"] = "false";
    process.env["DATABASE_URL"] =
      process.env["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev?schema=public";
    process.env["REDIS_URL"] =
      process.env["REDIS_URL"] ?? "redis://localhost:6379";
    process.env["SUPABASE_URL"] = baseSupabaseUrl;
    process.env["SUPABASE_JWKS_URL"] = `${baseSupabaseUrl}/auth/v1/.well-known/jwks.json`;
    process.env["SUPABASE_JWT_AUDIENCE"] = "authenticated";

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = modRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    leaderboardService = app.get(LeaderboardService);

    const g8 = await prisma.grade.upsert({
      where: { code: GradeCode.GRADE_8 },
      update: {},
      create: {
        code: GradeCode.GRADE_8,
        name: "Lớp 8",
        level: EducationLevel.THCS,
        sortOrder: 8,
      },
    });
    grade8Id = g8.id;

    for (const code of Object.values(RoleCode)) {
      await prisma.role.upsert({
        where: { code },
        update: {},
        create: { code, name: code },
      });
    }

    await seedActor({
      key: "superAdmin",
      roleCode: RoleCode.SUPER_ADMIN,
      displayName: "Quản trị XP 1.5",
    });
    await seedActor({
      key: "contentEditor",
      roleCode: RoleCode.CONTENT_EDITOR,
      displayName: "Biên tập 1.5",
    });
    await seedActor({
      key: "studentA",
      roleCode: RoleCode.STUDENT,
      displayName: `HS Đạt Trước ${runPrefix}`,
    });
    await seedActor({
      key: "studentB",
      roleCode: RoleCode.STUDENT,
      displayName: `HS Đạt Sau ${runPrefix}`,
    });

    const topic = await prisma.topic.create({
      data: {
        gradeId: grade8Id,
        slug: `${runPrefix}-xp-topic`,
        title: "Chuyên đề Test XP 1.5",
      },
    });
    topicId = topic.id;

    lessonSlug = `${runPrefix}-lesson-xp`;
    const lesson = await prisma.lesson.create({
      data: {
        topicId,
        slug: lessonSlug,
        title: "[TEST] Bài học cộng 40 XP",
        summary: "Bài học kiểm thử cấp XP 1 lần qua sổ cái bất biến.",
        estimatedMinutes: 10,
        xpReward: 40,
        status: LessonStatus.PUBLISHED,
        authorId: actors.superAdmin.userId,
        publishedAt: new Date(),
        sections: {
          create: {
            orderIndex: 1,
            title: "Mục 1 duy nhất",
            contentMarkdown: "Nội dung kiểm thử hoàn thành bài học.",
          },
        },
      },
      include: { sections: true },
    });
    lessonId = lesson.id;
    lessonSectionId = lesson.sections[0]!.id;

    const lvl = await prisma.gameLevel.create({
      data: {
        topicId,
        authorId: actors.superAdmin.userId,
        slug: `${runPrefix}-game-xp`,
        title: "[TEST] Màn Game cộng 60 XP",
        description: "Màn game 1 bước để kiểm thử cấp XP qua sổ cái và chống cày XP.",
        difficulty: GameDifficulty.EASY,
        unlockOrder: 99,
        baseXp: 60,
        status: GameLevelStatus.PUBLISHED,
        steps: {
          create: {
            stepOrder: 1,
            stepType: GameStepType.VIDEO_INTRO,
            title: "Xác nhận hoàn thành",
            instruction: "Xác nhận để hoàn thành màn kiểm thử.",
            sceneConfig: { visualStateBefore: "IDLE_BEAKER" },
            stepXp: 0,
          },
        },
      },
      include: { steps: true },
    });
    gameLevelId = lvl.id;
    gameStepId = lvl.steps[0]!.id;
  });

  afterAll(async () => {
    if (redis) {
      const keys = await redis.getClient().keys("rl:*");
      if (keys.length > 0) {
        await redis.getClient().del(...keys);
      }
      const { periodKey } = getVietnamIsoWeekInfo();
      const userIds = Object.values(actors).map((a) => a.userId);
      if (userIds.length > 0) {
        await redis.getClient().zrem(getGlobalAllLeaderboardKey(), ...userIds);
        await redis
          .getClient()
          .zrem(getGlobalWeeklyLeaderboardKey(periodKey), ...userIds);
      }
    }
    if (prisma) {
      const userIds = Object.values(actors).map((a) => a.userId);
      if (userIds.length > 0) {
        await prisma.gameSessionAnswer.deleteMany({
          where: { gameSession: { userId: { in: userIds } } },
        });
        await prisma.gameSession.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.userGameUnlock.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.userLessonProgress.deleteMany({
          where: { userId: { in: userIds } },
        });
      }
      if (gameLevelId) {
        await prisma.gameLevel.deleteMany({ where: { id: gameLevelId } });
      }
      if (lessonId) {
        await prisma.lessonSection.deleteMany({ where: { lessonId } });
        await prisma.lesson.deleteMany({ where: { id: lessonId } });
      }
      if (topicId) {
        await prisma.topic.deleteMany({ where: { id: topicId } });
      }
    }
    if (app) {
      await app.close();
    }
    if (jwksServer) {
      await new Promise<void>((res) => jwksServer.close(() => res()));
    }
  });

  it("hoàn thành bài học (1x) + hoàn thành game (chơi lại 0 XP) ghi đúng sổ cái bất biến xp_transactions và kích hoạt trigger chặn UPDATE/DELETE", async () => {
    const tokenA = await signToken(actors.studentA);

    // 1. Hoàn thành bài học 100% -> +40 XP (LESSON_COMPLETE)
    await request(app.getHttpServer())
      .post(`/api/lessons/${lessonSlug}/progress`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        completedSectionIds: [lessonSectionId],
        lastSectionId: lessonSectionId,
      })
      .expect(200);

    // Nộp lại tiến độ 100% lần 2 -> không cộng trùng XP
    await request(app.getHttpServer())
      .post(`/api/lessons/${lessonSlug}/progress`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        completedSectionIds: [lessonSectionId],
        lastSectionId: lessonSectionId,
      })
      .expect(200);

    const streakAfterLesson = await request(app.getHttpServer())
      .get("/api/streaks/me")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(streakAfterLesson.body.data.totalXp).toBe(40);
    expect(streakAfterLesson.body.data.currentStreakDays).toBe(1);
    expect(streakAfterLesson.body.data.studiedToday).toBe(true);

    // 2. Hoàn thành màn Game -> +60 XP (GAME_SESSION) -> tổng 100 XP
    const sess1 = await request(app.getHttpServer())
      .post(`/api/games/levels/${gameLevelId}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sess1.body.data.id}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: gameStepId,
        requestId: "req_xp_game_1",
        payload: { acknowledged: true },
      })
      .expect(200);

    // Chơi lại màn Game lần 2 -> xpDelta = 0, tổng XP vẫn 100 (không cày XP)
    const sess2 = await request(app.getHttpServer())
      .post(`/api/games/levels/${gameLevelId}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const replayAns = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sess2.body.data.id}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: gameStepId,
        requestId: "req_xp_game_2",
        payload: { acknowledged: true },
      })
      .expect(200);
    expect(replayAns.body.data.completionSummary.xpDeltaAwarded).toBe(0);

    // Kiểm tra Dashboard W01 & lịch sử sổ cái
    const dashRes = await request(app.getHttpServer())
      .get("/api/users/me/dashboard")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(dashRes.body.data.streak.totalXp).toBe(100);
    expect(dashRes.body.data.completedLessonsCount).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.data.completedGameLevelsCount).toBeGreaterThanOrEqual(1);

    const txListRes = await request(app.getHttpServer())
      .get("/api/xp/me/transactions")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(txListRes.body.data).toHaveLength(2); // 1 LESSON_COMPLETE + 1 GAME_SESSION

    // 3. Kiểm chứng trigger bất biến trg_xp_transactions_immutable chặn UPDATE và DELETE
    const firstTxId: string = txListRes.body.data[0].id;
    await expect(
      prisma.$executeRaw`UPDATE xp_transactions SET xp_delta = 999 WHERE id = ${firstTxId}::uuid`,
    ).rejects.toThrow(/bất biến/i);
    await expect(
      prisma.$executeRaw`DELETE FROM xp_transactions WHERE id = ${firstTxId}::uuid`,
    ).rejects.toThrow(/bất biến/i);
  });

  it("16 lượt đọc đồng thời trả cùng thứ hạng và danh sách", async () => {
    const tokenA = await signToken(actors.studentA);
    const reads = await Promise.all(
      Array.from({ length: 16 }, () =>
        request(app.getHttpServer())
          .get("/api/leaderboard/global?period=all&limit=50")
          .set("Authorization", `Bearer ${tokenA}`)
          .expect(200),
      ),
    );
    const lbBeforeWipe = reads[0]!;
    expect(lbBeforeWipe.body.data.me).toBeDefined();
    for (const read of reads) {
      expect(read.body.data.entries).toEqual(lbBeforeWipe.body.data.entries);
      expect(read.body.data.me).toEqual(lbBeforeWipe.body.data.me);
    }
  });

  it("xếp hạng tie-break (đạt trước xếp trên), xóa Redis rồi dựng lại từ PostgreSQL giữ nguyên hạng, ẩn/khóa user loại ngay và không lộ email", async () => {
    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);
    const admin2fa = await signToken({ ...actors.superAdmin, aal: "aal2" });

    // Đợi 250ms để Student B đạt mốc 100 XP SAU Student A (kiểm chứng tie-break 100ms)
    await new Promise((r) => setTimeout(r, 250));

    await request(app.getHttpServer())
      .post(`/api/lessons/${lessonSlug}/progress`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        completedSectionIds: [lessonSectionId],
        lastSectionId: lessonSectionId,
      })
      .expect(200);
    const sessB = await request(app.getHttpServer())
      .post(`/api/games/levels/${gameLevelId}/sessions`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessB.body.data.id}/answers`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        stepId: gameStepId,
        requestId: "req_xp_game_b1",
        payload: { acknowledged: true },
      })
      .expect(200);

    // Cả A và B đều 100 XP -> A đạt trước phải xếp trên B trên cả all và weekly
    const lbBeforeWipe = await request(app.getHttpServer())
      .get("/api/leaderboard/global?period=all&limit=50")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);

    // Không bao giờ lộ email hay authUserId
    const rawLbJson = JSON.stringify(lbBeforeWipe.body);
    expect(rawLbJson).not.toContain(actors.studentA.email);
    expect(rawLbJson).not.toContain(actors.studentA.authUserId);
    expect(rawLbJson).not.toContain("@test.learnchemix.local");

    const entriesBefore: Array<{ userId: string; rank: number; xp: number }> =
      lbBeforeWipe.body.data.entries;
    const entryA = entriesBefore.find((e) => e.userId === actors.studentA.userId);
    const entryB = entriesBefore.find((e) => e.userId === actors.studentB.userId);
    expect(entryA).toBeDefined();
    expect(entryB).toBeDefined();
    expect(entryA!.xp).toBe(100);
    expect(entryB!.xp).toBe(100);
    expect(entryA!.rank).toBeLessThan(entryB!.rank);

    // XÓA SẠCH REDIS rồi dựng lại từ PostgreSQL -> thứ hạng và tie-break khôi phục y hệt!
    const { periodKey } = getVietnamIsoWeekInfo();
    await redis
      .getClient()
      .del(getGlobalAllLeaderboardKey(), getGlobalWeeklyLeaderboardKey(periodKey));
    expect(await redis.getClient().zcard(getGlobalAllLeaderboardKey())).toBe(0);

    const rebuildRes = await request(app.getHttpServer())
      .post("/api/admin/leaderboard/rebuild")
      .set("Authorization", `Bearer ${admin2fa}`)
      .expect(200);
    expect(rebuildRes.body.data.allTimeUsersIndexed).toBeGreaterThanOrEqual(2);

    const lbAfterRebuild = await request(app.getHttpServer())
      .get("/api/leaderboard/global?period=all&limit=50")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const entriesAfter: Array<{ userId: string; rank: number }> =
      lbAfterRebuild.body.data.entries;
    const entryAAfter = entriesAfter.find(
      (e) => e.userId === actors.studentA.userId,
    );
    const entryBAfter = entriesAfter.find(
      (e) => e.userId === actors.studentB.userId,
    );
    expect(entryAAfter!.rank).toBeLessThan(entryBAfter!.rank);

    // Tắt showOnGlobalLeaderboard của Student B -> loại khỏi BXH ngay lập tức
    await request(app.getHttpServer())
      .patch("/api/users/me/preferences")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ showOnGlobalLeaderboard: false })
      .expect(200);

    const lbOptOut = await request(app.getHttpServer())
      .get("/api/leaderboard/global?period=all&limit=50")
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(
      lbOptOut.body.data.entries.some(
        (e: { userId: string }) => e.userId === actors.studentB.userId,
      ),
    ).toBe(false);
    expect(lbOptOut.body.data.me.isListed).toBe(false);

    // Bật lại -> xuất hiện lại; sau đó SUPER_ADMIN khóa tài khoản -> loại ngay khỏi BXH
    await request(app.getHttpServer())
      .patch("/api/users/me/preferences")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ showOnGlobalLeaderboard: true })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/admin/users/${actors.studentB.userId}/status`)
      .set("Authorization", `Bearer ${admin2fa}`)
      .send({ status: "SUSPENDED", reason: "Kiểm thử loại tài khoản bị khóa khỏi BXH" })
      .expect(200);

    const lbSuspended = await request(app.getHttpServer())
      .get("/api/leaderboard/global?period=all&limit=50")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(
      lbSuspended.body.data.entries.some(
        (e: { userId: string }) => e.userId === actors.studentB.userId,
      ),
    ).toBe(false);
  });

  it("chỉ SUPER_ADMIN (2FA) được điều chỉnh XP (+/-), ghi audit log, chặn trừ âm và lỗi Redis không rollback PostgreSQL", async () => {
    const studentToken = await signToken(actors.studentA);
    const editor2fa = await signToken({ ...actors.contentEditor, aal: "aal2" });
    const adminNo2fa = await signToken({ ...actors.superAdmin, aal: "aal1" });
    const admin2fa = await signToken({ ...actors.superAdmin, aal: "aal2" });

    // Đường từ chối quyền (403)
    for (const token of [studentToken, editor2fa, adminNo2fa]) {
      await request(app.getHttpServer())
        .post(`/api/admin/users/${actors.studentA.userId}/xp-adjust`)
        .set("Authorization", `Bearer ${token}`)
        .send({ xpDelta: 25, reason: "Không đủ quyền điều chỉnh" })
        .expect(403);
    }

    // Chặn trừ làm âm tổng XP (400)
    await request(app.getHttpServer())
      .post(`/api/admin/users/${actors.studentA.userId}/xp-adjust`)
      .set("Authorization", `Bearer ${admin2fa}`)
      .send({ xpDelta: -5000, reason: "Kiểm thử chặn trừ vượt số dư XP" })
      .expect(400);

    // Cộng +50 rồi trừ -30 (thêm dòng âm, không sửa sổ cái cũ), kiểm chứng lỗi Redis không hủy Postgres
    const spySync = jest
      .spyOn(leaderboardService, "syncUserScores")
      .mockRejectedValueOnce(new Error("Simulated Redis outage"));

    const addRes = await request(app.getHttpServer())
      .post(`/api/admin/users/${actors.studentA.userId}/xp-adjust`)
      .set("Authorization", `Bearer ${admin2fa}`)
      .send({ xpDelta: 50, reason: "Bù điểm sự cố kỹ thuật có xác minh" })
      .expect(200);
    expect(addRes.body.data.newTotalXp).toBe(150);
    spySync.mockRestore();

    const deductRes = await request(app.getHttpServer())
      .post(`/api/admin/users/${actors.studentA.userId}/xp-adjust`)
      .set("Authorization", `Bearer ${admin2fa}`)
      .send({ xpDelta: -30, reason: "Thu hồi điểm cấp nhầm sau đối soát" })
      .expect(200);
    expect(deductRes.body.data.newTotalXp).toBe(120);

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        adminUserId: actors.superAdmin.userId,
        actionCode: "ADJUST_XP",
      },
    });
    expect(auditCount).toBeGreaterThanOrEqual(2);
  });

  it("đồng bộ hồ sơ đủ điều khoản (POST /api/auth/sync-profile) tự cập nhật lại BXH theo cài đặt showOnGlobalLeaderboard hiện có", async () => {
    const server = app.getHttpServer();
    const role = await prisma.role.findUniqueOrThrow({
      where: { code: RoleCode.STUDENT },
    });
    const extraUserIds: string[] = [];

    const createOAuthPendingUser = async (
      suffix: string,
      showOnGlobalLeaderboard: boolean,
    ) => {
      const authUserId = randomUUID();
      const email = `${runPrefix}-${suffix}@test.learnchemix.local`;
      const user = await prisma.user.create({
        data: {
          authUserId,
          email,
          displayName: `HS OAuth ${suffix}`,
          gradeId: grade8Id,
          status: UserStatus.ACTIVE,
          termsAcceptedAt: null,
          termsVersion: null,
          userRoles: { create: { roleId: role.id } },
          preferences: { create: { showOnGlobalLeaderboard } },
        },
      });
      extraUserIds.push(user.id);
      return { userId: user.id, authUserId, email };
    };

    try {
      const userOptIn = await createOAuthPendingUser("optin", true);
      const userOptOut = await createOAuthPendingUser("optout", false);
      const tokenOptIn = await signToken(userOptIn);
      const tokenOptOut = await signToken(userOptOut);

      // 1. User OAuth chưa đồng ý điều khoản hoàn thành bài học (+40 XP) -> chưa lên BXH
      await request(server)
        .post(`/api/lessons/${lessonSlug}/progress`)
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .send({
          completedSectionIds: [lessonSectionId],
          lastSectionId: lessonSectionId,
        })
        .expect(200);

      const lbBeforeTermsAll = await request(server)
        .get("/api/leaderboard/global?period=all&limit=50")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .expect(200);
      expect(lbBeforeTermsAll.body.data.me.isListed).toBe(false);
      expect(lbBeforeTermsAll.body.data.me.reasonIfUnlisted).toMatch(/điều khoản/i);
      expect(
        lbBeforeTermsAll.body.data.entries.some(
          (e: { userId: string }) => e.userId === userOptIn.userId,
        ),
      ).toBe(false);

      // 2. Đồng bộ hồ sơ KHÔNG có termsAccepted -> vẫn chưa lên BXH
      await request(server)
        .post("/api/auth/sync-profile")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .send({ displayName: `HS OAuth Đã Đổi Tên ${runPrefix}` })
        .expect(200);

      const lbStillUnlisted = await request(server)
        .get("/api/leaderboard/global?period=weekly&limit=50")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .expect(200);
      expect(lbStillUnlisted.body.data.me.isListed).toBe(false);

      // 3. Đồng bộ hồ sơ ĐỦ điều khoản (termsAccepted: true) -> tự động cập nhật lại hạng trên cả all & weekly
      await request(server)
        .post("/api/auth/sync-profile")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .send({ termsAccepted: true })
        .expect(200);

      const lbAfterTermsAll = await request(server)
        .get("/api/leaderboard/global?period=all&limit=50")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .expect(200);
      expect(lbAfterTermsAll.body.data.me.isListed).toBe(true);
      expect(lbAfterTermsAll.body.data.me.rank).not.toBeNull();
      expect(lbAfterTermsAll.body.data.me.xp).toBe(40);

      const lbAfterTermsWeekly = await request(server)
        .get("/api/leaderboard/global?period=weekly&limit=50")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .expect(200);
      expect(lbAfterTermsWeekly.body.data.me.isListed).toBe(true);
      expect(lbAfterTermsWeekly.body.data.me.rank).not.toBeNull();

      const dashboardRes = await request(server)
        .get("/api/users/me/dashboard")
        .set("Authorization", `Bearer ${tokenOptIn}`)
        .expect(200);
      expect(dashboardRes.body.data.globalRankAll).not.toBeNull();
      expect(dashboardRes.body.data.globalRankWeekly).not.toBeNull();
      expect(dashboardRes.body.data.weeklyXp).toBe(40);

      // 4. User đã tắt showOnGlobalLeaderboard -> sau khi đồng ý điều khoản vẫn không lên BXH
      await request(server)
        .post(`/api/lessons/${lessonSlug}/progress`)
        .set("Authorization", `Bearer ${tokenOptOut}`)
        .send({
          completedSectionIds: [lessonSectionId],
          lastSectionId: lessonSectionId,
        })
        .expect(200);

      await request(server)
        .post("/api/auth/sync-profile")
        .set("Authorization", `Bearer ${tokenOptOut}`)
        .send({ termsAccepted: true })
        .expect(200);

      const lbOptOutAfterTerms = await request(server)
        .get("/api/leaderboard/global?period=all&limit=50")
        .set("Authorization", `Bearer ${tokenOptOut}`)
        .expect(200);
      expect(lbOptOutAfterTerms.body.data.me.isListed).toBe(false);
      expect(
        lbOptOutAfterTerms.body.data.entries.some(
          (e: { userId: string }) => e.userId === userOptOut.userId,
        ),
      ).toBe(false);
    } finally {
      if (extraUserIds.length > 0) {
        const { periodKey } = getVietnamIsoWeekInfo();
        await redis.getClient().zrem(getGlobalAllLeaderboardKey(), ...extraUserIds);
        await redis
          .getClient()
          .zrem(getGlobalWeeklyLeaderboardKey(periodKey), ...extraUserIds);
        await prisma.userLessonProgress.deleteMany({
          where: { userId: { in: extraUserIds } },
        });
      }
    }
  });
});
