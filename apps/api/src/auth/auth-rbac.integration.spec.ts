import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  EducationLevel,
  GradeCode,
  RoleCode,
  TeacherVerificationStatus,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import {
  EMAIL_PROVIDER,
  type EmailProvider,
  type ParentalConsentEmailPayload,
} from "../email/email.module";
import { RedisService } from "../redis/redis.module";
import {
  SUPABASE_AUTH_PROVIDER,
  type CreateSupabaseAuthUserInput,
  type CreateSupabaseAuthUserResult,
  type SupabaseAuthProvider,
} from "./supabase-auth.service";

interface IssuedTokenInput {
  authUserId: string;
  email: string;
  aal?: "aal1" | "aal2";
  provider?: string;
  emailVerified?: boolean;
  expiresIn?: string;
}

class InMemoryTestEmailProvider implements EmailProvider {
  readonly sent: ParentalConsentEmailPayload[] = [];

  async sendParentalConsentRequest(
    payload: ParentalConsentEmailPayload,
  ): Promise<void> {
    this.sent.push(payload);
  }

  async sendSupportContact(): Promise<"RESEND" | "DEV_FALLBACK"> {
    return "DEV_FALLBACK";
  }
}

class InMemoryTestSupabaseAuthProvider implements SupabaseAuthProvider {
  readonly createdUsers = new Map<string, { email: string }>();
  readonly resetRequests: string[] = [];

  async createAuthUser(
    input: CreateSupabaseAuthUserInput,
  ): Promise<CreateSupabaseAuthUserResult> {
    const authUserId = randomUUID();
    this.createdUsers.set(authUserId, { email: input.email });
    return {
      authUserId,
      emailVerificationRequired: true,
    };
  }

  async deleteAuthUser(authUserId: string): Promise<void> {
    this.createdUsers.delete(authUserId);
  }

  async sendPasswordResetEmail(email: string): Promise<void> {
    this.resetRequests.push(email);
  }
}

describe("Auth, RBAC, Parental Consent, Teacher Verification & DB Integrity (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-test-kid-1";
  const runPrefix = `t11-${randomUUID().slice(0, 8)}`;

  const emailProvider = new InMemoryTestEmailProvider();
  const supabaseProvider = new InMemoryTestSupabaseAuthProvider();

  let grade8Id: string;
  let grade10Id: string;

  // Test actors seeded directly in real PostgreSQL
  const actors = {} as Record<
    | "student"
    | "minorStudent"
    | "teacherPending"
    | "teacherVerified"
    | "contentEditor"
    | "supportAgent"
    | "analyst"
    | "superAdmin"
    | "suspendedStudent"
    | "deletedStudent",
    { userId: string; authUserId: string; email: string }
  >;

  async function signToken(input: IssuedTokenInput): Promise<string> {
    return new SignJWT({
      email: input.email,
      email_verified: input.emailVerified ?? true,
      aal: input.aal ?? "aal1",
      app_metadata: {
        provider: input.provider ?? "email",
      },
      // Giả lập user_metadata độc hại để chứng minh server KHÔNG tin user_metadata
      user_metadata: {
        role: "SUPER_ADMIN",
        roles: ["SUPER_ADMIN"],
      },
    })
      .setProtectedHeader({ alg: "RS256", kid: keyId })
      .setSubject(input.authUserId)
      .setIssuer(jwksIssuer)
      .setAudience("authenticated")
      .setIssuedAt()
      .setExpirationTime(input.expiresIn ?? "10m")
      .sign(privateKey);
  }

  async function seedActor(params: {
    key: keyof typeof actors;
    roleCode: RoleCode;
    displayName: string;
    dateOfBirth?: string;
    status?: UserStatus;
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
        dateOfBirth: params.dateOfBirth
          ? new Date(`${params.dateOfBirth}T00:00:00.000Z`)
          : null,
        gradeId: grade10Id,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date(),
        status: params.status ?? UserStatus.ACTIVE,
        userRoles: {
          create: { roleId: role.id },
        },
        preferences: {
          create: {},
        },
        ...(params.teacherVerificationStatus
          ? {
              teacherProfile: {
                create: {
                  schoolName: "THPT Thực Nghiệm Test",
                  province: "Hà Nội",
                  teachingGradeIds: [grade10Id],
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

    actors[params.key] = {
      userId: user.id,
      authUserId,
      email,
    };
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
    process.env["API_PORT"] = "4002";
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
    process.env["NEXT_PUBLIC_APP_URL"] = "http://localhost:3000";

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_PROVIDER)
      .useValue(emailProvider)
      .overrideProvider(SUPABASE_AUTH_PROVIDER)
      .useValue(supabaseProvider)
      .compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);

    // Đảm bảo seed danh mục grades & roles tồn tại (idempotent)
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
    const g10 = await prisma.grade.upsert({
      where: { code: GradeCode.GRADE_10 },
      update: {},
      create: {
        code: GradeCode.GRADE_10,
        name: "Lớp 10",
        level: EducationLevel.THPT,
        sortOrder: 10,
      },
    });
    grade8Id = g8.id;
    grade10Id = g10.id;

    for (const code of Object.values(RoleCode)) {
      await prisma.role.upsert({
        where: { code },
        update: {},
        create: { code, name: code },
      });
    }

    await seedActor({
      key: "student",
      roleCode: RoleCode.STUDENT,
      displayName: "Học sinh 17 tuổi",
      dateOfBirth: "2009-05-10",
    });
    await seedActor({
      key: "minorStudent",
      roleCode: RoleCode.STUDENT,
      displayName: "Học sinh 14 tuổi",
      dateOfBirth: "2012-06-15",
    });
    await seedActor({
      key: "teacherPending",
      roleCode: RoleCode.TEACHER,
      displayName: "Giáo viên chờ duyệt",
      teacherVerificationStatus: TeacherVerificationStatus.PENDING,
    });
    await seedActor({
      key: "teacherVerified",
      roleCode: RoleCode.TEACHER,
      displayName: "Giáo viên đã duyệt",
      teacherVerificationStatus: TeacherVerificationStatus.VERIFIED,
    });
    await seedActor({
      key: "contentEditor",
      roleCode: RoleCode.CONTENT_EDITOR,
      displayName: "Biên tập viên",
    });
    await seedActor({
      key: "supportAgent",
      roleCode: RoleCode.SUPPORT_AGENT,
      displayName: "Chuyên viên hỗ trợ",
    });
    await seedActor({
      key: "analyst",
      roleCode: RoleCode.ANALYST,
      displayName: "Chuyên viên phân tích",
    });
    await seedActor({
      key: "superAdmin",
      roleCode: RoleCode.SUPER_ADMIN,
      displayName: "Super Admin Test",
    });
    await seedActor({
      key: "suspendedStudent",
      roleCode: RoleCode.STUDENT,
      displayName: "Tài khoản bị khóa",
      status: UserStatus.SUSPENDED,
    });
    await seedActor({
      key: "deletedStudent",
      roleCode: RoleCode.STUDENT,
      displayName: "Tài khoản đã xóa",
      status: UserStatus.DELETED,
    });
  });

  afterAll(async () => {
    // Dọn khóa Redis rate-limit của phiên test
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

  describe("1. Ma trận quyền RBAC, 2FA (QD-04), Xác minh GV (QD-14) & Tài khoản bị khóa", () => {
    it("từ chối khách chưa đăng nhập (401) và JWT sai chữ ký/hết hạn (401)", async () => {
      const server = app.getHttpServer();
      await request(server).get("/api/auth/me").expect(401);
      await request(server)
        .get("/api/auth/me")
        .set("Authorization", "Bearer invalid.jwt.token")
        .expect(401);

      const expiredToken = await signToken({
        authUserId: actors.student.authUserId,
        email: actors.student.email,
        expiresIn: "-1m",
      });
      await request(server)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${expiredToken}`)
        .expect(401);
    });

    it("chặn tài khoản SUSPENDED và DELETED với 403 FORBIDDEN", async () => {
      const server = app.getHttpServer();
      const suspendedToken = await signToken(actors.suspendedStudent);
      const deletedToken = await signToken(actors.deletedStudent);

      const res1 = await request(server)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${suspendedToken}`)
        .expect(403);
      expect(res1.body.error.code).toBe("FORBIDDEN");

      const res2 = await request(server)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${deletedToken}`)
        .expect(403);
      expect(res2.body.error.code).toBe("FORBIDDEN");
    });

    it("kiểm tra bảng ma trận quyền trên toàn bộ vai trò cho /teachers/overview và /admin/**", async () => {
      const server = app.getHttpServer();

      const tokens = {
        student: await signToken(actors.student),
        teacherPending: await signToken(actors.teacherPending),
        teacherVerified: await signToken(actors.teacherVerified),
        contentEditor2fa: await signToken({ ...actors.contentEditor, aal: "aal2" }),
        supportAgent2fa: await signToken({ ...actors.supportAgent, aal: "aal2" }),
        analyst2fa: await signToken({ ...actors.analyst, aal: "aal2" }),
        superAdmin2fa: await signToken({ ...actors.superAdmin, aal: "aal2" }),
        superAdminNo2fa: await signToken({ ...actors.superAdmin, aal: "aal1" }),
        supportAgentNo2fa: await signToken({ ...actors.supportAgent, aal: "aal1" }),
      };

      const matrix: Array<{
        endpoint: string;
        token: string;
        expectedStatus: number;
        label: string;
      }> = [
        // /api/teachers/overview (QD-14)
        { endpoint: "/api/teachers/overview", token: tokens.student, expectedStatus: 403, label: "STUDENT -> teachers/overview" },
        { endpoint: "/api/teachers/overview", token: tokens.teacherPending, expectedStatus: 403, label: "TEACHER PENDING -> teachers/overview" },
        { endpoint: "/api/teachers/overview", token: tokens.teacherVerified, expectedStatus: 200, label: "TEACHER VERIFIED -> teachers/overview" },
        { endpoint: "/api/teachers/overview", token: tokens.superAdmin2fa, expectedStatus: 403, label: "SUPER_ADMIN -> teachers/overview" },

        // /api/admin/users (QD-04 + 2FA)
        { endpoint: "/api/admin/users", token: tokens.student, expectedStatus: 403, label: "STUDENT -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.teacherVerified, expectedStatus: 403, label: "TEACHER -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.contentEditor2fa, expectedStatus: 403, label: "CONTENT_EDITOR -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.analyst2fa, expectedStatus: 403, label: "ANALYST -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.supportAgentNo2fa, expectedStatus: 403, label: "SUPPORT_AGENT thiếu 2FA -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.superAdminNo2fa, expectedStatus: 403, label: "SUPER_ADMIN thiếu 2FA -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.supportAgent2fa, expectedStatus: 200, label: "SUPPORT_AGENT 2FA -> admin/users" },
        { endpoint: "/api/admin/users", token: tokens.superAdmin2fa, expectedStatus: 200, label: "SUPER_ADMIN 2FA -> admin/users" },

        // /api/admin/roles & /api/admin/audit-logs (chỉ SUPER_ADMIN + 2FA)
        { endpoint: "/api/admin/roles", token: tokens.supportAgent2fa, expectedStatus: 403, label: "SUPPORT_AGENT -> admin/roles" },
        { endpoint: "/api/admin/roles", token: tokens.contentEditor2fa, expectedStatus: 403, label: "CONTENT_EDITOR -> admin/roles" },
        { endpoint: "/api/admin/roles", token: tokens.analyst2fa, expectedStatus: 403, label: "ANALYST -> admin/roles" },
        { endpoint: "/api/admin/roles", token: tokens.superAdminNo2fa, expectedStatus: 403, label: "SUPER_ADMIN thiếu 2FA -> admin/roles" },
        { endpoint: "/api/admin/roles", token: tokens.superAdmin2fa, expectedStatus: 200, label: "SUPER_ADMIN 2FA -> admin/roles" },
        { endpoint: "/api/admin/audit-logs", token: tokens.supportAgent2fa, expectedStatus: 403, label: "SUPPORT_AGENT -> admin/audit-logs" },
        { endpoint: "/api/admin/audit-logs", token: tokens.superAdmin2fa, expectedStatus: 200, label: "SUPER_ADMIN 2FA -> admin/audit-logs" },
      ];

      for (const item of matrix) {
        const res = await request(server)
          .get(item.endpoint)
          .set("Authorization", `Bearer ${item.token}`);
        expect({ label: item.label, status: res.status }).toEqual({
          label: item.label,
          status: item.expectedStatus,
        });
      }

      // Kiểm chứng SUPPORT_AGENT chỉ thấy hồ sơ tối thiểu (email === null), còn SUPER_ADMIN thấy đầy đủ
      const supportRes = await request(server)
        .get("/api/admin/users?limit=5")
        .set("Authorization", `Bearer ${tokens.supportAgent2fa}`)
        .expect(200);
      expect(supportRes.body.data.length).toBeGreaterThan(0);
      for (const row of supportRes.body.data as Array<{ email: string | null }>) {
        expect(row.email).toBeNull();
      }

      const superRes = await request(server)
        .get("/api/admin/users?limit=5")
        .set("Authorization", `Bearer ${tokens.superAdmin2fa}`)
        .expect(200);
      expect(superRes.body.data[0].email).toEqual(expect.any(String));
    });

    it("chống IDOR: người dùng không thể đọc hồ sơ theo ID của người dùng khác", async () => {
      const server = app.getHttpServer();
      const studentToken = await signToken(actors.student);

      // Chính chủ -> 200
      const ownRes = await request(server)
        .get(`/api/users/${actors.student.userId}/profile`)
        .set("Authorization", `Bearer ${studentToken}`)
        .expect(200);
      expect(ownRes.body.data.id).toBe(actors.student.userId);
      expect(ownRes.body.data.authUserId).toBeUndefined();

      // Đổi ID sang người khác -> 403
      await request(server)
        .get(`/api/users/${actors.minorStudent.userId}/profile`)
        .set("Authorization", `Bearer ${studentToken}`)
        .expect(403);
    });
  });

  describe("2. Đăng ký, Quên mật khẩu, OAuth lần đầu idempotent & chặn leo thang quyền", () => {
    it("từ chối đăng ký vai trò SUPER_ADMIN và trường lạ; cho phép đăng ký STUDENT (<16t) và TEACHER (PENDING)", async () => {
      const server = app.getHttpServer();

      // Leo thang quyền -> 400
      await request(server)
        .post("/api/auth/register")
        .send({
          email: `${runPrefix}-evil@test.learnchemix.local`,
          password: "Password123",
          displayName: "Evil Admin",
          role: "SUPER_ADMIN",
          dateOfBirth: "2000-01-01",
          termsAccepted: true,
        })
        .expect(400);

      // Học sinh <16 tuổi đăng ký thành công
      const studentRes = await request(server)
        .post("/api/auth/register")
        .set("x-forwarded-for", "10.0.0.11")
        .send({
          email: `${runPrefix}-reg-student@test.learnchemix.local`,
          password: "Password123",
          displayName: "Nguyễn Minh Khôi",
          role: "STUDENT",
          dateOfBirth: "2012-03-20",
          gradeId: grade8Id,
          termsAccepted: true,
        })
        .expect(201);
      expect(studentRes.body.data.roles).toEqual(["STUDENT"]);
      expect(studentRes.body.data.teacherVerificationStatus).toBeNull();

      // Giáo viên đăng ký -> trạng thái PENDING
      const teacherRes = await request(server)
        .post("/api/auth/register")
        .set("x-forwarded-for", "10.0.0.12")
        .send({
          email: `${runPrefix}-reg-teacher@test.learnchemix.local`,
          password: "Password123",
          displayName: "Cô Trần Thu Hà",
          role: "TEACHER",
          schoolName: "THCS Nguyễn Du",
          province: "TP. Hồ Chí Minh",
          teachingGradeIds: [grade8Id, grade10Id],
          termsAccepted: true,
        })
        .expect(201);
      expect(teacherRes.body.data.roles).toEqual(["TEACHER"]);
      expect(teacherRes.body.data.teacherVerificationStatus).toBe("PENDING");
    });

    it("lần đăng nhập OAuth đầu tiên idempotent dưới 3 request song song và chặn OAuth email chưa xác minh", async () => {
      const server = app.getHttpServer();

      // OAuth email chưa xác minh -> 403
      const unverifiedOAuthToken = await signToken({
        authUserId: randomUUID(),
        email: `${runPrefix}-unverified-oauth@test.learnchemix.local`,
        provider: "google",
        emailVerified: false,
      });
      await request(server)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${unverifiedOAuthToken}`)
        .expect(403);

      // OAuth email đã xác minh, 3 request song song -> tạo đúng 1 user + 1 STUDENT role + 1 preferences
      const freshAuthId = randomUUID();
      const freshEmail = `${runPrefix}-oauth-race@test.learnchemix.local`;
      const freshToken = await signToken({
        authUserId: freshAuthId,
        email: freshEmail,
        provider: "google",
        emailVerified: true,
      });

      const responses = await Promise.all([
        request(server).get("/api/auth/me").set("Authorization", `Bearer ${freshToken}`),
        request(server).get("/api/auth/me").set("Authorization", `Bearer ${freshToken}`),
        request(server).get("/api/auth/me").set("Authorization", `Bearer ${freshToken}`),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(200);
        expect(res.body.data.roles).toEqual(["STUDENT"]);
        expect(res.body.data.email).toBe(freshEmail);
      }

      const dbUser = await prisma.user.findUniqueOrThrow({
        where: { authUserId: freshAuthId },
        include: { userRoles: true, preferences: true },
      });
      expect(dbUser.userRoles).toHaveLength(1);
      expect(dbUser.preferences).not.toBeNull();
    });

    it("quên mật khẩu trả thông báo trung tính giống nhau và bị rate-limit ở lần thứ 6", async () => {
      const server = app.getHttpServer();
      const clientIp = `10.10.${Math.floor(Math.random() * 200)}.1`;

      const resExisting = await request(server)
        .post("/api/auth/forgot-password")
        .set("x-forwarded-for", clientIp)
        .send({ email: actors.student.email })
        .expect(200);

      const resMissing = await request(server)
        .post("/api/auth/forgot-password")
        .set("x-forwarded-for", clientIp)
        .send({ email: "khong-ton-tai@test.learnchemix.local" })
        .expect(200);

      expect(resExisting.body.data.message).toBe(resMissing.body.data.message);

      // Gửi thêm 3 lần (tổng 5/5 được phép), lần thứ 6 phải trả 429 RATE_LIMITED
      for (let i = 0; i < 3; i += 1) {
        await request(server)
          .post("/api/auth/forgot-password")
          .set("x-forwarded-for", clientIp)
          .send({ email: `rate-${i}@test.learnchemix.local` })
          .expect(200);
      }

      const blocked = await request(server)
        .post("/api/auth/forgot-password")
        .set("x-forwarded-for", clientIp)
        .send({ email: "rate-over@test.learnchemix.local" })
        .expect(429);
      expect(blocked.body.error.code).toBe("RATE_LIMITED");
      expect(blocked.headers["retry-after"]).toBeDefined();
    });
  });

  describe("3. Đồng ý phụ huynh <16 tuổi (QD-08): token 1 lần, chống race & thu hồi", () => {
    it("chặn mua Premium khi chưa VERIFIED, xác nhận 1 lần an toàn dưới race và chặn lại ngay khi REVOKED", async () => {
      const server = app.getHttpServer();
      const minorToken = await signToken(actors.minorStudent);

      // Ban đầu <16t chưa có consent -> eligible = false
      const initEligibility = await request(server)
        .get("/api/parental-consent/payment-eligibility")
        .set("Authorization", `Bearer ${minorToken}`)
        .expect(200);
      expect(initEligibility.body.data.isUnder16).toBe(true);
      expect(initEligibility.body.data.eligible).toBe(false);

      // Không cho dùng chính email học sinh làm email phụ huynh
      await request(server)
        .post("/api/parental-consent/request")
        .set("Authorization", `Bearer ${minorToken}`)
        .send({ guardianEmail: actors.minorStudent.email })
        .expect(400);

      // Gửi yêu cầu tới email phụ huynh
      const sentBefore = emailProvider.sent.length;
      const reqRes = await request(server)
        .post("/api/parental-consent/request")
        .set("Authorization", `Bearer ${minorToken}`)
        .send({ guardianEmail: "phuhuynh.test@example.com" })
        .expect(200);
      expect(reqRes.body.data.consentStatus).toBe("PENDING");
      expect(reqRes.body.data.tokenHash).toBeUndefined();
      expect(reqRes.body.data.guardianEmailMasked).toContain("***@example.com");

      const lastEmail = emailProvider.sent[sentBefore];
      expect(lastEmail).toBeDefined();
      const tokenParam = new URL(lastEmail!.verifyUrl).searchParams.get("token");
      expect(tokenParam).toBeTruthy();

      // Kiểm tra trong DB chỉ lưu hash, không lưu raw token
      const consentRow = await prisma.parentalConsent.findUniqueOrThrow({
        where: { userId: actors.minorStudent.userId },
      });
      expect(consentRow.tokenHash).not.toBe(tokenParam);
      expect(consentRow.tokenHash).toHaveLength(64);

      // Gửi 2 request verify song song cùng 1 token -> chỉ đúng 1 thành công (200), 1 thất bại (400)
      const [v1, v2] = await Promise.all([
        request(server)
          .post("/api/parental-consent/verify")
          .send({ token: tokenParam }),
        request(server)
          .post("/api/parental-consent/verify")
          .send({ token: tokenParam }),
      ]);
      const statuses = [v1.status, v2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 400]);

      // Sau khi VERIFIED -> được phép tạo giao dịch Premium
      const verifiedEligibility = await request(server)
        .get("/api/parental-consent/payment-eligibility")
        .set("Authorization", `Bearer ${minorToken}`)
        .expect(200);
      expect(verifiedEligibility.body.data.eligible).toBe(true);
      expect(verifiedEligibility.body.data.consentStatus).toBe("VERIFIED");

      // Phụ huynh rút đồng ý -> chặn ngay lập tức
      const revokeRes = await request(server)
        .post("/api/parental-consent/revoke")
        .set("Authorization", `Bearer ${minorToken}`)
        .expect(200);
      expect(revokeRes.body.data.consentStatus).toBe("REVOKED");

      const revokedEligibility = await request(server)
        .get("/api/parental-consent/payment-eligibility")
        .set("Authorization", `Bearer ${minorToken}`)
        .expect(200);
      expect(revokedEligibility.body.data.eligible).toBe(false);
      expect(revokedEligibility.body.data.consentStatus).toBe("REVOKED");
    });
  });

  describe("4. Quản trị duyệt GV, đổi quyền, audit log bất biến & ràng buộc DB/RLS", () => {
    it("SUPER_ADMIN duyệt GV -> mở cổng /teachers/overview và ghi admin_audit_logs", async () => {
      const server = app.getHttpServer();
      const adminToken = await signToken({ ...actors.superAdmin, aal: "aal2" });
      const teacherToken = await signToken(actors.teacherPending);

      // Duyệt GV
      const verifyRes = await request(server)
        .post(`/api/admin/teachers/${actors.teacherPending.userId}/verify`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ reason: "Đã đối chiếu thẻ công tác giáo viên hợp lệ" })
        .expect(200);
      expect(verifyRes.body.data.verificationStatus).toBe("VERIFIED");

      // Giáo viên sau khi duyệt gọi /api/teachers/overview -> 200
      await request(server)
        .get("/api/teachers/overview")
        .set("Authorization", `Bearer ${teacherToken}`)
        .expect(200);

      // SUPER_ADMIN không được tự khóa chính mình
      await request(server)
        .patch(`/api/admin/users/${actors.superAdmin.userId}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "SUSPENDED", reason: "Thử tự khóa chính mình" })
        .expect(400);

      // Audit log đã ghi nhận hành động VERIFY_TEACHER
      const logsRes = await request(server)
        .get("/api/admin/audit-logs?actionCode=VERIFY_TEACHER")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);
      const matched = (logsRes.body.data as Array<{ entityId: string }>).find(
        (l) => l.entityId === actors.teacherPending.userId,
      );
      expect(matched).toBeDefined();
    });

    it("chứng minh ràng buộc DB: unique (user_id, role_id), trigger chặn sửa/xóa admin_audit_logs và RLS deny-all trên users", async () => {
      // 1. Chèn trùng user_roles phải lỗi unique constraint
      const studentRole = await prisma.role.findUniqueOrThrow({
        where: { code: RoleCode.STUDENT },
      });
      await expect(
        prisma.userRole.create({
          data: {
            userId: actors.student.userId,
            roleId: studentRole.id,
          },
        }),
      ).rejects.toThrow();

      // 2. UPDATE & DELETE trên admin_audit_logs bị trigger bất biến chặn ở tầng DB
      const latestAudit = await prisma.adminAuditLog.findFirstOrThrow({
        orderBy: { createdAt: "desc" },
      });
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE admin_audit_logs SET entity_type = 'TAMPERED' WHERE id = '${latestAudit.id}'`,
        ),
      ).rejects.toThrow(/nhật ký bất biến/i);
      await expect(
        prisma.$executeRawUnsafe(
          `DELETE FROM admin_audit_logs WHERE id = '${latestAudit.id}'`,
        ),
      ).rejects.toThrow(/nhật ký bất biến/i);

      // 3. Chứng minh RLS deny-all: role không có BYPASSRLS (giống khóa anon Supabase Data API) đọc bảng users được 0 dòng
      const rlsVisibleRows = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`
          DO $$
          BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'learnchemix_anon_probe') THEN
              CREATE ROLE learnchemix_anon_probe NOLOGIN NOBYPASSRLS;
            END IF;
          END $$;
        `);
        await tx.$executeRawUnsafe(
          `GRANT USAGE ON SCHEMA public TO learnchemix_anon_probe;`,
        );
        await tx.$executeRawUnsafe(
          `GRANT SELECT ON TABLE users TO learnchemix_anon_probe;`,
        );
        await tx.$executeRawUnsafe(`SET LOCAL ROLE learnchemix_anon_probe;`);
        return tx.$queryRawUnsafe<Array<{ id: string }>>(`SELECT id FROM users;`);
      });

      expect(rlsVisibleRows).toHaveLength(0);
    });
  });
});
