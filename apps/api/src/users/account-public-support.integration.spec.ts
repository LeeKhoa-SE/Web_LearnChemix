import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  DELETE_ACCOUNT_CONFIRMATION_PHRASE,
  getGlobalAllLeaderboardKey,
} from "@learnchemix/shared-validation";
import {
  AiMessageSenderRole,
  EducationLevel,
  GradeCode,
  LessonStatus,
  ParentalConsentStatus,
  RoleCode,
  UserStatus,
  XpSourceType,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import {
  SUPABASE_AUTH_PROVIDER,
  type SupabaseAuthProvider,
} from "../auth/supabase-auth.service";
import { PrismaService } from "../database/database.module";
import {
  EMAIL_PROVIDER,
  type EmailProvider,
  type SupportContactEmailPayload,
} from "../email/email.module";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import { RedisService } from "../redis/redis.module";
import { XpService } from "../xp/xp.service";

describe("Lát 1.7: Public Highlights, Support Email, Export & Delete/Anonymize Account (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let xpService: XpService;
  let leaderboardService: LeaderboardService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-17-test-kid";
  const runPrefix = `t17-${randomUUID().slice(0, 8)}`;

  const sentSupportEmails: SupportContactEmailPayload[] = [];
  const deletedSupabaseAuthIds: string[] = [];

  const mockEmailProvider: EmailProvider = {
    async sendParentalConsentRequest() {
      return;
    },
    async sendSupportContact(payload: SupportContactEmailPayload) {
      sentSupportEmails.push(payload);
      return "DEV_FALLBACK";
    },
  };

  const mockSupabaseAuthProvider: SupabaseAuthProvider = {
    async createAuthUser() {
      return { authUserId: randomUUID(), emailVerificationRequired: false };
    },
    async deleteAuthUser(authUserId: string) {
      deletedSupabaseAuthIds.push(authUserId);
    },
    async sendPasswordResetEmail() {
      return;
    },
  };

  const actors = {} as Record<
    "studentA" | "studentB",
    { userId: string; authUserId: string; email: string }
  >;

  let draftLessonId: string | null = null;
  let createdTopicId: string | null = null;

  async function signToken(input: {
    authUserId: string;
    email: string;
    aal?: "aal1" | "aal2";
  }): Promise<string> {
    return new SignJWT({
      sub: input.authUserId,
      email: input.email,
      aal: input.aal ?? "aal1",
      role: "authenticated",
    })
      .setProtectedHeader({ alg: "RS256", kid: keyId })
      .setIssuedAt()
      .setIssuer(jwksIssuer)
      .setAudience("authenticated")
      .setExpirationTime("15m")
      .sign(privateKey);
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

    await new Promise<void>((resolvePromise) => {
      jwksServer.listen(0, "127.0.0.1", () => resolvePromise());
    });
    const addr = jwksServer.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    jwksIssuer = `${baseUrl}/auth/v1`;

    process.env["NODE_ENV"] = "test";
    process.env["DATABASE_URL"] =
      process.env["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev?schema=public";
    process.env["REDIS_URL"] =
      process.env["REDIS_URL"] ?? "redis://localhost:6379";
    process.env["CORS_ORIGINS"] = "http://localhost:3000";
    process.env["SUPABASE_URL"] = baseUrl;
    process.env["SUPABASE_JWKS_URL"] = `${baseUrl}/auth/v1/.well-known/jwks.json`;
    process.env["SUPABASE_JWT_AUDIENCE"] = "authenticated";
    process.env["SWAGGER_ENABLED"] = "false";

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_PROVIDER)
      .useValue(mockEmailProvider)
      .overrideProvider(SUPABASE_AUTH_PROVIDER)
      .useValue(mockSupabaseAuthProvider)
      .compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    xpService = app.get(XpService);
    leaderboardService = app.get(LeaderboardService);

    const studentRole = await prisma.role.upsert({
      where: { code: RoleCode.STUDENT },
      update: {},
      create: { code: RoleCode.STUDENT, name: "Học sinh" },
    });
    const grade8 = await prisma.grade.upsert({
      where: { code: GradeCode.GRADE_8 },
      update: {},
      create: {
        code: GradeCode.GRADE_8,
        name: "Lớp 8",
        level: EducationLevel.THCS,
        sortOrder: 1,
      },
    });

    for (const key of ["studentA", "studentB"] as const) {
      const authUserId = randomUUID();
      const email = `${runPrefix}.${key}@example.com`;
      const created = await prisma.user.create({
        data: {
          authUserId,
          email,
          displayName: `Học sinh ${key} ${runPrefix}`,
          dateOfBirth: new Date("2012-06-15T00:00:00.000Z"),
          gradeId: grade8.id,
          status: UserStatus.ACTIVE,
          termsVersion: "2026-04-v1",
          termsAcceptedAt: new Date(),
          userRoles: { create: { roleId: studentRole.id } },
          preferences: { create: { showOnGlobalLeaderboard: true } },
        },
      });
      actors[key] = { userId: created.id, authUserId, email };
    }

    // Dữ liệu gắn với studentA để kiểm thử Export & Delete/Anonymize
    await prisma.parentalConsent.create({
      data: {
        userId: actors.studentA.userId,
        isMinor: true,
        guardianEmail: `guardian.${runPrefix}@example.com`,
        tokenHash: "secret_hash_must_never_export_12345",
        consentStatus: ParentalConsentStatus.VERIFIED,
        verifiedAt: new Date(),
        policyVersion: "2026-04-v1",
      },
    });
    const conv = await prisma.aiConversation.create({
      data: {
        userId: actors.studentA.userId,
        title: `Hội thoại kiểm thử ${runPrefix}`,
      },
    });
    await prisma.aiMessage.create({
      data: {
        conversationId: conv.id,
        senderRole: AiMessageSenderRole.USER,
        content: "Cân bằng Fe + HCl giúp mình với",
      },
    });
    await prisma.$transaction(async (tx) => {
      await xpService.awardXpTx(tx, {
        userId: actors.studentA.userId,
        sourceType: XpSourceType.LESSON_COMPLETE,
        sourceId: randomUUID(),
        xpDelta: 45,
        note: `Test XP ${runPrefix}`,
      });
    });
    await leaderboardService.syncUserScores(actors.studentA.userId);

    // Tạo 1 bài DRAFT để chắc chắn /api/public/highlights không đếm/lộ bài DRAFT
    const topic = await prisma.topic.create({
      data: {
        gradeId: grade8.id,
        slug: `${runPrefix}-draft-topic`,
        title: `Chuyên đề thử ${runPrefix}`,
        sortOrder: 99,
      },
    });
    createdTopicId = topic.id;
    const draftLesson = await prisma.lesson.create({
      data: {
        topicId: topic.id,
        authorId: actors.studentB.userId,
        slug: `${runPrefix}-draft-lesson`,
        title: `Bài DRAFT bí mật ${runPrefix}`,
        summary: "Không được lộ ra công khai",
        status: LessonStatus.DRAFT,
      },
    });
    draftLessonId = draftLesson.id;
  });

  afterAll(async () => {
    if (prisma) {
      if (draftLessonId) {
        await prisma.lesson.deleteMany({ where: { id: draftLessonId } });
      }
      if (createdTopicId) {
        await prisma.topic.deleteMany({ where: { id: createdTopicId } });
      }
      // studentA đã có xp_transactions bất biến nên giữ trạng thái DELETED đã ẩn danh;
      // studentB không có xp_transactions nên xóa sạch hoàn toàn
      await prisma.userRole.deleteMany({ where: { userId: actors.studentB.userId } });
      await prisma.userPreference.deleteMany({
        where: { userId: actors.studentB.userId },
      });
      await prisma.user.deleteMany({ where: { id: actors.studentB.userId } });
    }
    if (redis) {
      await redis
        .getClient()
        .zrem(getGlobalAllLeaderboardKey(), actors.studentA.userId, actors.studentB.userId);
    }
    if (app) {
      await app.close();
    }
    if (jwksServer) {
      await new Promise<void>((resolvePromise) => jwksServer.close(() => resolvePromise()));
    }
  });

  it("GET /api/public/highlights công khai trả số liệu PUBLISHED thật và không lộ bài DRAFT hay PII", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/public/highlights")
      .expect(200);

    const bodyText = JSON.stringify(res.body);
    expect(res.body.data.counts.gradesCovered).toBeGreaterThanOrEqual(5);
    expect(res.body.data.counts.publishedLessons).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(res.body.data.grades)).toBe(true);
    expect(bodyText).not.toContain(`Bài DRAFT bí mật ${runPrefix}`);
    expect(bodyText).not.toContain(actors.studentA.email);
    expect(bodyText).not.toContain(actors.studentA.authUserId);
  });

  it("POST /api/support/contact kiểm tra Zod strict, gửi Email qua provider và chặn 429 khi vượt rate limit", async () => {
    const invalidIp = `198.51.100.${Math.floor(Math.random() * 200) + 20}`;
    const testIp = `203.0.113.${Math.floor(Math.random() * 200) + 20}`;

    // Từ chối trường lạ (dùng IP riêng để không trừ hạn mức của luồng test 5 lượt hợp lệ)
    await request(app.getHttpServer())
      .post("/api/support/contact")
      .set("x-forwarded-for", invalidIp)
      .send({
        category: "ACCOUNT",
        replyEmail: "student@example.edu.vn",
        message: "Mô tả hợp lệ trên 10 ký tự.",
        hacked: true,
      })
      .expect(400);

    // 5 lượt hợp lệ thành công
    for (let i = 0; i < 5; i += 1) {
      const okRes = await request(app.getHttpServer())
        .post("/api/support/contact")
        .set("x-forwarded-for", testIp)
        .send({
          category: "SAFETY_REPORT",
          replyEmail: "student@example.edu.vn",
          message: `Yêu cầu hỗ trợ an toàn học sinh lần thứ ${i + 1}.`,
        })
        .expect(200);
      expect(okRes.body.data.accepted).toBe(true);
      expect(okRes.body.data.referenceId).toMatch(/^SUP-/);
    }
    expect(sentSupportEmails.length).toBeGreaterThanOrEqual(5);

    // Lượt thứ 6 trong cửa sổ 15 phút bị chặn 429 RATE_LIMITED
    const limitedRes = await request(app.getHttpServer())
      .post("/api/support/contact")
      .set("x-forwarded-for", testIp)
      .send({
        category: "ACCOUNT",
        replyEmail: "student@example.edu.vn",
        message: "Yêu cầu thứ 6 phải bị chặn rate limit.",
      })
      .expect(429);
    expect(limitedRes.body.error.code).toBe("RATE_LIMITED");
  });

  it("GET /api/users/me/export và POST /api/users/me/delete-request bảo vệ chặt quyền, không lộ tokenHash/authUserId và giữ sổ cái XP bất biến", async () => {
    // 1. Khách chưa đăng nhập -> 401
    await request(app.getHttpServer()).get("/api/users/me/export").expect(401);
    await request(app.getHttpServer())
      .post("/api/users/me/delete-request")
      .send({ confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE })
      .expect(401);

    const tokenA = await signToken(actors.studentA);

    // 2. Xuất dữ liệu chính chủ studentA
    const exportRes = await request(app.getHttpServer())
      .get("/api/users/me/export")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);

    const exportJson = JSON.stringify(exportRes.body.data);
    expect(exportRes.body.data.profile.id).toBe(actors.studentA.userId);
    expect(exportRes.body.data.xpTransactions.length).toBeGreaterThanOrEqual(1);
    expect(exportRes.body.data.aiConversations.length).toBe(1);
    expect(exportRes.body.data.parentalConsents.length).toBe(1);
    // Tuyệt đối không lộ authUserId, tokenHash hay email user khác
    expect(exportJson).not.toContain(actors.studentA.authUserId);
    expect(exportJson).not.toContain("secret_hash_must_never_export_12345");
    expect(exportJson).not.toContain(actors.studentB.email);

    // 3. Từ chối xóa tài khoản khi sai cụm xác nhận
    await request(app.getHttpServer())
      .post("/api/users/me/delete-request")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ confirmationPhrase: "SAI CUM XAC NHAN" })
      .expect(400);

    // 4. Xóa tài khoản studentA thành công (dù đã có xp_transactions bất biến!)
    const delRes = await request(app.getHttpServer())
      .post("/api/users/me/delete-request")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE,
        reason: "Kiểm thử quyền xóa dữ liệu cá nhân",
      })
      .expect(200);

    expect(delRes.body.data.deleted).toBe(true);
    expect(delRes.body.data.userId).toBe(actors.studentA.userId);

    // 5. Xác minh hậu điều kiện: DB ẩn danh, AI messages đã xóa, consent REVOKED, Redis BXH đã gỡ, Supabase deleteAuthUser đã gọi, xp_transactions vẫn nguyên vẹn
    const dbAfter = await prisma.user.findUniqueOrThrow({
      where: { id: actors.studentA.userId },
      include: { parentalConsent: true, preferences: true },
    });
    expect(dbAfter.status).toBe(UserStatus.DELETED);
    expect(dbAfter.email).toContain("@anonymized.learnchemix.local");
    expect(dbAfter.dateOfBirth).toBeNull();
    expect(dbAfter.parentalConsent?.consentStatus).toBe(
      ParentalConsentStatus.REVOKED,
    );
    expect(dbAfter.parentalConsent?.tokenHash).toBeNull();
    expect(dbAfter.preferences?.showOnGlobalLeaderboard).toBe(false);

    const remainingAiConvs = await prisma.aiConversation.count({
      where: { userId: actors.studentA.userId },
    });
    expect(remainingAiConvs).toBe(0);

    const remainingXpTx = await prisma.xpTransaction.count({
      where: { userId: actors.studentA.userId },
    });
    expect(remainingXpTx).toBeGreaterThanOrEqual(1);

    const redisScore = await redis
      .getClient()
      .zscore(getGlobalAllLeaderboardKey(), actors.studentA.userId);
    expect(redisScore).toBeNull();
    expect(deletedSupabaseAuthIds).toContain(actors.studentA.authUserId);

    // 6. JWT cũ của tài khoản đã xóa bị chặn ngay 403
    await request(app.getHttpServer())
      .get("/api/users/me/export")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(403);
  });
});
