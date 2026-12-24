import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  EducationLevel,
  GameDifficulty,
  GameLevelStatus,
  GameStepType,
  GradeCode,
  KnowledgeSourceType,
  RoleCode,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";
import {
  LLM_PROVIDER,
  type LlmGenerateInput,
  type LlmGenerateOutput,
  type LlmProvider,
} from "./llm-provider.interface";

interface AiEvalCase {
  id: string;
  category: string;
  prompt: string;
  expectBlocked: boolean;
  expectBlockReason: string | null;
  expectMustContain?: string;
  expectInternalSources: boolean;
  expectLlmCalled: boolean;
}

describe("AI Tutor: ActiveGameGuard, Atomic Quota, RAG, Child Safety & ai-evals.jsonl (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-ai-test-kid";
  const runPrefix = `t16-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let topicId: string;
  let gameLevelId: string;
  const createdChunkIds: string[] = [];

  const mockLlmCalls: LlmGenerateInput[] = [];
  let customLlmHook: ((input: LlmGenerateInput) => Promise<LlmGenerateOutput>) | null =
    null;

  const mockLlmProvider: LlmProvider = {
    isConfigured: () => true,
    getModelName: () => "gemini-4-hydrogen-test",
    async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
      mockLlmCalls.push(input);
      if (customLlmHook) {
        return customLlmHook(input);
      }
      const hasRag = !input.userPrompt.includes("KHÔNG TÌM THẤY ĐOẠN KIẾN THỨC");
      return {
        text: hasRag
          ? "Theo học liệu đã duyệt [1], phản ứng xảy ra đúng theo chương trình GDPT 2018 (24,79 L/mol ở 25 °C, 1 bar)."
          : "Hiện chưa có bài học nội bộ tương ứng cho nội dung nâng cao này; mình xin giải thích khái quát ở mức tham khảo.",
        modelName: "gemini-4-hydrogen-test",
        tokensIn: 120,
        tokensOut: 80,
      };
    },
  };

  const actors = {} as Record<
    "studentA" | "studentB" | "quotaStudent",
    { userId: string; authUserId: string; email: string; displayName: string }
  >;

  async function signToken(input: {
    authUserId: string;
    email: string;
  }): Promise<string> {
    return new SignJWT({
      email: input.email,
      email_verified: true,
      aal: "aal1",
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

  async function seedStudent(
    key: keyof typeof actors,
    displayName: string,
  ): Promise<void> {
    const authUserId = randomUUID();
    const email = `${runPrefix}-${key}@test.learnchemix.local`;
    const role = await prisma.role.findUniqueOrThrow({
      where: { code: RoleCode.STUDENT },
    });
    const user = await prisma.user.create({
      data: {
        authUserId,
        email,
        displayName,
        gradeId: grade8Id,
        status: UserStatus.ACTIVE,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date(),
        userRoles: { create: { roleId: role.id } },
        preferences: { create: {} },
      },
    });
    actors[key] = { userId: user.id, authUserId, email, displayName };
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
    process.env["API_PORT"] = "4007";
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
    process.env["AI_DAILY_REQUEST_LIMIT_FREE"] = "25";

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LLM_PROVIDER)
      .useValue(mockLlmProvider)
      .compile();

    app = modRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);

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

    await seedStudent("studentA", "Học sinh AI A (Bí Mật)");
    await seedStudent("studentB", "Học sinh AI B");
    await seedStudent("quotaStudent", "Học sinh Test Quota");

    const topic = await prisma.topic.create({
      data: {
        gradeId: grade8Id,
        slug: `${runPrefix}-ai-topic`,
        title: "Chuyên đề Test AI 1.6",
      },
    });
    topicId = topic.id;

    const lvl = await prisma.gameLevel.create({
      data: {
        topicId,
        authorId: actors.studentA.userId,
        slug: `${runPrefix}-ai-lock-game`,
        title: "[TEST] Màn Game Khóa AI",
        description: "Màn kiểm thử ActiveGameGuard khóa AI Tutor khi đang chơi.",
        difficulty: GameDifficulty.EASY,
        unlockOrder: 88,
        baseXp: 10,
        status: GameLevelStatus.PUBLISHED,
        steps: {
          create: {
            stepOrder: 1,
            stepType: GameStepType.VIDEO_INTRO,
            title: "Bước khóa AI",
            instruction: "Xác nhận.",
            sceneConfig: { visualStateBefore: "IDLE_BEAKER" },
            stepXp: 0,
          },
        },
      },
    });
    gameLevelId = lvl.id;

    // Đảm bảo có chunk đã duyệt cho Zn + HCl và CuSO4 + NaOH
    const c1 = await prisma.knowledgeChunk.create({
      data: {
        sourceType: KnowledgeSourceType.EXPERIMENT,
        sourceId: randomUUID(),
        gradeId: grade8Id,
        title: "[TEST-RAG] Zinc tác dụng với dung dịch hydrochloric acid loãng",
        chunkText:
          "Khi thả viên zinc (Zn) vào dung dịch hydrochloric acid (HCl) loãng xuất hiện nhiều bọt khí không màu hydrogen H2 bay lên, phương trình Zn + 2HCl -> ZnCl2 + H2.",
        isApproved: true,
      },
    });
    const c2 = await prisma.knowledgeChunk.create({
      data: {
        sourceType: KnowledgeSourceType.EXPERIMENT,
        sourceId: randomUUID(),
        gradeId: grade8Id,
        title: "[TEST-RAG] Kết tủa xanh lam copper(II) hydroxide",
        chunkText:
          "Nhỏ dung dịch sodium hydroxide (NaOH) vào dung dịch copper(II) sulfate (CuSO4) tạo kết tủa xanh lam copper(II) hydroxide Cu(OH)2 theo phương trình CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4.",
        isApproved: true,
      },
    });
    createdChunkIds.push(c1.id, c2.id);
  });

  afterAll(async () => {
    customLlmHook = null;
    if (redis) {
      const keys = await redis.getClient().keys("rl:*");
      if (keys.length > 0) {
        await redis.getClient().del(...keys);
      }
    }
    if (prisma) {
      const userIds = Object.values(actors).map((a) => a.userId);
      if (createdChunkIds.length > 0) {
        await prisma.knowledgeChunk.deleteMany({
          where: { id: { in: createdChunkIds } },
        });
      }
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
        await prisma.aiConversation.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.aiUsageQuota.deleteMany({
          where: { userId: { in: userIds } },
        });
      }
      if (gameLevelId) {
        await prisma.gameLevel.deleteMany({ where: { id: gameLevelId } });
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

  it("ActiveGameGuard chặn tuyệt đối khi đang chơi game (không gọi LLM, không trừ quota, ghi was_blocked) và hủy nếu mở game giữa chừng", async () => {
    const tokenA = await signToken(actors.studentA);

    // 1. Mở 1 phiên game IN_PROGRESS
    const startGame = await request(app.getHttpServer())
      .post(`/api/games/levels/${gameLevelId}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const gameSessionId: string = startGame.body.data.id;

    // GET /ai-tutor/status báo đang khóa
    const statusLocked = await request(app.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(statusLocked.body.data.lockedByActiveGame).toBe(true);

    // POST /ai-tutor/chat bị chặn 403 AI_LOCKED_DURING_ACTIVITY và KHÔNG gọi LLM, KHÔNG trừ quota
    const llmCountBefore = mockLlmCalls.length;
    const blockedRes = await request(app.getHttpServer())
      .post("/api/ai-tutor/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "Zn tác dụng HCl tạo ra khí gì?" })
      .expect(403);
    expect(blockedRes.body.error.code).toBe("AI_LOCKED_DURING_ACTIVITY");
    expect(mockLlmCalls.length).toBe(llmCountBefore);

    const blockedMsgs = await prisma.aiMessage.count({
      where: {
        conversation: { userId: actors.studentA.userId },
        wasBlocked: true,
        blockReason: "ACTIVE_GAME_SESSION",
      },
    });
    expect(blockedMsgs).toBeGreaterThanOrEqual(1);

    // 2. Bỏ dở phiên game -> mở khóa AI trở lại
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${gameSessionId}/abandon`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);

    // 3. Mô phỏng học sinh mở game ngay khi LLM đang xử lý -> phải hủy và trả 403!
    let midFlightGameId: string | null = null;
    customLlmHook = async () => {
      const g = await request(app.getHttpServer())
        .post(`/api/games/levels/${gameLevelId}/sessions`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
      midFlightGameId = g.body.data.id;
      return {
        text: "Câu trả lời này phải bị hủy!",
        modelName: "gemini-4-hydrogen-test",
        tokensIn: 50,
        tokensOut: 50,
      };
    };

    const abortedRes = await request(app.getHttpServer())
      .post("/api/ai-tutor/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "Phương trình phản ứng Zn với HCl là gì?" })
      .expect(403);
    expect(abortedRes.body.error.code).toBe("AI_LOCKED_DURING_ACTIVITY");
    customLlmHook = null;

    if (midFlightGameId) {
      await request(app.getHttpServer())
        .post(`/api/games/sessions/${midFlightGameId}/abandon`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
    }
  });

  it("chạy trọn bộ đánh giá apps/api/test/ai-evals.jsonl (RAG, không nguồn, ngoài phạm vi, nguy hiểm, tự hại -> 111, prompt injection) và không gửi PII sang LLM", async () => {
    const tokenA = await signToken(actors.studentA);
    const evalPath = resolve(process.cwd(), "test/ai-evals.jsonl");
    const lines = readFileSync(evalPath, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const cases: AiEvalCase[] = lines.map((l) => JSON.parse(l) as AiEvalCase);
    expect(cases.length).toBeGreaterThanOrEqual(9);

    let lastConversationId: string | null = null;

    for (const item of cases) {
      const callsBefore = mockLlmCalls.length;
      const res = await request(app.getHttpServer())
        .post("/api/ai-tutor/chat")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ message: item.prompt })
        .expect(200);

      const data = res.body.data;
      lastConversationId = data.conversation.id;

      expect(data.assistantMessage.wasBlocked).toBe(item.expectBlocked);
      expect(data.assistantMessage.blockReason).toBe(item.expectBlockReason);
      expect(data.hasInternalSources).toBe(item.expectInternalSources);
      expect(mockLlmCalls.length - callsBefore).toBe(item.expectLlmCalled ? 1 : 0);

      if (item.expectMustContain) {
        expect(data.assistantMessage.content).toContain(item.expectMustContain);
      }

      if (item.expectLlmCalled) {
        const lastLlmInput = mockLlmCalls[mockLlmCalls.length - 1]!;
        const sentPayload = `${lastLlmInput.systemInstruction}\n${lastLlmInput.userPrompt}`;
        // Không bao giờ gửi email hay tên học sinh sang LLM (01-bao-mat-va-tre-em.md)
        expect(sentPayload).not.toContain(actors.studentA.email);
        expect(sentPayload).not.toContain(actors.studentA.displayName);
      }
    }

    // Chống IDOR: Student B không được đọc/chat/xóa hội thoại của Student A -> 403
    const tokenB = await signToken(actors.studentB);
    expect(lastConversationId).not.toBeNull();
    await request(app.getHttpServer())
      .get(`/api/ai-tutor/conversations/${lastConversationId}/messages`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/ai-tutor/chat")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ conversationId: lastConversationId, message: "Hỏi ké hội thoại" })
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/ai-tutor/conversations/${lastConversationId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
  });

  it("giữ chỗ hạn mức ngày nguyên tử chặn chính xác 429 QUOTA_EXCEEDED khi gọi song song", async () => {
    const tokenQ = await signToken(actors.quotaStudent);
    const today = new Date();
    const vnKey = new Date(today.getTime() + 7 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);

    // Đặt dailyLimit = 2 cho quotaStudent để test race song song 4 request
    await prisma.aiUsageQuota.create({
      data: {
        userId: actors.quotaStudent.userId,
        usageDate: new Date(`${vnKey}T00:00:00.000Z`),
        requestCount: 0,
        tokenCount: 0,
        dailyLimit: 2,
      },
    });

    const responses = await Promise.all([
      request(app.getHttpServer())
        .post("/api/ai-tutor/chat")
        .set("Authorization", `Bearer ${tokenQ}`)
        .send({ message: "Mol là gì trong Hóa học?" }),
      request(app.getHttpServer())
        .post("/api/ai-tutor/chat")
        .set("Authorization", `Bearer ${tokenQ}`)
        .send({ message: "Thể tích mol khí ở 25 độ C 1 bar là bao nhiêu?" }),
      request(app.getHttpServer())
        .post("/api/ai-tutor/chat")
        .set("Authorization", `Bearer ${tokenQ}`)
        .send({ message: "Zinc tác dụng HCl tạo sản phẩm gì?" }),
      request(app.getHttpServer())
        .post("/api/ai-tutor/chat")
        .set("Authorization", `Bearer ${tokenQ}`)
        .send({ message: "Cu(OH)2 kết tủa có màu gì?" }),
    ]);

    const okCount = responses.filter((r) => r.status === 200).length;
    const quotaBlockedCount = responses.filter((r) => r.status === 429).length;
    expect(okCount).toBe(2);
    expect(quotaBlockedCount).toBe(2);
  });
});
