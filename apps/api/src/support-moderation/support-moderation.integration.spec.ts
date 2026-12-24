import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  AdminAuditActionCode,
  GradeCode,
  RoleCode,
  SupportTicketPriority,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";

describe("Lát 3.2 — Support Tickets, Child Safety Moderation, W26 User Detail & RBAC 2FA", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-mod-kid";
  const runPrefix = `t32-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let groupId: string;
  const createdUserIds: string[] = [];

  const actors = {} as Record<
    "studentA" | "studentB" | "supportAgent" | "analyst" | "superAdmin",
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
    grade8Id = (
      await prisma.grade.findUniqueOrThrow({ where: { code: GradeCode.GRADE_8 } })
    ).id;

    await seedActor("studentA", RoleCode.STUDENT, "Học sinh A");
    await seedActor("studentB", RoleCode.STUDENT, "Học sinh B");
    await seedActor("supportAgent", RoleCode.SUPPORT_AGENT, "Hỗ trợ viên 1");
    await seedActor("analyst", RoleCode.ANALYST, "Phân tích viên 1");
    await seedActor("superAdmin", RoleCode.SUPER_ADMIN, "Super Admin 32");

    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);
    const grp = await request(app.getHttpServer())
      .post("/api/groups")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: `Nhóm Mod ${runPrefix}`,
        codeBadge: "MD8",
        gradeId: grade8Id,
      })
      .expect(201);
    groupId = grp.body.data.id as string;

    await request(app.getHttpServer())
      .post("/api/groups/join")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ inviteCode: grp.body.data.inviteCode })
      .expect(200);
  }, 30000);

  afterAll(async () => {
    try {
      if (prisma) {
        if (groupId) {
          await prisma.contentReport.deleteMany({
            where: { reporterId: { in: createdUserIds } },
          });
          await prisma.supportTicketMessage.deleteMany({
            where: { ticket: { userId: { in: createdUserIds } } },
          });
          await prisma.supportTicket.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await prisma.groupMessage.deleteMany({ where: { groupId } });
          await prisma.groupMember.deleteMany({ where: { groupId } });
          await prisma.studyGroup.deleteMany({ where: { id: groupId } });
        }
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
    } finally {
      if (app) await app.close();
      if (jwksServer) {
        await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
      }
    }
  });

  it("1) Ticket chống IDOR, SUPPORT_AGENT 2FA trả lời ticket, chặn ANALYST & Admin chưa 2FA", async () => {
    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);
    const supportAal1 = await signToken({ ...actors.supportAgent, aal: "aal1" });
    const supportAal2 = await signToken({ ...actors.supportAgent, aal: "aal2" });
    const analystAal2 = await signToken({ ...actors.analyst, aal: "aal2" });

    const created = await request(app.getHttpServer())
      .post("/api/support/tickets")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        contactEmail: actors.studentA.email,
        category: "LEARNING_XP",
        subject: "Hỏi về điểm XP bài lớp 8",
        body: "Em vừa học xong bài lớp 8, nhờ thầy cô kiểm tra giúp ạ.",
      })
      .expect(201);
    const ticketId = created.body.data.id as string;

    // Học sinh B không được đọc ticket của A (chống IDOR 403)
    await request(app.getHttpServer())
      .get(`/api/support/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);

    // SUPPORT_AGENT chưa 2FA (aal1) & ANALYST bị chặn 403
    await request(app.getHttpServer())
      .get("/api/admin/tickets")
      .set("Authorization", `Bearer ${supportAal1}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/admin/tickets")
      .set("Authorization", `Bearer ${analystAal2}`)
      .expect(403);

    // SUPPORT_AGENT aal2 trả lời & cập nhật trạng thái -> ghi audit log
    await request(app.getHttpServer())
      .post(`/api/admin/tickets/${ticketId}/messages`)
      .set("Authorization", `Bearer ${supportAal2}`)
      .send({ body: "Chào em, đội hỗ trợ đã kiểm tra sổ cái XP cho em nhé." })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/admin/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${supportAal2}`)
      .send({ status: "RESOLVED", reason: "Đã phản hồi giải đáp cho học sinh" })
      .expect(200);
  });

  it("2) Báo cáo an toàn trẻ em tự nâng URGENT, SUPPORT_AGENT ẩn tin (HIDE_MESSAGE) nhưng bị chặn SUSPEND_USER, W26 tách quyền", async () => {
    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);
    const supportAal2 = await signToken({ ...actors.supportAgent, aal: "aal2" });
    const superAal2 = await signToken({ ...actors.superAdmin, aal: "aal2" });

    // B gửi tin nhắn trong nhóm -> A báo cáo CHILD_SAFETY
    const msgRes = await request(app.getHttpServer())
      .post(`/api/groups/${groupId}/messages`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ content: "Nhắn riêng số điện thoại cho mình nhé" })
      .expect(201);
    const messageId = msgRes.body.data.id as string;

    const reportRes = await request(app.getHttpServer())
      .post("/api/reports")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        targetType: "GROUP_MESSAGE",
        targetId: messageId,
        reasonCode: "CHILD_SAFETY",
        description: "Yêu cầu chia sẻ thông tin cá nhân trong nhóm học sinh.",
      })
      .expect(201);
    expect(reportRes.body.data.priority).toBe(SupportTicketPriority.URGENT);
    const reportId = reportRes.body.data.id as string;

    // SUPPORT_AGENT cố SUSPEND_USER -> 403 (chỉ SUPER_ADMIN theo QD-04)
    await request(app.getHttpServer())
      .patch(`/api/admin/reports/${reportId}/handle`)
      .set("Authorization", `Bearer ${supportAal2}`)
      .send({
        status: "ACTION_TAKEN",
        action: "SUSPEND_USER",
        resolutionNote: "Thử khóa người dùng từ tài khoản hỗ trợ",
      })
      .expect(403);

    // SUPPORT_AGENT thực hiện HIDE_MESSAGE -> thành công + tin biến mất khỏi GET messages + ghi HIDE_MESSAGE audit log
    await request(app.getHttpServer())
      .patch(`/api/admin/reports/${reportId}/handle`)
      .set("Authorization", `Bearer ${supportAal2}`)
      .send({
        status: "ACTION_TAKEN",
        action: "HIDE_MESSAGE",
        resolutionNote: "Ẩn tin nhắn xin thông tin cá nhân bảo vệ an toàn học sinh",
      })
      .expect(200);

    const msgsAfter = await request(app.getHttpServer())
      .get(`/api/groups/${groupId}/messages`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(
      (msgsAfter.body.data as Array<{ id: string }>).some(
        (m) => m.id === messageId,
      ),
    ).toBe(false);

    const hideAudit = await prisma.adminAuditLog.findFirst({
      where: {
        entityId: messageId,
        actionCode: AdminAuditActionCode.HIDE_MESSAGE,
      },
    });
    expect(hideAudit).not.toBeNull();

    // W26 GET /api/admin/users/:id -> SUPPORT_AGENT xem tối thiểu (email = null, canManageRolesAndXp = false); SUPER_ADMIN xem đầy đủ
    const w26Support = await request(app.getHttpServer())
      .get(`/api/admin/users/${actors.studentB.userId}`)
      .set("Authorization", `Bearer ${supportAal2}`)
      .expect(200);
    expect(w26Support.body.data.email).toBeNull();
    expect(w26Support.body.data.canManageRolesAndXp).toBe(false);

    const w26Super = await request(app.getHttpServer())
      .get(`/api/admin/users/${actors.studentB.userId}`)
      .set("Authorization", `Bearer ${superAal2}`)
      .expect(200);
    expect(w26Super.body.data.email).toBe(actors.studentB.email);
    expect(w26Super.body.data.canManageRolesAndXp).toBe(true);
  });
});
