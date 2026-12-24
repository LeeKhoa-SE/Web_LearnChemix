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
  TeacherVerificationStatus,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";
import { StorageService } from "../storage/storage.module";

describe("Lessons, Private S3/MinIO Signed URL & Admin CMS (Real Postgres + Redis + MinIO + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let storage: StorageService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-lessons-test-kid";
  const runPrefix = `t12-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let topicId: string;

  const actors = {} as Record<
    "student" | "teacherPending" | "teacherVerified" | "contentEditor" | "supportAgent" | "analyst",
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
    teacherVerificationStatus?: TeacherVerificationStatus;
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
        ...(params.teacherVerificationStatus
          ? {
              teacherProfile: {
                create: {
                  schoolName: "THPT Thử Nghiệm 1.2",
                  province: "Đà Nẵng",
                  teachingGradeIds: [grade8Id],
                  verificationStatus: params.teacherVerificationStatus,
                  verifiedAt:
                    params.teacherVerificationStatus ===
                    TeacherVerificationStatus.VERIFIED
                      ? new Date()
                      : null,
                },
              },
            }
          : {}),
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
    process.env["API_PORT"] = "4003";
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
    process.env["MINIO_ENDPOINT"] = "localhost";
    process.env["MINIO_PORT"] = "9000";
    process.env["MINIO_USE_SSL"] = "false";
    process.env["MINIO_ACCESS_KEY"] = "minioadmin";
    process.env["MINIO_SECRET_KEY"] = "minioadmin123";
    process.env["MINIO_BUCKET"] = "learnchemix-private";

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    storage = app.get(StorageService);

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

    await seedActor({ key: "student", roleCode: RoleCode.STUDENT, displayName: "Học sinh 1.2" });
    await seedActor({
      key: "teacherPending",
      roleCode: RoleCode.TEACHER,
      displayName: "GV chờ duyệt 1.2",
      teacherVerificationStatus: TeacherVerificationStatus.PENDING,
    });
    await seedActor({
      key: "teacherVerified",
      roleCode: RoleCode.TEACHER,
      displayName: "GV đã duyệt 1.2",
      teacherVerificationStatus: TeacherVerificationStatus.VERIFIED,
    });
    await seedActor({
      key: "contentEditor",
      roleCode: RoleCode.CONTENT_EDITOR,
      displayName: "Biên tập viên 1.2",
    });
    await seedActor({
      key: "supportAgent",
      roleCode: RoleCode.SUPPORT_AGENT,
      displayName: "Hỗ trợ viên 1.2",
    });
    await seedActor({
      key: "analyst",
      roleCode: RoleCode.ANALYST,
      displayName: "Phân tích viên 1.2",
    });

    const topic = await prisma.topic.create({
      data: {
        gradeId: grade8Id,
        slug: `${runPrefix}-topic`,
        title: "Chuyên đề kiểm thử Hóa học lớp 8",
        moleculeIconCode: "H2O",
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

  it("phân quyền CMS đúng QD-04: SUPPORT_AGENT chỉ xem, CONTENT_EDITOR 2FA toàn quyền ghi, thiếu 2FA hoặc vai trò khác bị 403", async () => {
    const server = app.getHttpServer();
    const studentToken = await signToken(actors.student);
    const analyst2fa = await signToken({ ...actors.analyst, aal: "aal2" });
    const support2fa = await signToken({ ...actors.supportAgent, aal: "aal2" });
    const editorNo2fa = await signToken({ ...actors.contentEditor, aal: "aal1" });
    const editor2fa = await signToken({ ...actors.contentEditor, aal: "aal2" });

    // Khách -> 401
    await request(server).get("/api/admin/content/lessons").expect(401);
    await request(server).get("/api/lessons").expect(401);

    // STUDENT / ANALYST / EDITOR thiếu 2FA -> 403
    await request(server).get("/api/admin/content/lessons").set("Authorization", `Bearer ${studentToken}`).expect(403);
    await request(server).get("/api/admin/content/lessons").set("Authorization", `Bearer ${analyst2fa}`).expect(403);
    await request(server).get("/api/admin/content/lessons").set("Authorization", `Bearer ${editorNo2fa}`).expect(403);

    // SUPPORT_AGENT (2FA) -> ĐỌC 200, GHI 403
    await request(server).get("/api/admin/content/lessons").set("Authorization", `Bearer ${support2fa}`).expect(200);
    await request(server)
      .post("/api/admin/content/lessons")
      .set("Authorization", `Bearer ${support2fa}`)
      .send({
        topicId,
        slug: `${runPrefix}-support-blocked`,
        title: "Bài học bị chặn",
        summary: "Support agent không có quyền tạo học liệu.",
      })
      .expect(403);

    // CONTENT_EDITOR (2FA) -> ĐỌC 200
    await request(server).get("/api/admin/content/lessons").set("Authorization", `Bearer ${editor2fa}`).expect(200);
  });

  it("chặn Publish khi thiếu nội dung hoặc phương trình lệch; Publish thành công đồng bộ knowledge_chunks + audit log; không lộ đáp án/storageKey; Signed URL MinIO thật & QD-20", async () => {
    const server = app.getHttpServer();
    const editor2fa = await signToken({ ...actors.contentEditor, aal: "aal2" });
    const studentToken = await signToken(actors.student);
    const teacherPendingToken = await signToken(actors.teacherPending);
    const teacherVerifiedToken = await signToken(actors.teacherVerified);

    const lessonSlug = `${runPrefix}-oxygen-demo`;

    // 1. Tạo bài DRAFT thiếu mục tiêu
    const createRes = await request(server)
      .post("/api/admin/content/lessons")
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        topicId,
        slug: lessonSlug,
        title: "[DEMO] Phản ứng của oxygen và hydrogen",
        summary: "Bài học thử nghiệm kiểm tra vòng đời CMS và bảo mật đáp án.",
        learningObjectives: [],
      })
      .expect(201);
    const lessonId = createRes.body.data.id as string;

    // 2. Học sinh đoán đúng slug bài DRAFT -> bắt buộc 404
    await request(server)
      .get(`/api/lessons/${lessonSlug}`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(404);
    await request(server)
      .get(`/api/lessons/${lessonSlug}/sections`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(404);

    // 3. Cố gắng Publish khi thiếu mục tiêu & thiếu sections -> 400
    await request(server)
      .patch(`/api/admin/content/lessons/${lessonId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED" })
      .expect(400);

    // 4. Cập nhật mục tiêu nhưng thêm phương trình KHÔNG CÂN BẰNG -> vẫn chặn Publish (400)
    await request(server)
      .patch(`/api/admin/content/lessons/${lessonId}`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        learningObjectives: ["Cân bằng đúng phương trình giữa hydrogen và oxygen."],
      })
      .expect(200);

    await request(server)
      .put(`/api/admin/content/lessons/${lessonId}/sections`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        sections: [
          {
            orderIndex: 1,
            title: "Mục 1: Phản ứng tổng hợp nước",
            contentMarkdown: "Khí **hydrogen** tác dụng với khí **oxygen** tạo thành nước.",
            chemicalEquations: [{ equation: "H2 + O2 -> H2O" }],
          },
        ],
      })
      .expect(200);

    const badPublishRes = await request(server)
      .patch(`/api/admin/content/lessons/${lessonId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED" })
      .expect(400);
    expect(badPublishRes.body.error.code).toBe("VALIDATION_FAILED");

    // 5. Sửa phương trình CÂN BẰNG + gắn câu Thử nhớ nhanh
    const sectionsRes = await request(server)
      .put(`/api/admin/content/lessons/${lessonId}/sections`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        sections: [
          {
            orderIndex: 1,
            title: "Mục 1: Phản ứng tổng hợp nước",
            contentMarkdown: "Khí **hydrogen** tác dụng với khí **oxygen** ở nhiệt độ cao tạo thành nước (24,79 L/mol ở 25 °C, 1 bar).",
            chemicalEquations: [
              { equation: "2H2 + O2 -> 2H2O", latex: "\\ce{2H2 + O2 ->[t^\\circ] 2H2O}" },
            ],
            quickTip: "Tỉ lệ mol giữa H2 và O2 là 2 : 1.",
            quickCheckQuestion: {
              prompt: "Hệ số cân bằng của O2 trong phương trình 2H2 + O2 -> 2H2O là:",
              options: [
                { key: "A", text: "1", isCorrect: true },
                { key: "B", text: "2", isCorrect: false },
                { key: "C", text: "3", isCorrect: false },
                { key: "D", text: "4", isCorrect: false },
              ],
              explanation: "Mỗi phân tử O2 cung cấp 2 nguyên tử O cho 2 phân tử H2O nên hệ số là 1.",
            },
          },
        ],
      })
      .expect(200);
    const sectionId = sectionsRes.body.data.sections[0].id as string;

    // 6. Chặn link YouTube không hợp lệ; cho phép đính kèm YouTube hợp lệ + 3 file thật trên MinIO
    await request(server)
      .post(`/api/admin/content/lessons/${lessonId}/resources`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        resourceType: "YOUTUBE_VIDEO",
        title: "Link giả mạo",
        externalUrl: "https://not-youtube.example/watch?v=M7lc1UVf-VE",
      })
      .expect(400);

    const freePdfKey = `test/${runPrefix}-free.pdf`;
    const teacherPdfKey = `test/${runPrefix}-teacher.pdf`;
    const premiumPdfKey = `test/${runPrefix}-premium.pdf`;
    const samplePdfContent = "%PDF-1.4\n%LearnChemix Demo PDF\n";
    await storage.putObject(freePdfKey, samplePdfContent, "application/pdf");
    await storage.putObject(teacherPdfKey, samplePdfContent, "application/pdf");
    await storage.putObject(premiumPdfKey, samplePdfContent, "application/pdf");

    const freeRes = await request(server)
      .post(`/api/admin/content/lessons/${lessonId}/resources`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        resourceType: "PDF_DOCUMENT",
        accessTier: "FREE",
        audience: "ALL",
        title: "Tài liệu cơ bản Miễn phí",
        storageKey: freePdfKey,
        fileSizeBytes: samplePdfContent.length,
        sortOrder: 1,
      })
      .expect(201);
    const freeResourceId = freeRes.body.data.id as string;

    const teacherRes = await request(server)
      .post(`/api/admin/content/lessons/${lessonId}/resources`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        resourceType: "LESSON_PLAN",
        accessTier: "FREE",
        audience: "TEACHER_ONLY",
        title: "Giáo án & Đáp án GV",
        storageKey: teacherPdfKey,
        sortOrder: 2,
      })
      .expect(201);
    const teacherResourceId = teacherRes.body.data.id as string;

    const premiumRes = await request(server)
      .post(`/api/admin/content/lessons/${lessonId}/resources`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        resourceType: "DOCX_WORKSHEET",
        accessTier: "PREMIUM",
        audience: "ALL",
        title: "Tài liệu nâng cao Premium",
        storageKey: premiumPdfKey,
        sortOrder: 3,
      })
      .expect(201);
    const premiumResourceId = premiumRes.body.data.id as string;

    const missingPdfKey = `test/${runPrefix}-missing.pdf`;
    const missingRes = await request(server)
      .post(`/api/admin/content/lessons/${lessonId}/resources`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({
        resourceType: "PDF_DOCUMENT",
        accessTier: "FREE",
        audience: "ALL",
        title: "Tài liệu thiếu tệp trên MinIO",
        storageKey: missingPdfKey,
        sortOrder: 4,
      })
      .expect(201);
    const missingResourceId = missingRes.body.data.id as string;

    // 7. Publish thành công -> kiểm tra audit log & knowledge_chunks
    await request(server)
      .patch(`/api/admin/content/lessons/${lessonId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "PUBLISHED", reason: "Đã duyệt chuyên môn Hóa học" })
      .expect(200);

    const chunkCountAfterPublish = await prisma.knowledgeChunk.count({
      where: {
        sourceType: KnowledgeSourceType.LESSON_SECTION,
        sourceId: sectionId,
        isApproved: true,
      },
    });
    expect(chunkCountAfterPublish).toBe(1);

    const publishAudit = await prisma.adminAuditLog.findFirst({
      where: { entityId: lessonId, actionCode: "PUBLISH_LESSON" },
    });
    expect(publishAudit).not.toBeNull();

    // 8. Học sinh đọc bài -> TUYỆT ĐỐI KHÔNG lộ isCorrect, explanation hay storageKey (Bất biến 1)
    const readerRes = await request(server)
      .get(`/api/lessons/${lessonSlug}/sections`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    const rawReaderJson = JSON.stringify(readerRes.body);
    expect(rawReaderJson).not.toContain("isCorrect");
    expect(rawReaderJson).not.toContain("explanation");
    expect(rawReaderJson).not.toContain("storageKey");
    expect(rawReaderJson).not.toContain(freePdfKey);

    // 9. Nộp câu Thử nhớ nhanh (sai rồi đúng) -> server chấm & tự tính progressPercent = 100
    const wrongSubmit = await request(server)
      .post(`/api/lessons/${lessonSlug}/sections/${sectionId}/quick-check`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ selectedOptionKey: "B" })
      .expect(200);
    expect(wrongSubmit.body.data.isCorrect).toBe(false);
    expect(wrongSubmit.body.data.explanation).toContain("hệ số là 1");
    expect(wrongSubmit.body.data.progress.progressPercent).toBe(0);

    const rightSubmit = await request(server)
      .post(`/api/lessons/${lessonSlug}/sections/${sectionId}/quick-check`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ selectedOptionKey: "A" })
      .expect(200);
    expect(rightSubmit.body.data.isCorrect).toBe(true);
    expect(rightSubmit.body.data.progress.progressPercent).toBe(100);
    expect(rightSubmit.body.data.progress.status).toBe("COMPLETED");

    // Gửi sectionId giả mạo -> 400
    await request(server)
      .post(`/api/lessons/${lessonSlug}/progress`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ completedSectionIds: [randomUUID()] })
      .expect(400);

    // 10. Signed URL MinIO thật & phân quyền TEACHER_ONLY / PREMIUM (QD-20)
    const signedRes = await request(server)
      .post(`/api/lessons/resources/${freeResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(signedRes.body.data.expiresInSeconds).toBeLessThanOrEqual(300);

    // Tải thật từ MinIO bằng Signed URL
    const downloadResp = await fetch(signedRes.body.data.url as string);
    expect(downloadResp.status).toBe(200);
    expect(await downloadResp.text()).toBe(samplePdfContent);

    // STUDENT & TEACHER PENDING bị chặn tải TEACHER_ONLY; TEACHER VERIFIED được phép
    await request(server)
      .post(`/api/lessons/resources/${teacherResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);
    await request(server)
      .post(`/api/lessons/resources/${teacherResourceId}/signed-url`)
      .set("Authorization", `Bearer ${teacherPendingToken}`)
      .expect(403);
    await request(server)
      .post(`/api/lessons/resources/${teacherResourceId}/signed-url`)
      .set("Authorization", `Bearer ${teacherVerifiedToken}`)
      .expect(200);

    // Tài liệu thiếu tệp trên MinIO -> 404 NOT_FOUND, không tăng downloadCount và không ghi log
    const missingSignedRes = await request(server)
      .post(`/api/lessons/resources/${missingResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(404);
    expect(missingSignedRes.body.error.code).toBe("NOT_FOUND");
    const missingRow = await prisma.lessonResource.findUniqueOrThrow({
      where: { id: missingResourceId },
      select: { downloadCount: true },
    });
    expect(missingRow.downloadCount).toBe(0);
    const missingLogCount = await prisma.resourceDownloadLog.count({
      where: { resourceId: missingResourceId },
    });
    expect(missingLogCount).toBe(0);

    // Tài liệu PREMIUM bị chặn với mã PREMIUM_REQUIRED
    const premBlocked = await request(server)
      .post(`/api/lessons/resources/${premiumResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);
    expect(premBlocked.body.error.code).toBe("PREMIUM_REQUIRED");

    // 11. Gỡ bài (ARCHIVED) -> gỡ knowledge_chunks + ghi audit log + học sinh nhận 404
    await request(server)
      .patch(`/api/admin/content/lessons/${lessonId}/status`)
      .set("Authorization", `Bearer ${editor2fa}`)
      .send({ status: "ARCHIVED", reason: "Cập nhật chương trình mới" })
      .expect(200);

    const chunkCountAfterArchive = await prisma.knowledgeChunk.count({
      where: {
        sourceType: KnowledgeSourceType.LESSON_SECTION,
        sourceId: sectionId,
      },
    });
    expect(chunkCountAfterArchive).toBe(0);

    await request(server)
      .get(`/api/lessons/${lessonSlug}`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(404);
  });
});
