import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  AccessTier,
  AdminAuditActionCode,
  AiBlockReason,
  EducationLevel,
  GradeCode,
  QuestionDifficulty,
  QuizAttemptStatus,
  QuizSource,
  QuizStatus,
  RoleCode,
  UserStatus,
  XpSourceType,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";

describe("Question Bank, Quizzes, Anti-Cheat, QD-13, QD-19 & ActiveGameGuard (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-quiz-test-kid";
  const runPrefix = `t21-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let topicId: string;
  const createdBankIds: string[] = [];
  const createdQuizIds: string[] = [];

  const actors = {} as Record<
    | "studentA"
    | "studentB"
    | "studentRace"
    | "studentXpCap"
    | "contentEditor"
    | "supportAgent"
    | "analyst",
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
        status: UserStatus.ACTIVE,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date(),
        userRoles: { create: { roleId: role.id } },
        preferences: { create: {} },
      },
    });
    actors[params.key] = { userId: user.id, authUserId, email };
  }

  async function createBankQuestionRow(params: {
    prompt: string;
    difficulty: QuestionDifficulty;
    accessTier: AccessTier;
    isApproved: boolean;
    isActive?: boolean;
  }): Promise<string> {
    const created = await prisma.questionBank.create({
      data: {
        gradeId: grade8Id,
        topicId,
        difficulty: params.difficulty,
        accessTier: params.accessTier,
        promptMarkdown: params.prompt,
        explanationMarkdown: `Lời giải chuẩn cho ${params.prompt} (24,79 L/mol).`,
        isApproved: params.isApproved,
        isActive: params.isActive ?? true,
        createdBy: actors.contentEditor.userId,
        options: {
          create: [
            { optionKey: "A", contentText: "Đáp án đúng A", isCorrect: true, sortOrder: 1 },
            { optionKey: "B", contentText: "Nhiễu B", isCorrect: false, sortOrder: 2 },
            { optionKey: "C", contentText: "Nhiễu C", isCorrect: false, sortOrder: 3 },
            { optionKey: "D", contentText: "Nhiễu D", isCorrect: false, sortOrder: 4 },
          ],
        },
      },
      select: { id: true },
    });
    createdBankIds.push(created.id);
    return created.id;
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
    process.env["API_PORT"] = "4009";
    process.env["CORS_ORIGINS"] = "http://localhost:3000";
    process.env["SWAGGER_ENABLED"] = "false";
    process.env["DATABASE_URL"] =
      process.env["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev?schema=public";
    process.env["REDIS_URL"] =
      process.env["REDIS_URL"] ?? "redis://localhost:6379";
    process.env["SUPABASE_URL"] = baseSupabaseUrl;
    process.env["SUPABASE_JWT_ISSUER"] = jwksIssuer;
    process.env["SUPABASE_JWT_AUDIENCE"] = "authenticated";
    process.env["SUPABASE_JWKS_URL"] = `${jwksIssuer}/.well-known/jwks.json`;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);

    for (const code of Object.values(RoleCode)) {
      await prisma.role.upsert({
        where: { code },
        update: {},
        create: { code, name: code },
      });
    }

    const grade8 = await prisma.grade.upsert({
      where: { code: GradeCode.GRADE_8 },
      update: {},
      create: {
        code: GradeCode.GRADE_8,
        name: "Lớp 8",
        level: EducationLevel.THCS,
        sortOrder: 8,
      },
    });
    grade8Id = grade8.id;

    const topic = await prisma.topic.create({
      data: {
        gradeId: grade8Id,
        slug: `${runPrefix}-topic-quiz`,
        title: `Chuyên đề test Quiz ${runPrefix}`,
        isActive: true,
      },
    });
    topicId = topic.id;

    await seedActor({
      key: "studentA",
      roleCode: RoleCode.STUDENT,
      displayName: "Học sinh Quiz A",
    });
    await seedActor({
      key: "studentB",
      roleCode: RoleCode.STUDENT,
      displayName: "Học sinh Quiz B",
    });
    await seedActor({
      key: "studentRace",
      roleCode: RoleCode.STUDENT,
      displayName: "Học sinh Race Quota",
    });
    await seedActor({
      key: "studentXpCap",
      roleCode: RoleCode.STUDENT,
      displayName: "Học sinh Cap XP",
    });
    await seedActor({
      key: "contentEditor",
      roleCode: RoleCode.CONTENT_EDITOR,
      displayName: "Biên tập Quiz",
    });
    await seedActor({
      key: "supportAgent",
      roleCode: RoleCode.SUPPORT_AGENT,
      displayName: "Hỗ trợ Quiz",
    });
    await seedActor({
      key: "analyst",
      roleCode: RoleCode.ANALYST,
      displayName: "Phân tích Quiz",
    });

    // Tạo 5 câu FREE đã duyệt + 1 câu PREMIUM HIGH_APPLICATION + 1 câu chưa duyệt + 1 câu ngừng hoạt động
    for (let i = 1; i <= 5; i++) {
      await createBankQuestionRow({
        prompt: `${runPrefix} Câu hỏi chuẩn đã duyệt số ${i} (24,79 L/mol)`,
        difficulty:
          i <= 2
            ? QuestionDifficulty.RECOGNITION
            : i <= 4
              ? QuestionDifficulty.UNDERSTANDING
              : QuestionDifficulty.APPLICATION,
        accessTier: AccessTier.FREE,
        isApproved: true,
      });
    }
    await createBankQuestionRow({
      prompt: `${runPrefix} Câu hỏi Vận dụng cao Premium`,
      difficulty: QuestionDifficulty.HIGH_APPLICATION,
      accessTier: AccessTier.PREMIUM,
      isApproved: true,
    });
    await createBankQuestionRow({
      prompt: `${runPrefix} Câu hỏi NHÁP chưa duyệt`,
      difficulty: QuestionDifficulty.RECOGNITION,
      accessTier: AccessTier.FREE,
      isApproved: false,
    });
    await createBankQuestionRow({
      prompt: `${runPrefix} Câu hỏi đã ngừng hoạt động`,
      difficulty: QuestionDifficulty.RECOGNITION,
      accessTier: AccessTier.FREE,
      isApproved: true,
      isActive: false,
    });
  }, 30_000);

  afterAll(async () => {
    const userIds = Object.values(actors).map((a) => a.userId);
    if (prisma) {
      await prisma.quizAttemptAnswer.deleteMany({
        where: { attempt: { userId: { in: userIds } } },
      });
      await prisma.quizAttempt.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.quiz.deleteMany({
        where: {
          OR: [
            { id: { in: createdQuizIds } },
            { creatorId: { in: userIds } },
          ],
        },
      });
      await prisma.questionBank.deleteMany({
        where: {
          OR: [
            { id: { in: createdBankIds } },
            { topicId },
            { createdBy: { in: userIds } },
          ],
        },
      });
      await prisma.topic.deleteMany({ where: { id: topicId } });
      await prisma.aiMessage.deleteMany({
        where: { conversation: { userId: { in: userIds } } },
      });
      await prisma.aiConversation.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.aiUsageQuota.deleteMany({
        where: { userId: { in: userIds } },
      });
      // Không xóa xp_transactions & admin_audit_logs vì có trigger bất biến; chỉ thu hồi trạng thái user
      await prisma.userStreak.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.userPreference.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.updateMany({
        where: { id: { in: userIds } },
        data: { status: UserStatus.DELETED },
      });
    }
    if (redis) {
      const client = redis.getClient();
      const keys = await client.keys("rl:quizzes:*");
      if (keys.length > 0) await client.del(...keys);
      const adminKeys = await client.keys("rl:admin:question-bank:*");
      if (adminKeys.length > 0) await client.del(...adminKeys);
    }
    if (app) await app.close();
    if (jwksServer) {
      await new Promise<void>((resolveClose) =>
        jwksServer.close(() => resolveClose()),
      );
    }
  });

  it("1. Ma trận quyền Admin Ngân hàng câu hỏi: Khách 401, HS 403, Admin thiếu 2FA 403, SUPPORT_AGENT chỉ xem, ANALYST 403", async () => {
    const studentToken = await signToken(actors.studentA);
    const editorAal1 = await signToken({ ...actors.contentEditor, aal: "aal1" });
    const editorAal2 = await signToken({ ...actors.contentEditor, aal: "aal2" });
    const supportAal2 = await signToken({ ...actors.supportAgent, aal: "aal2" });
    const analystAal2 = await signToken({ ...actors.analyst, aal: "aal2" });

    await request(app.getHttpServer()).get("/api/admin/question-bank").expect(401);
    await request(app.getHttpServer())
      .get("/api/admin/question-bank")
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/admin/question-bank")
      .set("Authorization", `Bearer ${editorAal1}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/admin/question-bank")
      .set("Authorization", `Bearer ${analystAal2}`)
      .expect(403);

    // SUPPORT_AGENT chỉ được GET, cấm POST
    await request(app.getHttpServer())
      .get(`/api/admin/question-bank?topicId=${topicId}`)
      .set("Authorization", `Bearer ${supportAal2}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/admin/question-bank")
      .set("Authorization", `Bearer ${supportAal2}`)
      .send({
        gradeId: grade8Id,
        topicId,
        difficulty: "RECOGNITION",
        accessTier: "FREE",
        promptMarkdown: "Câu thử từ support agent",
        explanationMarkdown: "Giải thích",
        options: [
          { optionKey: "A", contentText: "1", isCorrect: true },
          { optionKey: "B", contentText: "2", isCorrect: false },
          { optionKey: "C", contentText: "3", isCorrect: false },
          { optionKey: "D", contentText: "4", isCorrect: false },
        ],
      })
      .expect(403);

    // CONTENT_EDITOR 2FA tạo câu hỏi thành công (mặc định isApproved = false)
    const createRes = await request(app.getHttpServer())
      .post("/api/admin/question-bank")
      .set("Authorization", `Bearer ${editorAal2}`)
      .send({
        gradeId: grade8Id,
        topicId,
        difficulty: "UNDERSTANDING",
        accessTier: "FREE",
        promptMarkdown: `${runPrefix} Câu tạo qua API Admin (chưa duyệt)`,
        explanationMarkdown: "Giải thích chuẩn GDPT 2018",
        options: [
          { optionKey: "A", contentText: "Hydrogen", isCorrect: true },
          { optionKey: "B", contentText: "Oxygen", isCorrect: false },
          { optionKey: "C", contentText: "Chlorine", isCorrect: false },
          { optionKey: "D", contentText: "Nitrogen", isCorrect: false },
        ],
      })
      .expect(201);

    const newQId = createRes.body.data.id as string;
    createdBankIds.push(newQId);
    expect(createRes.body.data.isApproved).toBe(false);
    expect(createRes.body.data.isActive).toBe(true);

    // Chưa có lượt làm -> sửa trực tiếp không supersede
    const editDirectRes = await request(app.getHttpServer())
      .patch(`/api/admin/question-bank/${newQId}`)
      .set("Authorization", `Bearer ${editorAal2}`)
      .send({
        promptMarkdown: `${runPrefix} Câu tạo qua API Admin (đã sửa trực tiếp)`,
      })
      .expect(200);
    expect(editDirectRes.body.data.supersededOldQuestionId).toBeNull();
    expect(editDirectRes.body.data.question.id).toBe(newQId);

    // Duyệt & ngừng dùng ghi audit log
    await request(app.getHttpServer())
      .patch(`/api/admin/question-bank/${newQId}/approve`)
      .set("Authorization", `Bearer ${editorAal2}`)
      .send({ isApproved: true })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/admin/question-bank/${newQId}/deactivate`)
      .set("Authorization", `Bearer ${editorAal2}`)
      .expect(200);

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        entityId: newQId,
        actionCode: {
          in: [
            AdminAuditActionCode.APPROVE_QUESTION_BANK,
            AdminAuditActionCode.DEACTIVATE_QUESTION_BANK,
          ],
        },
      },
    });
    expect(auditCount).toBe(2);
  });

  it("2. Sinh Quiz ngẫu nhiên: chặn HIGH_APPLICATION & >20 câu cho Free, báo rõ số câu thiếu, không lấy câu nháp/inactive", async () => {
    const studentToken = await signToken(actors.studentA);

    // Kiểm tra bank availability chỉ đếm 5 câu FREE đã duyệt & active
    const availRes = await request(app.getHttpServer())
      .get(
        `/api/quizzes/bank-availability?gradeId=${grade8Id}&topicIds=${topicId}&difficultyFilter=MIXED`,
      )
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(availRes.body.data.availableCount).toBe(5);
    expect(availRes.body.data.premiumAvailableCount).toBe(1);

    // Free đòi HIGH_APPLICATION -> 403 PREMIUM_REQUIRED
    const highAppRes = await request(app.getHttpServer())
      .post("/api/quizzes/generate")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        gradeId: grade8Id,
        topicIds: [topicId],
        difficultyFilter: "HIGH_APPLICATION",
        questionCount: 1,
      })
      .expect(403);
    expect(highAppRes.body.error.code).toBe("PREMIUM_REQUIRED");

    // Free đòi 21 câu -> 403 PREMIUM_REQUIRED (QD-21)
    const over20Res = await request(app.getHttpServer())
      .post("/api/quizzes/generate")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        gradeId: grade8Id,
        topicIds: [topicId],
        difficultyFilter: "MIXED",
        questionCount: 21,
      })
      .expect(403);
    expect(over20Res.body.error.code).toBe("PREMIUM_REQUIRED");

    // Đòi 6 câu trong khi chỉ có 5 câu đủ điều kiện -> 400 báo rõ có 5 câu, không lặp
    const shortRes = await request(app.getHttpServer())
      .post("/api/quizzes/generate")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        gradeId: grade8Id,
        topicIds: [topicId],
        difficultyFilter: "MIXED",
        questionCount: 6,
      })
      .expect(400);
    expect(shortRes.body.error.code).toBe("VALIDATION_FAILED");
    expect(shortRes.body.error.message).toContain("5 câu");
  });

  it("3. Chống race hạn mức: 10 request song song tạo Quiz ngẫu nhiên chỉ tối đa 3 thành công, 7 bị 429 QUOTA_EXCEEDED", async () => {
    const raceToken = await signToken(actors.studentRace);

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        request(app.getHttpServer())
          .post("/api/quizzes/generate")
          .set("Authorization", `Bearer ${raceToken}`)
          .send({
            title: `Race Quiz ${idx + 1}`,
            gradeId: grade8Id,
            topicIds: [topicId],
            difficultyFilter: "MIXED",
            questionCount: 3,
          }),
      ),
    );

    const created = results.filter((r) => r.status === 201);
    const quotaExceeded = results.filter(
      (r) => r.status === 429 && r.body.error?.code === "QUOTA_EXCEEDED",
    );

    for (const r of created) {
      createdQuizIds.push(r.body.data.id as string);
    }

    expect(created.length).toBe(3);
    expect(quotaExceeded.length).toBe(7);
  });

  it("4. Làm bài Quiz: 0 lộ đáp án trước nộp, khóa tuyệt đối ActiveGameGuard, chống IDOR, chống nộp lặp, hết giờ SESSION_EXPIRED & Supersede QD-13", async () => {
    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);
    const editorAal2 = await signToken({ ...actors.contentEditor, aal: "aal2" });

    // Sinh 1 bộ Quiz 4 câu
    const genRes = await request(app.getHttpServer())
      .post("/api/quizzes/generate")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        title: `Quiz làm bài ${runPrefix}`,
        gradeId: grade8Id,
        topicIds: [topicId],
        difficultyFilter: "MIXED",
        questionCount: 4,
        timeLimitMinutes: 15,
      })
      .expect(201);
    const quizId = genRes.body.data.id as string;
    createdQuizIds.push(quizId);

    // Chống IDOR: studentB không xem/chơi được quiz PRIVATE của studentA
    await request(app.getHttpServer())
      .get(`/api/quizzes/${quizId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);

    // Bắt đầu lượt làm bài
    const startRes = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);

    const attemptId = startRes.body.data.attemptId as string;
    const rawJson = JSON.stringify(startRes.body);
    // BẤT BIẾN 1: tuyệt đối không lộ isCorrect hay explanation trước khi nộp!
    expect(rawJson).not.toContain("isCorrect");
    expect(rawJson).not.toContain("is_correct");
    expect(rawJson).not.toContain("Lời giải chuẩn");
    expect(startRes.body.data.review).toBeNull();
    expect(startRes.body.data.questions).toHaveLength(4);

    // IDOR attempt: studentB bị chặn 403
    await request(app.getHttpServer())
      .get(`/api/quiz-attempts/${attemptId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);

    // BẤT BIẾN 3 & QD-06: ActiveGameGuard KHÓA AI TUTOR khi đang có quiz_attempts IN_PROGRESS!
    const aiStatusLocked = await request(app.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(aiStatusLocked.body.data.lockedByActiveQuiz).toBe(true);
    expect(aiStatusLocked.body.data.lockedByActiveGame).toBe(true);
    expect(aiStatusLocked.body.data.activeQuizAttempt.attemptId).toBe(attemptId);

    const aiBlockedRes = await request(app.getHttpServer())
      .post("/api/ai-tutor/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "Giúp em giải câu 1 bài Quiz này với!" })
      .expect(403);
    expect(aiBlockedRes.body.error.code).toBe("AI_LOCKED_DURING_ACTIVITY");

    const blockedMsg = await prisma.aiMessage.findFirst({
      where: {
        conversation: { userId: actors.studentA.userId },
        wasBlocked: true,
        blockReason: AiBlockReason.ACTIVE_QUIZ_ATTEMPT,
      },
    });
    expect(blockedMsg).not.toBeNull();

    // Nộp bài: 3 đúng (A) + 1 sai (B) => 7.50/10
    const questions = startRes.body.data.questions as Array<{ id: string }>;
    const submitPayload = {
      answers: [
        { quizQuestionId: questions[0]!.id, selectedOptionKey: "A" },
        { quizQuestionId: questions[1]!.id, selectedOptionKey: "A" },
        { quizQuestionId: questions[2]!.id, selectedOptionKey: "A" },
        { quizQuestionId: questions[3]!.id, selectedOptionKey: "B" },
      ],
    };

    const submissions = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app.getHttpServer())
          .post(`/api/quiz-attempts/${attemptId}/submit`)
          .set("Authorization", `Bearer ${tokenA}`)
          .send(submitPayload),
      ),
    );
    expect(submissions.map((res) => res.status).sort()).toEqual([
      200, 409, 409, 409, 409, 409, 409, 409,
    ]);
    const submitRes = submissions.find((res) => res.status === 200)!;

    expect(submitRes.body.data.status).toBe("SUBMITTED");
    expect(submitRes.body.data.correctCount).toBe(3);
    expect(submitRes.body.data.score10).toBe(7.5);
    expect(submitRes.body.data.xpAwarded).toBe(26); // round(7.5 * 3.5) = 26
    expect(submitRes.body.data.review).toHaveLength(4);
    expect(submitRes.body.data.review[0].isCorrect).toBe(true);
    expect(submitRes.body.data.review[3].isCorrect).toBe(false);

    // Chống nộp lặp -> 409 CONFLICT
    await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${attemptId}/submit`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send(submitPayload)
      .expect(409);

    // Sau khi nộp -> AI Tutor được MỞ KHÓA ngay lập tức
    const aiStatusUnlocked = await request(app.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(aiStatusUnlocked.body.data.lockedByActiveQuiz).toBe(false);
    expect(aiStatusUnlocked.body.data.activeQuizAttempt).toBeNull();

    // QD-13 SUPERSEDE: Sửa một câu hỏi ngân hàng ĐÃ DÙNG trong lượt làm bài trên -> tạo bản mới, bản cũ is_active=false + superseded_by_id
    const usedQuizQuestion = await prisma.quizQuestion.findFirstOrThrow({
      where: { quizId, bankQuestionId: { not: null } },
      select: { bankQuestionId: true },
    });
    const oldBankId = usedQuizQuestion.bankQuestionId!;
    const oldBankBefore = await prisma.questionBank.findUniqueOrThrow({
      where: { id: oldBankId },
    });

    const supersedeRes = await request(app.getHttpServer())
      .patch(`/api/admin/question-bank/${oldBankId}`)
      .set("Authorization", `Bearer ${editorAal2}`)
      .send({
        promptMarkdown: `${runPrefix} Phiên bản MỚI sau khi Supersede (QD-13)`,
      })
      .expect(200);

    const newVersionId = supersedeRes.body.data.question.id as string;
    createdBankIds.push(newVersionId);
    expect(supersedeRes.body.data.supersededOldQuestionId).toBe(oldBankId);
    expect(newVersionId).not.toBe(oldBankId);

    const oldBankAfter = await prisma.questionBank.findUniqueOrThrow({
      where: { id: oldBankId },
    });
    expect(oldBankAfter.promptMarkdown).toBe(oldBankBefore.promptMarkdown); // KHÔNG bị sửa đè!
    expect(oldBankAfter.isActive).toBe(false);
    expect(oldBankAfter.supersededById).toBe(newVersionId);

    // Kiểm tra hết giờ -> SESSION_EXPIRED + mở khóa AI ngay
    const start2 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const expiredAttemptId = start2.body.data.attemptId as string;

    await prisma.quizAttempt.update({
      where: { id: expiredAttemptId },
      data: {
        startedAt: new Date(Date.now() - 3600_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const expiredSubmit = await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${expiredAttemptId}/submit`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ answers: [] })
      .expect(400);
    expect(expiredSubmit.body.error.code).toBe("SESSION_EXPIRED");

    const attemptInDb = await prisma.quizAttempt.findUniqueOrThrow({
      where: { id: expiredAttemptId },
    });
    expect(attemptInDb.status).toBe(QuizAttemptStatus.TIMED_OUT);
  });

  it("5. CUSTOM_USER: 0 XP (QD-19), PUBLIC qua kiểm duyệt IN_REVIEW, khóa sửa 409 khi có lượt làm + Nhân bản (QD-13)", async () => {
    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);
    const editorAal2 = await signToken({ ...actors.contentEditor, aal: "aal2" });

    // Tạo bộ tự soạn PUBLIC -> status IN_REVIEW, chưa hiện trên danh sách công khai
    const createRes = await request(app.getHttpServer())
      .post("/api/quizzes/custom")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        title: `Bộ tự soạn công khai ${runPrefix}`,
        description: "Kiểm tra quy trình kiểm duyệt PUBLIC và 0 XP",
        gradeId: grade8Id,
        topicIds: [topicId],
        visibility: "PUBLIC",
        timeLimitMinutes: 10,
        questions: [
          {
            customPrompt: "Khí nào nhẹ nhất trong bảng tuần hoàn?",
            customExplanation: "Hydrogen (H2) có khối lượng mol 2 g/mol.",
            difficulty: "RECOGNITION",
            points: 1,
            options: [
              { optionKey: "A", contentText: "Hydrogen", isCorrect: true },
              { optionKey: "B", contentText: "Helium", isCorrect: false },
              { optionKey: "C", contentText: "Oxygen", isCorrect: false },
              { optionKey: "D", contentText: "Nitrogen", isCorrect: false },
            ],
          },
        ],
      })
      .expect(201);

    const customQuizId = createRes.body.data.id as string;
    createdQuizIds.push(customQuizId);
    expect(createRes.body.data.status).toBe(QuizStatus.IN_REVIEW);

    // Student B chưa thấy trong danh sách công khai
    const publicBefore = await request(app.getHttpServer())
      .get(`/api/quizzes?scope=public&search=${encodeURIComponent(runPrefix)}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(
      (publicBefore.body.data as Array<{ id: string }>).some(
        (q) => q.id === customQuizId,
      ),
    ).toBe(false);

    // Chưa có lượt làm -> chủ sở hữu sửa trực tiếp được
    await request(app.getHttpServer())
      .patch(`/api/quizzes/${customQuizId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ title: `Bộ tự soạn công khai đã sửa ${runPrefix}` })
      .expect(200);

    // Admin duyệt -> PUBLISHED + audit log
    await request(app.getHttpServer())
      .patch(`/api/admin/quizzes/${customQuizId}/moderate`)
      .set("Authorization", `Bearer ${editorAal2}`)
      .send({ decision: "APPROVE", note: "Nội dung chuẩn GDPT 2018" })
      .expect(200);

    const publicAfter = await request(app.getHttpServer())
      .get(`/api/quizzes?scope=public&search=${encodeURIComponent(runPrefix)}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(
      (publicAfter.body.data as Array<{ id: string }>).some(
        (q) => q.id === customQuizId,
      ),
    ).toBe(true);

    // Làm bài CUSTOM_USER đạt 10/10 -> nhận 0 XP (QD-19)
    const startCustom = await request(app.getHttpServer())
      .post(`/api/quizzes/${customQuizId}/attempts`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    const customAttemptId = startCustom.body.data.attemptId as string;
    const customQId = startCustom.body.data.questions[0].id as string;

    const submitCustom = await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${customAttemptId}/submit`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        answers: [{ quizQuestionId: customQId, selectedOptionKey: "A" }],
      })
      .expect(200);
    expect(submitCustom.body.data.score10).toBe(10);
    expect(submitCustom.body.data.xpAwarded).toBe(0);

    // Đã có lượt làm -> khóa sửa trực tiếp trả 409 CONFLICT (QD-13)
    const editLocked = await request(app.getHttpServer())
      .patch(`/api/quizzes/${customQuizId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ title: "Thử sửa sau khi có lượt làm" })
      .expect(409);
    expect(editLocked.body.error.code).toBe("CONFLICT");

    // Nhân bản sang bộ mới chỉnh sửa được ngay
    const cloneRes = await request(app.getHttpServer())
      .post(`/api/quizzes/${customQuizId}/clone`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(201);
    const clonedId = cloneRes.body.data.id as string;
    createdQuizIds.push(clonedId);
    expect(cloneRes.body.data.isLockedForEdit).toBe(false);
    expect(cloneRes.body.data.quizSource).toBe(QuizSource.CUSTOM_USER);
  });

  it("6. Chống cày XP QUIZ_ATTEMPT: tối đa 3 lượt Quiz nhận XP/ngày, lượt thứ 4 nhận 0 XP (QD-19)", async () => {
    const capToken = await signToken(actors.studentXpCap);

    // Tạo 4 bộ Quiz TEACHER_CURATED trực tiếp cho test trần 3 lượt/ngày
    const bankSampleId = createdBankIds[0]!;
    const fourQuizIds: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const qz = await prisma.quiz.create({
        data: {
          creatorId: actors.contentEditor.userId,
          quizSource: QuizSource.TEACHER_CURATED,
          title: `${runPrefix} Đề chuẩn số ${i}`,
          gradeId: grade8Id,
          visibility: "PUBLIC",
          questionCount: 1,
          status: QuizStatus.PUBLISHED,
          questions: {
            create: {
              orderIndex: 1,
              bankQuestionId: bankSampleId,
              difficulty: QuestionDifficulty.RECOGNITION,
              points: 1,
            },
          },
        },
        select: { id: true },
      });
      fourQuizIds.push(qz.id);
      createdQuizIds.push(qz.id);
    }

    const awardedPerAttempt: number[] = [];
    let fourthCapped = false;

    for (let i = 0; i < 4; i++) {
      const start = await request(app.getHttpServer())
        .post(`/api/quizzes/${fourQuizIds[i]!}/attempts`)
        .set("Authorization", `Bearer ${capToken}`)
        .expect(200);
      const qId = start.body.data.questions[0].id as string;
      const sub = await request(app.getHttpServer())
        .post(`/api/quiz-attempts/${start.body.data.attemptId as string}/submit`)
        .set("Authorization", `Bearer ${capToken}`)
        .send({ answers: [{ quizQuestionId: qId, selectedOptionKey: "A" }] })
        .expect(200);
      awardedPerAttempt.push(sub.body.data.xpAwarded as number);
      if (i === 3) {
        fourthCapped = Boolean(sub.body.data.xpCappedDaily);
      }
    }

    expect(awardedPerAttempt).toEqual([35, 35, 35, 0]);
    expect(fourthCapped).toBe(true);

    const xpTxCount = await prisma.xpTransaction.count({
      where: {
        userId: actors.studentXpCap.userId,
        sourceType: XpSourceType.QUIZ_ATTEMPT,
      },
    });
    expect(xpTxCount).toBe(3);
  });
});
