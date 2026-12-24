import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  EducationLevel,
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

describe("Experiments 2D + YouTube & CMS Safety Gate (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-exp-test-kid";
  const runPrefix = `t13-${randomUUID().slice(0, 8)}`;

  let grade9Id: string;
  let topicId: string;

  const actors = {} as Record<
    "student" | "contentEditor" | "supportAgent" | "analyst",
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
    process.env["API_PORT"] = "4004";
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

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);

    const g9 = await prisma.grade.upsert({
      where: { code: GradeCode.GRADE_9 },
      update: {},
      create: {
        code: GradeCode.GRADE_9,
        name: "Lớp 9",
        level: EducationLevel.THCS,
        sortOrder: 9,
      },
    });
    grade9Id = g9.id;

    for (const code of Object.values(RoleCode)) {
      await prisma.role.upsert({
        where: { code },
        update: {},
        create: { code, name: code },
      });
    }

    await seedActor({ key: "student", roleCode: RoleCode.STUDENT, displayName: "Học sinh 1.3" });
    await seedActor({ key: "contentEditor", roleCode: RoleCode.CONTENT_EDITOR, displayName: "Biên tập 1.3" });
    await seedActor({ key: "supportAgent", roleCode: RoleCode.SUPPORT_AGENT, displayName: "Hỗ trợ 1.3" });
    await seedActor({ key: "analyst", roleCode: RoleCode.ANALYST, displayName: "Phân tích 1.3" });

    const topic = await prisma.topic.create({
      data: {
        gradeId: grade9Id,
        slug: `${runPrefix}-exp-topic`,
        title: "Chuyên đề kiểm thử Thí nghiệm 2D Lớp 9",
      },
    });
    topicId = topic.id;
  });

  afterAll(async () => {
    if (redis) {
      const keys = await redis.getClient().keys("rl:*");
      if (keys.length > 0) {
        await redis.getClient().del(...keys);
      }
    }
    if (app) {
      await app.close();
    }
    if (jwksServer) {
      await new Promise<void>((resolveClose) => jwksServer.close(() => resolveClose()));
    }
  });

  it("phân quyền CMS thí nghiệm đúng QD-04: SUPPORT_AGENT chỉ xem, thiếu 2FA hoặc vai trò khác bị 403", async () => {
    const server = app.getHttpServer();
    const studentToken = await signToken(actors.student);
    const analyst2fa = await signToken({ ...actors.analyst, aal: "aal2" });
    const support2fa = await signToken({ ...actors.supportAgent, aal: "aal2" });
    const editorNo2fa = await signToken({ ...actors.contentEditor, aal: "aal1" });

    await request(server).get("/api/experiments").expect(401);
    await request(server).get("/api/admin/content/experiments").expect(401);
    await request(server).get("/api/admin/content/experiments").set("Authorization", `Bearer ${studentToken}`).expect(403);
    await request(server).get("/api/admin/content/experiments").set("Authorization", `Bearer ${analyst2fa}`).expect(403);
    await request(server).get("/api/admin/content/experiments").set("Authorization", `Bearer ${editorNo2fa}`).expect(403);

    // SUPPORT_AGENT (2FA) -> đọc 200, ghi 403
    await request(server).get("/api/admin/content/experiments").set("Authorization", `Bearer ${support2fa}`).expect(200);
    await request(server)
      .post("/api/admin/content/experiments")
      .set("Authorization", `Bearer ${support2fa}`)
      .send({
        topicId,
        gradeId: grade9Id,
        slug: `${runPrefix}-blocked`,
        title: "Bị chặn",
        description: "Support không được tạo thí nghiệm.",
        chemicalEquation: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
      })
      .expect(403);
  });

  it("chặn Publish thiếu safety_warning, lệch phương trình, khóa visual_state_key lạ, thiếu video HYBRID; Publish -> sync chunk & không lộ đáp án -> Archive gỡ chunk", async () => {
    const server = app.getHttpServer();
    const editor2fa = await signToken({ ...actors.contentEditor, aal: "aal2" });
    const studentToken = await signToken(actors.student);
    const slug = `${runPrefix}-cuoh2-hybrid`;

    // 1. Tạo thí nghiệm DRAFT thiếu safety_warning & phương trình LỆCH
    const createRes = await request(server)
      .post("/api/admin/content/experiments")
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        topicId,
        gradeId: grade9Id,
        slug,
        title: "[DEMO] Kết tủa xanh Cu(OH)2 kiểm thử",
        description: "Kiểm thử toàn bộ cổng an toàn và mô phỏng 2D.",
        chemicalEquation: "CuSO4 + NaOH -> Cu(OH)2 + Na2SO4", // Lệch Na & OH
        mode: "HYBRID",
        safetyWarning: "",
      })
      .expect(201);
    const expId = createRes.body.data.id as string;

    // 2. Học sinh đoán slug thí nghiệm DRAFT -> 404
    await request(server)
      .get(`/api/experiments/${slug}`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(404);

    // 3. Từ chối visual_state_key lạ ở API
    await request(server)
      .put(`/api/admin/content/experiments/${expId}/steps`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        steps: [
          {
            stepOrder: 1,
            title: "Bước lỗi",
            instruction: "Thử mã khóa không tồn tại",
            phenomenonNote: "Không hợp lệ",
            visualStateKey: "NON_EXISTENT_STATE_KEY",
          },
        ],
      })
      .expect(400);

    // 4. Cố gắng Publish khi thiếu safety_warning, lệch PT, thiếu steps & video -> 400
    const badPub = await request(server)
      .patch(`/api/admin/content/experiments/${expId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED" })
      .expect(400);
    expect(badPub.body.error.code).toBe("VALIDATION_FAILED");
    expect(badPub.body.error.details.length).toBeGreaterThanOrEqual(3);

    // 5. Cập nhật đầy đủ safety_warning + phương trình CÂN BẰNG + 2 bước + YouTube hợp lệ
    await request(server)
      .patch(`/api/admin/content/experiments/${expId}`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        chemicalEquation: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
        safetyWarning:
          "Dung dịch NaOH ăn mòn da và mắt. Chỉ quan sát mô phỏng hoặc thực hành dưới sự giám sát của giáo viên.",
      })
      .expect(200);

    const stepsRes = await request(server)
      .put(`/api/admin/content/experiments/${expId}/steps`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        steps: [
          {
            stepOrder: 1,
            title: "Bước 1: Chuẩn bị CuSO4",
            instruction: "Rót dung dịch CuSO4 xanh lam vào ống nghiệm.",
            phenomenonNote: "Dung dịch trong suốt màu xanh lam.",
            visualStateKey: "BLUE_CUSO4_SOLUTION",
          },
          {
            stepOrder: 2,
            title: "Bước 2: Nhỏ NaOH",
            instruction: "Nhỏ từ từ dung dịch NaOH vào ống nghiệm.",
            phenomenonNote: "Xuất hiện kết tủa xanh lam Cu(OH)2 lắng đáy.",
            visualStateKey: "BLUE_PRECIPITATE_CUOH2",
            quickQuestionJson: {
              prompt: "Kết tủa xanh lam thu được là chất nào?",
              options: [
                { key: "A", text: "Cu(OH)2", isCorrect: true },
                { key: "B", text: "Na2SO4", isCorrect: false },
              ],
              explanation: "Cu2+ kết hợp với 2OH- tạo kết tủa xanh lam Cu(OH)2.",
            },
          },
        ],
      })
      .expect(200);
    const step2Id = stepsRes.body.data.steps[1].id as string;

    await request(server)
      .post(`/api/admin/content/experiments/${expId}/media`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        mediaType: "YOUTUBE_EMBED",
        title: "Video thực tế CuSO4 + NaOH",
        url: "https://youtu.be/M7lc1UVf-VE",
        channelName: "LearnChemix Lab",
        durationSeconds: 120,
      })
      .expect(201);

    // 6. Publish thành công -> sync knowledge_chunks & ghi audit log
    await request(server)
      .patch(`/api/admin/content/experiments/${expId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED", reason: "Đạt chuẩn an toàn và GDPT 2018" })
      .expect(200);

    expect(
      await prisma.knowledgeChunk.count({
        where: { sourceType: KnowledgeSourceType.EXPERIMENT, sourceId: expId, isApproved: true },
      }),
    ).toBe(1);
    expect(
      await prisma.adminAuditLog.findFirst({
        where: { entityId: expId, actionCode: "PUBLISH_EXPERIMENT" },
      }),
    ).not.toBeNull();

    // 7. Học sinh xem chi tiết -> KHÔNG lộ isCorrect hay explanation; YouTube chuẩn youtube-nocookie.com
    const detailRes = await request(server)
      .get(`/api/experiments/${slug}`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    const rawJson = JSON.stringify(detailRes.body);
    expect(rawJson).not.toContain("isCorrect");
    expect(rawJson).not.toContain("explanation");
    expect(detailRes.body.data.media[0].embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
    );

    // 8. Nộp câu quan sát nhanh & cập nhật tiến độ xem
    const qcRes = await request(server)
      .post(`/api/experiments/${slug}/steps/${step2Id}/quick-check`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ selectedOptionKey: "A" })
      .expect(200);
    expect(qcRes.body.data.isCorrect).toBe(true);
    expect(qcRes.body.data.explanation).toContain("Cu(OH)2");

    // Vượt quá tổng số bước -> 400
    await request(server)
      .post(`/api/experiments/${slug}/view`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ lastStepOrder: 99, watchSecondsDelta: 10 })
      .expect(400);

    const viewRes = await request(server)
      .post(`/api/experiments/${slug}/view`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ lastStepOrder: 2, watchSecondsDelta: 25 })
      .expect(200);
    expect(viewRes.body.data.isCompleted).toBe(true);
    expect(viewRes.body.data.watchSeconds).toBe(25);

    // 8b. Bấm nhanh 3 request song song (0s watchSecondsDelta) không gây lỗi race P2002 và giữ đúng tổng thời gian
    const fastSlug = `${runPrefix}-fast-3steps`;
    const fastCreate = await request(server)
      .post("/api/admin/content/experiments")
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        topicId,
        gradeId: grade9Id,
        slug: fastSlug,
        title: "[DEMO] Thí nghiệm bấm nhanh 3 bước",
        description: "Kiểm thử ghi nhận 3 bước song song với thời gian xem thực.",
        chemicalEquation: "Zn + 2HCl -> ZnCl2 + H2",
        mode: "SIMULATION_2D",
        safetyWarning:
          "Thực hành với lượng nhỏ hóa chất và đeo kính bảo hộ dưới sự giám sát của giáo viên.",
      })
      .expect(201);
    const fastExpId = fastCreate.body.data.id as string;

    await request(server)
      .put(`/api/admin/content/experiments/${fastExpId}/steps`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        steps: [
          {
            stepOrder: 1,
            title: "Bước 1",
            instruction: "Chuẩn bị ống nghiệm sạch và khô.",
            phenomenonNote: "Ống nghiệm rỗng không chứa hóa chất.",
            visualStateKey: "IDLE_BEAKER",
          },
          {
            stepOrder: 2,
            title: "Bước 2",
            instruction: "Rót dung dịch HCl loãng vào ống nghiệm.",
            phenomenonNote: "Dung dịch trong suốt không màu.",
            visualStateKey: "CLEAR_SOLUTION",
          },
          {
            stepOrder: 3,
            title: "Bước 3",
            instruction: "Thả viên zinc vào ống nghiệm chứa HCl.",
            phenomenonNote: "Sủi bọt khí không màu H2 mạnh trên bề mặt.",
            visualStateKey: "GAS_BUBBLES_H2",
          },
        ],
      })
      .expect(200);

    await request(server)
      .patch(`/api/admin/content/experiments/${fastExpId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED", reason: "Kiểm thử hồi quy Lỗi 2" })
      .expect(200);

    await Promise.all([
      request(server)
        .post(`/api/experiments/${fastSlug}/view`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ lastStepOrder: 1, watchSecondsDelta: 0 })
        .expect(200),
      request(server)
        .post(`/api/experiments/${fastSlug}/view`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ lastStepOrder: 2, watchSecondsDelta: 0 })
        .expect(200),
      request(server)
        .post(`/api/experiments/${fastSlug}/view`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ lastStepOrder: 3, watchSecondsDelta: 0 })
        .expect(200),
    ]);

    const fastDetail = await request(server)
      .get(`/api/experiments/${fastSlug}`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(fastDetail.body.data.view.lastStepOrder).toBe(3);
    expect(fastDetail.body.data.view.watchSeconds).toBe(0);
    expect(fastDetail.body.data.view.isCompleted).toBe(true);

    // 8c. Thí nghiệm chỉ video (0 bước): chưa đủ 30s chưa hoàn thành, đủ 30s hoàn thành
    const videoSlug = `${runPrefix}-video-only`;
    const videoCreate = await request(server)
      .post("/api/admin/content/experiments")
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        topicId,
        gradeId: grade9Id,
        slug: videoSlug,
        title: "[DEMO] Thí nghiệm chỉ video 0 bước",
        description: "Kiểm thử ngưỡng 30 giây hoàn thành cho video thực nghiệm.",
        chemicalEquation: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
        mode: "YOUTUBE_REAL",
        safetyWarning:
          "Chỉ quan sát video thực nghiệm do giáo viên thực hiện, không tự làm tại nhà.",
      })
      .expect(201);
    const videoExpId = videoCreate.body.data.id as string;

    await request(server)
      .post(`/api/admin/content/experiments/${videoExpId}/media`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        mediaType: "YOUTUBE_EMBED",
        title: "Video thực nghiệm kiểm thử",
        url: "https://youtu.be/M7lc1UVf-VE",
        channelName: "LearnChemix Lab",
        durationSeconds: 120,
      })
      .expect(201);

    await request(server)
      .patch(`/api/admin/content/experiments/${videoExpId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED", reason: "Kiểm thử ngưỡng 30s" })
      .expect(200);

    const videoUnder = await request(server)
      .post(`/api/experiments/${videoSlug}/view`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ lastStepOrder: 0, watchSecondsDelta: 20 })
      .expect(200);
    expect(videoUnder.body.data.watchSeconds).toBe(20);
    expect(videoUnder.body.data.isCompleted).toBe(false);

    const videoDone = await request(server)
      .post(`/api/experiments/${videoSlug}/view`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ lastStepOrder: 0, watchSecondsDelta: 10 })
      .expect(200);
    expect(videoDone.body.data.watchSeconds).toBe(30);
    expect(videoDone.body.data.isCompleted).toBe(true);

    // 9. Archive -> xóa chunk, ghi audit log, học sinh nhận 404
    await request(server)
      .patch(`/api/admin/content/experiments/${expId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "ARCHIVED", reason: "Cập nhật kịch bản mới" })
      .expect(200);

    expect(
      await prisma.knowledgeChunk.count({
        where: { sourceType: KnowledgeSourceType.EXPERIMENT, sourceId: expId },
      }),
    ).toBe(0);
    await request(server)
      .get(`/api/experiments/${slug}`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(404);
  });
});
