import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  AdminAuditActionCode,
  RoleCode,
  SubscriptionPlanCode,
  SubscriptionStatus,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";

describe("Lát 3.3 — Safe Ads 3 Slots (QD-23), Dedup Events, Separated Revenue (W17) & Analytics Summary (W09)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-ads-kid";
  const runPrefix = `t33-${randomUUID().slice(0, 8)}`;

  const createdUserIds: string[] = [];
  const createdCampaignIds: string[] = [];

  const actors = {} as Record<
    "studentFree" | "studentPremium" | "analyst" | "supportAgent" | "superAdmin",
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

  async function seedActor(
    key: keyof typeof actors,
    roleCode: RoleCode,
    displayName: string,
  ): Promise<void> {
    const authUserId = randomUUID();
    const email = `${runPrefix}-${key}@test.learnchemix.local`;
    const role = await prisma.role.findUniqueOrThrow({
      where: { code: roleCode },
    });
    const user = await prisma.user.create({
      data: {
        authUserId,
        email,
        displayName,
        status: UserStatus.ACTIVE,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date(),
        userRoles: { create: { roleId: role.id } },
        preferences: { create: {} },
      },
    });
    createdUserIds.push(user.id);
    actors[key] = { userId: user.id, authUserId, email };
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
    await new Promise<void>((resolve) =>
      jwksServer.listen(0, "127.0.0.1", () => resolve()),
    );
    const port = (jwksServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    jwksIssuer = `${baseUrl}/auth/v1`;

    process.env["NODE_ENV"] = "test";
    process.env["CORS_ORIGINS"] = "http://localhost:3000";
    process.env["DATABASE_URL"] =
      process.env["DATABASE_URL"] ??
      "postgresql://learnchemix:learnchemix_dev@localhost:5433/learnchemix_dev";
    process.env["REDIS_URL"] =
      process.env["REDIS_URL"] ?? "redis://localhost:6379";
    process.env["SUPABASE_URL"] = baseUrl;
    process.env["SUPABASE_JWKS_URL"] = `${baseUrl}/auth/v1/.well-known/jwks.json`;
    process.env["SUPABASE_JWT_AUDIENCE"] = "authenticated";
    process.env["SWAGGER_ENABLED"] = "false";

    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    await seedActor("studentFree", RoleCode.STUDENT, "HS Free Ads");
    await seedActor("studentPremium", RoleCode.STUDENT, "HS Premium AdFree");
    await seedActor("analyst", RoleCode.ANALYST, "Analyst 33");
    await seedActor("supportAgent", RoleCode.SUPPORT_AGENT, "Support 33");
    await seedActor("superAdmin", RoleCode.SUPER_ADMIN, "SuperAdmin 33");

    const premPlan = await prisma.subscriptionPlan.findUniqueOrThrow({
      where: { code: SubscriptionPlanCode.STUDENT_PREMIUM },
    });
    await prisma.userSubscription.create({
      data: {
        userId: actors.studentPremium.userId,
        planId: premPlan.id,
        billingCycle: "MONTHLY",
        status: SubscriptionStatus.ACTIVE,
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
        autoRenew: false,
      },
    });
  }, 30000);

  afterAll(async () => {
    try {
      if (prisma) {
        if (createdCampaignIds.length > 0) {
          await prisma.adCampaign.deleteMany({
            where: { id: { in: createdCampaignIds } },
          });
        }
        if (createdUserIds.length > 0) {
          await prisma.userSubscription.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          const auditAdmins = await prisma.adminAuditLog.findMany({
            where: { adminUserId: { in: createdUserIds } },
            select: { adminUserId: true },
          });
          const keep = new Set(auditAdmins.map((a) => a.adminUserId));
          const deletable = createdUserIds.filter((id) => !keep.has(id));
          if (deletable.length > 0) {
            await prisma.userPreference.deleteMany({
              where: { userId: { in: deletable } },
            });
            await prisma.userRole.deleteMany({
              where: { userId: { in: deletable } },
            });
            await prisma.user.deleteMany({ where: { id: { in: deletable } } });
          }
        }
      }
    } finally {
      if (app) await app.close();
      if (jwksServer) {
        await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
      }
    }
  });

  it("1) Server trả quảng cáo hợp lệ cho HS Free (chống đếm lặp Redis), trả null cho HS Premium (adFree)", async () => {
    const freeToken = await signToken(actors.studentFree);
    const premToken = await signToken(actors.studentPremium);

    const freeAd = await request(app.getHttpServer())
      .get("/api/ads/placement/LESSON_LIBRARY_BOTTOM")
      .set("Authorization", `Bearer ${freeToken}`)
      .expect(200);
    expect(freeAd.body.data).not.toBeNull();
    expect(freeAd.body.data.slotCode).toBe("LESSON_LIBRARY_BOTTOM");

    const premAd = await request(app.getHttpServer())
      .get("/api/ads/placement/LESSON_LIBRARY_BOTTOM")
      .set("Authorization", `Bearer ${premToken}`)
      .expect(200);
    expect(premAd.body.data).toBeNull();

    // Ghi nhận impression 2 lần liên tiếp -> lần 1 counted=true, lần 2 chống lặp counted=false
    const ev1 = await request(app.getHttpServer())
      .post("/api/ads/events")
      .set("Authorization", `Bearer ${freeToken}`)
      .send({
        campaignId: freeAd.body.data.campaignId,
        slotCode: "LESSON_LIBRARY_BOTTOM",
        eventType: "IMPRESSION",
      })
      .expect(200);
    expect(ev1.body.data.counted).toBe(true);

    const ev2 = await request(app.getHttpServer())
      .post("/api/ads/events")
      .set("Authorization", `Bearer ${freeToken}`)
      .send({
        campaignId: freeAd.body.data.campaignId,
        slotCode: "LESSON_LIBRARY_BOTTOM",
        eventType: "IMPRESSION",
      })
      .expect(200);
    expect(ev2.body.data.counted).toBe(false);
  });

  it("2) Ma trận quyền W17 & W09: ANALYST chỉ xem & xuất CSV ẩn danh (ghi audit EXPORT_REPORT), chỉ SUPER_ADMIN 2FA sửa slot/chiến dịch", async () => {
    const supportAal2 = await signToken({ ...actors.supportAgent, aal: "aal2" });
    const analystAal1 = await signToken({ ...actors.analyst, aal: "aal1" });
    const analystAal2 = await signToken({ ...actors.analyst, aal: "aal2" });
    const superAal2 = await signToken({ ...actors.superAdmin, aal: "aal2" });

    // SUPPORT_AGENT & ANALYST chưa 2FA bị chặn 403
    await request(app.getHttpServer())
      .get("/api/admin/revenue/summary")
      .set("Authorization", `Bearer ${supportAal2}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/admin/analytics/summary")
      .set("Authorization", `Bearer ${analystAal1}`)
      .expect(403);

    // SUPER_ADMIN tính lại analytics hôm nay -> đọc nhanh từ analytics_daily_summary
    await request(app.getHttpServer())
      .post("/api/admin/analytics/recompute")
      .set("Authorization", `Bearer ${superAal2}`)
      .expect(200);

    // ANALYST 2FA xem đủ 3 slot & doanh thu tách bạch
    const revRes = await request(app.getHttpServer())
      .get("/api/admin/revenue/summary?days=7")
      .set("Authorization", `Bearer ${analystAal2}`)
      .expect(200);
    expect(revRes.body.data.placements).toHaveLength(3);
    expect(revRes.body.data.canManageAdsAndPayments).toBe(false);
    expect(typeof revRes.body.data.totalSubscriptionRevenueVnd).toBe("number");
    expect(typeof revRes.body.data.totalAdRevenueVnd).toBe("number");

    const placementId = revRes.body.data.placements[0].id as string;

    // ANALYST không được sửa slot quảng cáo -> 403
    await request(app.getHttpServer())
      .patch(`/api/admin/ad-placements/${placementId}`)
      .set("Authorization", `Bearer ${analystAal2}`)
      .send({ isEnabled: false, reason: "Thử sửa từ ANALYST" })
      .expect(403);

    // SUPER_ADMIN tạo chiến dịch link http:// -> bị chặn 400 (chỉ https://)
    await request(app.getHttpServer())
      .post("/api/admin/ad-campaigns")
      .set("Authorization", `Bearer ${superAal2}`)
      .send({
        placementId,
        sponsorName: "Test Unsafe Link",
        bannerTitle: "Banner test link không an toàn",
        targetUrl: "http://insecure.example.com",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        cpmVnd: 10000,
        status: "DRAFT",
      })
      .expect(400);

    // SUPER_ADMIN tạo chiến dịch hợp lệ -> 201 + audit MANAGE_AD_CAMPAIGN
    const campRes = await request(app.getHttpServer())
      .post("/api/admin/ad-campaigns")
      .set("Authorization", `Bearer ${superAal2}`)
      .send({
        placementId,
        sponsorName: `Nhà tài trợ ${runPrefix}`,
        bannerTitle: "Tài liệu ôn tập bảng tuần hoàn GDPT 2018",
        targetUrl: "https://learnchemix.edu.vn/help",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        cpmVnd: 15000,
        status: "DRAFT",
      })
      .expect(201);
    createdCampaignIds.push(campRes.body.data.id as string);

    // ANALYST xuất CSV ẩn danh -> 200, không chứa email, ghi EXPORT_REPORT audit log
    const csvRes = await request(app.getHttpServer())
      .get("/api/admin/analytics/export?days=7")
      .set("Authorization", `Bearer ${analystAal2}`)
      .expect(200);
    expect(csvRes.body.data.csv).toContain("subscription_revenue_vnd_actual");
    expect(csvRes.body.data.csv).toContain("ad_revenue_vnd_estimated");
    expect(csvRes.body.data.csv).not.toContain("@test.");

    const exportAudit = await prisma.adminAuditLog.findFirst({
      where: {
        adminUserId: actors.analyst.userId,
        actionCode: AdminAuditActionCode.EXPORT_REPORT,
      },
    });
    expect(exportAudit).not.toBeNull();
  });
});
