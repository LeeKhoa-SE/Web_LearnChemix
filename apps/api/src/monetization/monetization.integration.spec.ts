import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  AccessTier,
  AdminAuditActionCode,
  GradeCode,
  LessonResourceType,
  LessonStatus,
  ParentalConsentStatus,
  PaymentTransactionStatus,
  QuotaFeatureCode,
  ResourceAudience,
  RoleCode,
  SubscriptionStatus,
  TeacherVerificationStatus,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { EnvService } from "../config/env.module";
import { PrismaService } from "../database/database.module";
import { StorageService } from "../storage/storage.module";
import { computeWebhookSignature } from "./payment-signature.util";

describe("Monetization, Quotas, Sandbox Payments, QD-08 & QD-20/QD-21 (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let envService: EnvService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-monetization-kid";
  const runPrefix = `t23-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let premiumAllResourceId: string;
  let teacherProResourceId: string;
  const createdUserIds: string[] = [];
  const createdGroupIds: string[] = [];

  const actors = {} as Record<
    | "studentMinor"
    | "studentAdult"
    | "studentRace"
    | "teacherVerified"
    | "superAdmin",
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
    birthYear?: number;
    verifiedTeacher?: boolean;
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
        dateOfBirth: new Date(Date.UTC(params.birthYear ?? 2005, 5, 15)),
        status: UserStatus.ACTIVE,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date(),
        userRoles: { create: { roleId: role.id } },
        preferences: { create: {} },
        ...(params.verifiedTeacher
          ? {
              teacherProfile: {
                create: {
                  schoolName: "THCS Nguyễn Du [DEMO]",
                  province: "TP. Hồ Chí Minh",
                  verificationStatus: TeacherVerificationStatus.VERIFIED,
                  verifiedAt: new Date(),
                },
              },
            }
          : {}),
      },
    });
    createdUserIds.push(user.id);
    actors[params.key] = { userId: user.id, authUserId, email };
  }

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await generateKeyPair("RS256");
    privateKey = privKey;
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = keyId;
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";

    jwksServer = createServer((req, res) => {
      if (req.url === "/auth/v1/.well-known/jwks.json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ keys: [publicJwk] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      jwksServer.listen(0, "127.0.0.1", () => resolve());
    });
    const port = (jwksServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    jwksIssuer = `${baseUrl}/auth/v1`;

    process.env["NODE_ENV"] = "test";
    process.env["CORS_ORIGINS"] =
      process.env["CORS_ORIGINS"] ?? "http://localhost:3000";
    process.env["DATABASE_URL"] =
      process.env["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev";
    process.env["REDIS_URL"] =
      process.env["REDIS_URL"] ?? "redis://localhost:6379";
    process.env["SUPABASE_URL"] = baseUrl;
    process.env["SUPABASE_JWKS_URL"] = `${baseUrl}/auth/v1/.well-known/jwks.json`;
    process.env["SUPABASE_JWT_AUDIENCE"] = "authenticated";
    process.env["SWAGGER_ENABLED"] = "false";

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    envService = app.get(EnvService);
    const storage = app.get(StorageService);

    const grade8 = await prisma.grade.findUniqueOrThrow({
      where: { code: GradeCode.GRADE_8 },
    });
    grade8Id = grade8.id;

    // Đảm bảo có tài liệu PREMIUM (ALL) và TEACHER_ONLY (PREMIUM) thuộc bài học PUBLISHED
    const publishedLesson = await prisma.lesson.findFirstOrThrow({
      where: { status: LessonStatus.PUBLISHED },
      select: { id: true },
    });

    let premAll = await prisma.lessonResource.findFirst({
      where: {
        lessonId: publishedLesson.id,
        accessTier: AccessTier.PREMIUM,
        audience: ResourceAudience.ALL,
        storageKey: { not: null },
      },
      select: { id: true, storageKey: true },
    });
    if (!premAll) {
      premAll = await prisma.lessonResource.create({
        data: {
          lessonId: publishedLesson.id,
          resourceType: LessonResourceType.PDF_DOCUMENT,
          accessTier: AccessTier.PREMIUM,
          audience: ResourceAudience.ALL,
          title: `[TEST ${runPrefix}] Tài liệu Premium ALL`,
          storageKey: `demo/${runPrefix}-prem-all.pdf`,
          sortOrder: 91,
        },
        select: { id: true, storageKey: true },
      });
    }
    if (premAll.storageKey && !(await storage.objectExists(premAll.storageKey))) {
      await storage.putObject(
        premAll.storageKey,
        "%PDF-1.4\n%LearnChemix Test Premium ALL PDF\n",
        "application/pdf",
      );
    }
    premiumAllResourceId = premAll.id;

    let teacherProRes = await prisma.lessonResource.findFirst({
      where: {
        lessonId: publishedLesson.id,
        accessTier: AccessTier.PREMIUM,
        audience: ResourceAudience.TEACHER_ONLY,
        storageKey: { not: null },
      },
      select: { id: true, storageKey: true },
    });
    if (!teacherProRes) {
      teacherProRes = await prisma.lessonResource.create({
        data: {
          lessonId: publishedLesson.id,
          resourceType: LessonResourceType.LESSON_PLAN,
          accessTier: AccessTier.PREMIUM,
          audience: ResourceAudience.TEACHER_ONLY,
          title: `[TEST ${runPrefix}] Giáo án Teacher Pro`,
          storageKey: `demo/${runPrefix}-teacher-pro.pdf`,
          sortOrder: 92,
        },
        select: { id: true, storageKey: true },
      });
    }
    if (
      teacherProRes.storageKey &&
      !(await storage.objectExists(teacherProRes.storageKey))
    ) {
      await storage.putObject(
        teacherProRes.storageKey,
        "%PDF-1.4\n%LearnChemix Test Teacher Pro PDF\n",
        "application/pdf",
      );
    }
    teacherProResourceId = teacherProRes.id;

    const currentYear = new Date().getFullYear();
    await seedActor({
      key: "studentMinor",
      roleCode: RoleCode.STUDENT,
      displayName: "HS Dưới 16",
      birthYear: currentYear - 14,
    });
    await seedActor({
      key: "studentAdult",
      roleCode: RoleCode.STUDENT,
      displayName: "HS Lớp 12",
      birthYear: currentYear - 17,
    });
    await seedActor({
      key: "studentRace",
      roleCode: RoleCode.STUDENT,
      displayName: "HS Race Quota",
      birthYear: currentYear - 17,
    });
    await seedActor({
      key: "teacherVerified",
      roleCode: RoleCode.TEACHER,
      displayName: "GV Đã Xác Minh",
      birthYear: 1990,
      verifiedTeacher: true,
    });
    await seedActor({
      key: "superAdmin",
      roleCode: RoleCode.SUPER_ADMIN,
      displayName: "Super Admin Monetization",
      birthYear: 1988,
    });
  }, 30000);

  afterAll(async () => {
    if (prisma) {
      if (createdGroupIds.length > 0) {
        await prisma.groupMember.deleteMany({
          where: { groupId: { in: createdGroupIds } },
        });
        await prisma.studyGroup.deleteMany({
          where: { id: { in: createdGroupIds } },
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.resourceDownloadLog.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.featureUsageQuota.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.paymentTransaction.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.userSubscription.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.quiz.deleteMany({
          where: { creatorId: { in: createdUserIds } },
        });
        await prisma.parentalConsent.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.teacherProfile.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.userPreference.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.userRole.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        // Lưu ý: admin_audit_logs bất biến (chỉ thêm) nên giữ lại bản ghi audit nếu có, không xóa user superAdmin nếu đã tạo audit log
        const nonAdminIds = createdUserIds.filter(
          (id) => id !== actors.superAdmin?.userId,
        );
        if (nonAdminIds.length > 0) {
          await prisma.user.deleteMany({ where: { id: { in: nonAdminIds } } });
        }
      }
    }
    if (app) {
      await app.close();
    }
    if (jwksServer) {
      await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
    }
  });

  it("1) GET /api/monetization/plans công khai trả đúng bảng giá QD-21 (giảm 10% năm)", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/monetization/plans")
      .expect(200);

    const plans = res.body.data as Array<{
      code: string;
      priceMonthlyVnd: number;
      priceYearlyVnd: number;
      yearlyDiscountPercent: number;
      dailyAiRequestsLimit: number;
      maxTeacherClasses: number;
    }>;

    const free = plans.find((p) => p.code === "FREE");
    const student = plans.find((p) => p.code === "STUDENT_PREMIUM");
    const teacher = plans.find((p) => p.code === "TEACHER_PRO");

    expect(free?.priceMonthlyVnd).toBe(0);
    expect(student).toMatchObject({
      priceMonthlyVnd: 49000,
      priceYearlyVnd: 529200,
      yearlyDiscountPercent: 10,
      dailyAiRequestsLimit: 60,
    });
    expect(teacher).toMatchObject({
      priceMonthlyVnd: 79000,
      priceYearlyVnd: 853200,
      yearlyDiscountPercent: 10,
      dailyAiRequestsLimit: 80,
      maxTeacherClasses: 20,
    });
  });

  it("2) QD-08: chặn <16 tuổi chưa VERIFIED parental consent khi checkout, mở sau khi VERIFIED", async () => {
    const minorToken = await signToken(actors.studentMinor);

    // Chưa có parental consent -> 403
    await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${minorToken}`)
      .send({
        planCode: "STUDENT_PREMIUM",
        billingCycle: "MONTHLY",
        provider: "VNPAY",
      })
      .expect(403);

    // Tạo bản ghi VERIFIED -> cho phép tạo checkout
    await prisma.parentalConsent.create({
      data: {
        userId: actors.studentMinor.userId,
        guardianEmail: "phuhuynh@test.learnchemix.local",
        consentStatus: ParentalConsentStatus.VERIFIED,
        verifiedAt: new Date(),
        policyVersion: "2026-01",
      },
    });

    const okRes = await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${minorToken}`)
      .send({
        planCode: "STUDENT_PREMIUM",
        billingCycle: "MONTHLY",
        provider: "VNPAY",
      })
      .expect(201);

    expect(okRes.body.data.amountVnd).toBe(49000);
    expect(okRes.body.data.sandboxMode).toBe(true);
    expect(okRes.body.data.paymentUrl).toContain("vnp_SecureHash=");

    // Học sinh không được mua TEACHER_PRO -> 403
    await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${minorToken}`)
      .send({
        planCode: "TEACHER_PRO",
        billingCycle: "MONTHLY",
        provider: "VNPAY",
      })
      .expect(403);
  });

  it("3) Webhook VNPay HMAC-SHA512 chống giả chữ ký/sai tiền, idempotent khi lặp, nối tiếp expires_at và mở khóa Premium/AI/Docs", async () => {
    const studentToken = await signToken(actors.studentAdult);
    const otherToken = await signToken(actors.studentMinor);

    // Trước khi mua Premium: chặn tải tài liệu PREMIUM và AI limit = 15
    await request(app.getHttpServer())
      .post(`/api/lessons/resources/${premiumAllResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);

    const aiBefore = await request(app.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(aiBefore.body.data.quota.dailyLimit).toBe(15);

    // Tạo checkout VNPay MONTHLY
    const checkoutRes = await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        planCode: "STUDENT_PREMIUM",
        billingCycle: "MONTHLY",
        provider: "VNPAY",
      })
      .expect(201);
    const txnRef = checkoutRes.body.data.providerTxnRef as string;

    // Chống IDOR: học sinh khác không được xem giao dịch này
    await request(app.getHttpServer())
      .get(`/api/monetization/transactions/${txnRef}`)
      .set("Authorization", `Bearer ${otherToken}`)
      .expect(403);

    // Sai chữ ký HMAC -> 403
    await request(app.getHttpServer())
      .post("/api/monetization/webhooks/vnpay")
      .send({
        providerTxnRef: txnRef,
        amountVnd: 49000,
        status: "SUCCEEDED",
        signature: "0".repeat(128),
      })
      .expect(403);

    // Đúng chữ ký nhưng giả mạo số tiền (1000đ) -> 400
    const badAmountSig = computeWebhookSignature({
      provider: "VNPAY",
      providerTxnRef: txnRef,
      amountVnd: 1000,
      status: "SUCCEEDED",
      secret: envService.vnpayHashSecret,
    });
    await request(app.getHttpServer())
      .post("/api/monetization/webhooks/vnpay")
      .send({
        providerTxnRef: txnRef,
        amountVnd: 1000,
        status: "SUCCEEDED",
        signature: badAmountSig,
      })
      .expect(400);

    // Webhook hợp lệ lần 1 -> 200 kích hoạt STUDENT_PREMIUM (autoRenew = false)
    const validSig = computeWebhookSignature({
      provider: "VNPAY",
      providerTxnRef: txnRef,
      amountVnd: 49000,
      status: "SUCCEEDED",
      secret: envService.vnpayHashSecret,
    });
    const wh1 = await request(app.getHttpServer())
      .post("/api/monetization/webhooks/vnpay")
      .send({
        providerTxnRef: txnRef,
        amountVnd: 49000,
        status: "SUCCEEDED",
        signature: validSig,
      })
      .expect(200);
    expect(wh1.body.data.processed).toBe(true);
    expect(wh1.body.data.idempotent).toBe(false);
    const firstExpiresAt = wh1.body.data.expiresAt as string;

    // Gửi lặp webhook lần 2 -> idempotent 200, KHÔNG kéo dài thêm hạn gói
    const wh2 = await request(app.getHttpServer())
      .post("/api/monetization/webhooks/vnpay")
      .send({
        providerTxnRef: txnRef,
        amountVnd: 49000,
        status: "SUCCEEDED",
        signature: validSig,
      })
      .expect(200);
    expect(wh2.body.data.idempotent).toBe(true);

    const meAfter1 = await request(app.getHttpServer())
      .get("/api/monetization/me")
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(meAfter1.body.data.effectivePlan.code).toBe("STUDENT_PREMIUM");
    expect(meAfter1.body.data.adFree).toBe(true);
    expect(meAfter1.body.data.activeSubscription.autoRenew).toBe(false);
    expect(meAfter1.body.data.activeSubscription.expiresAt).toBe(firstExpiresAt);

    // Mua thêm 1 tháng khi gói cũ còn hạn -> cộng nối tiếp +30 ngày từ firstExpiresAt
    const checkout2 = await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        planCode: "STUDENT_PREMIUM",
        billingCycle: "MONTHLY",
        provider: "VNPAY",
      })
      .expect(201);
    const txnRef2 = checkout2.body.data.providerTxnRef as string;
    const validSig2 = computeWebhookSignature({
      provider: "VNPAY",
      providerTxnRef: txnRef2,
      amountVnd: 49000,
      status: "SUCCEEDED",
      secret: envService.vnpayHashSecret,
    });
    const whExt = await request(app.getHttpServer())
      .post("/api/monetization/webhooks/vnpay")
      .send({
        providerTxnRef: txnRef2,
        amountVnd: 49000,
        status: "SUCCEEDED",
        signature: validSig2,
      })
      .expect(200);
    expect(
      new Date(whExt.body.data.expiresAt as string).getTime() -
        new Date(firstExpiresAt).getTime(),
    ).toBe(30 * 86_400_000);

    // Kiểm tra quyền lợi thực tế sau kích hoạt Premium:
    // 1) AI Tutor dailyLimit nâng lên 60
    const aiAfter = await request(app.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(aiAfter.body.data.quota.dailyLimit).toBe(60);

    // 2) Tải được tài liệu PREMIUM ALL và ghi resource_download_logs
    const dlRes = await request(app.getHttpServer())
      .post(`/api/lessons/resources/${premiumAllResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);
    expect(dlRes.body.data.url).toContain("X-Amz-Signature");
    const dlLogCount = await prisma.resourceDownloadLog.count({
      where: {
        userId: actors.studentAdult.userId,
        resourceId: premiumAllResourceId,
      },
    });
    expect(dlLogCount).toBeGreaterThanOrEqual(1);

    // 3) Học sinh Premium VẪN bị chặn tài liệu TEACHER_ONLY (QD-20)
    await request(app.getHttpServer())
      .post(`/api/lessons/resources/${teacherProResourceId}/signed-url`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);
  });

  it("4) TEACHER VERIFIED kích hoạt TEACHER_PRO qua MoMo HMAC-SHA256 mở khóa 20 lớp, AI 80/ngày và tài liệu TEACHER_ONLY + PREMIUM", async () => {
    const teacherToken = await signToken(actors.teacherVerified);

    // Free teacher bị chặn tải tài liệu TEACHER_ONLY + PREMIUM (QD-20)
    await request(app.getHttpServer())
      .post(`/api/lessons/resources/${teacherProResourceId}/signed-url`)
      .set("Authorization", `Bearer ${teacherToken}`)
      .expect(403);

    // Free teacher chỉ tạo được tối đa 2 lớp, lớp thứ 3 bị chặn 429 QUOTA_EXCEEDED
    for (let i = 1; i <= 2; i++) {
      const gRes = await request(app.getHttpServer())
        .post("/api/teachers/classes")
        .set("Authorization", `Bearer ${teacherToken}`)
        .send({
          name: `Lớp Free ${i} ${runPrefix}`,
          codeBadge: `FR${i}`,
          gradeId: grade8Id,
        })
        .expect(201);
      createdGroupIds.push(gRes.body.data.id as string);
    }
    await request(app.getHttpServer())
      .post("/api/teachers/classes")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        name: `Lớp Free 3 ${runPrefix}`,
        codeBadge: "FR3",
        gradeId: grade8Id,
      })
      .expect(429);

    // Mua TEACHER_PRO qua MoMo
    const checkout = await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        planCode: "TEACHER_PRO",
        billingCycle: "YEARLY",
        provider: "MOMO",
      })
      .expect(201);
    expect(checkout.body.data.amountVnd).toBe(853200);

    const txnRef = checkout.body.data.providerTxnRef as string;
    const momoSig = computeWebhookSignature({
      provider: "MOMO",
      providerTxnRef: txnRef,
      amountVnd: 853200,
      status: "SUCCEEDED",
      secret: envService.momoSecretKey,
    });
    await request(app.getHttpServer())
      .post("/api/monetization/webhooks/momo")
      .send({
        providerTxnRef: txnRef,
        amountVnd: 853200,
        status: "SUCCEEDED",
        signature: momoSig,
      })
      .expect(200);

    // Mở khóa lớp thứ 3, tải TEACHER_ONLY + PREMIUM và AI limit 80
    const g3 = await request(app.getHttpServer())
      .post("/api/teachers/classes")
      .set("Authorization", `Bearer ${teacherToken}`)
      .send({
        name: `Lớp Pro 3 ${runPrefix}`,
        codeBadge: "PR3",
        gradeId: grade8Id,
      })
      .expect(201);
    createdGroupIds.push(g3.body.data.id as string);

    const dlTeacherPro = await request(app.getHttpServer())
      .post(`/api/lessons/resources/${teacherProResourceId}/signed-url`)
      .set("Authorization", `Bearer ${teacherToken}`)
      .expect(200);
    expect(dlTeacherPro.body.data.url).toContain("X-Amz-Signature");

    const aiTeacher = await request(app.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${teacherToken}`)
      .expect(200);
    expect(aiTeacher.body.data.quota.dailyLimit).toBe(80);
  });

  it("5) Chống race condition nguyên tử trên feature_usage_quotas: 10 request song song tạo Quiz ngẫu nhiên gói FREE -> đúng 3 thành công, 7 bị 429", async () => {
    const raceToken = await signToken(actors.studentRace);

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        request(app.getHttpServer())
          .post("/api/quizzes/generate")
          .set("Authorization", `Bearer ${raceToken}`)
          .send({
            gradeId: grade8Id,
            topicIds: [],
            difficultyFilter: "MIXED",
            questionCount: 5,
            title: `Race Quiz ${idx + 1}`,
          }),
      ),
    );

    const okCount = responses.filter((r) => r.status === 201).length;
    const quotaExceededCount = responses.filter((r) => r.status === 429).length;

    expect(okCount).toBe(3);
    expect(quotaExceededCount).toBe(7);

    const quotaRows = await prisma.featureUsageQuota.findMany({
      where: {
        userId: actors.studentRace.userId,
        featureCode: QuotaFeatureCode.RANDOM_QUIZ_WEEKLY,
      },
    });
    expect(quotaRows).toHaveLength(1);
    expect(quotaRows[0]?.usedCount).toBe(3);
  });

  it("6) SUPER_ADMIN 2FA xác nhận thủ công VietQR và hoàn tiền (giữ bản ghi gốc REFUNDED, hủy gói, ghi audit log)", async () => {
    const studentToken = await signToken(actors.studentMinor);
    const adminAal1 = await signToken({ ...actors.superAdmin, aal: "aal1" });
    const adminAal2 = await signToken({ ...actors.superAdmin, aal: "aal2" });

    const qrCheckout = await request(app.getHttpServer())
      .post("/api/monetization/checkout")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        planCode: "STUDENT_PREMIUM",
        billingCycle: "MONTHLY",
        provider: "BANK_QR",
      })
      .expect(201);
    expect(qrCheckout.body.data.bankQrInfo.transferContent).toBe(
      qrCheckout.body.data.providerTxnRef,
    );
    const txId = qrCheckout.body.data.transactionId as string;

    // Admin chưa bật 2FA (aal1) bị chặn 403
    await request(app.getHttpServer())
      .post(`/api/admin/payments/${txId}/confirm-bank-qr`)
      .set("Authorization", `Bearer ${adminAal1}`)
      .send({ bankReferenceNote: "FT263520001234" })
      .expect(403);

    // SUPER_ADMIN aal2 xác nhận -> SUCCEEDED + audit CONFIRM_BANK_QR_PAYMENT
    const confirmRes = await request(app.getHttpServer())
      .post(`/api/admin/payments/${txId}/confirm-bank-qr`)
      .set("Authorization", `Bearer ${adminAal2}`)
      .send({ bankReferenceNote: "FT263520001234" })
      .expect(200);
    expect(confirmRes.body.data.status).toBe(PaymentTransactionStatus.SUCCEEDED);

    // Hoàn tiền -> REFUNDED (bản ghi gốc được giữ nguyên) + hủy gói + audit REFUND_PAYMENT
    const refundRes = await request(app.getHttpServer())
      .post(`/api/admin/payments/${txId}/refund`)
      .set("Authorization", `Bearer ${adminAal2}`)
      .send({ reason: "Phụ huynh yêu cầu hoàn tiền trong 24 giờ." })
      .expect(200);
    expect(refundRes.body.data.status).toBe(PaymentTransactionStatus.REFUNDED);

    const txInDb = await prisma.paymentTransaction.findUniqueOrThrow({
      where: { id: txId },
      include: { subscription: true },
    });
    expect(txInDb.status).toBe(PaymentTransactionStatus.REFUNDED);
    expect(txInDb.subscription.status).toBe(SubscriptionStatus.CANCELLED);

    const audits = await prisma.adminAuditLog.findMany({
      where: { entityId: txId },
      select: { actionCode: true },
    });
    const actionCodes = audits.map((a) => a.actionCode);
    expect(actionCodes).toContain(AdminAuditActionCode.CONFIRM_BANK_QR_PAYMENT);
    expect(actionCodes).toContain(AdminAuditActionCode.REFUND_PAYMENT);
  });
});
