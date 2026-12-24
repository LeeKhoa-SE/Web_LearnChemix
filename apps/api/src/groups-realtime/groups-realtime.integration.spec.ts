import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { SOCKET_EVENTS, type GroupMessageDto } from "@learnchemix/api-contracts";
import {
  GameLevelStatus,
  GradeCode,
  GroupGameRoomStatus,
  RoleCode,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import { io as createSocketClient, type Socket } from "socket.io-client";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { EnvService } from "../config/env.module";
import { PrismaService } from "../database/database.module";
import { GroupsRealtimeService } from "./groups-realtime.service";
import { RedisIoAdapter } from "./redis-io.adapter";

function waitForMatchingEvent<T>(
  socket: Socket,
  event: string,
  predicate: (payload: T) => boolean,
  timeoutMs = 6000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for matching socket event "${event}"`));
    }, timeoutMs);
    const handler = (payload: T) => {
      if (predicate(payload)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(payload);
      }
    };
    socket.on(event, handler);
  });
}

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 6000): Promise<T> {
  return waitForMatchingEvent<T>(socket, event, () => true, timeoutMs);
}

describe("Lát 3.1 — Groups Realtime Socket.IO (2 Instances + Redis Adapter), Phòng chơi nhóm QD-17, Khóa AI & BXH Nhóm", () => {
  let app1: INestApplication;
  let app2: INestApplication;
  let adapter1: RedisIoAdapter;
  let adapter2: RedisIoAdapter;
  let port1: number;
  let port2: number;
  let prisma: PrismaService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-realtime-kid";
  const runPrefix = `t31-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let publishedLevelId: string;
  let groupId: string;
  const createdUserIds: string[] = [];

  const actors = {} as Record<
    "hostA" | "memberB" | "outsiderC",
    { userId: string; authUserId: string; email: string }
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
    const jwksPort = (jwksServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${jwksPort}`;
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

    // Khởi chạy 2 instance độc lập dùng chung @socket.io/redis-adapter (lc-groups-realtime)
    const [mod1, mod2] = await Promise.all([
      Test.createTestingModule({ imports: [AppModule] }).compile(),
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ]);

    app1 = mod1.createNestApplication();
    app2 = mod2.createNestApplication();
    configureApiApp(app1);
    configureApiApp(app2);

    adapter1 = new RedisIoAdapter(app1, app1.get(EnvService));
    adapter2 = new RedisIoAdapter(app2, app2.get(EnvService));
    await Promise.all([adapter1.connectToRedis(), adapter2.connectToRedis()]);
    app1.useWebSocketAdapter(adapter1);
    app2.useWebSocketAdapter(adapter2);

    await app1.listen(0, "127.0.0.1");
    await app2.listen(0, "127.0.0.1");
    port1 = (app1.getHttpServer().address() as AddressInfo).port;
    port2 = (app2.getHttpServer().address() as AddressInfo).port;

    prisma = app1.get(PrismaService);
    const grade8 = await prisma.grade.findUniqueOrThrow({
      where: { code: GradeCode.GRADE_8 },
    });
    grade8Id = grade8.id;

    const lvl = await prisma.gameLevel.findFirstOrThrow({
      where: { status: GameLevelStatus.PUBLISHED },
      orderBy: { unlockOrder: "asc" },
      select: { id: true },
    });
    publishedLevelId = lvl.id;

    await seedStudent("hostA", "Chủ phòng A");
    await seedStudent("memberB", "Thành viên B");
    await seedStudent("outsiderC", "Người ngoài C");

    const tokenA = await signToken(actors.hostA);
    const tokenB = await signToken(actors.memberB);
    const createdGroup = await request(app1.getHttpServer())
      .post("/api/groups")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: `Nhóm Realtime ${runPrefix}`,
        codeBadge: "RT8",
        gradeId: grade8Id,
      })
      .expect(201);
    groupId = createdGroup.body.data.id as string;
    const inviteCode = createdGroup.body.data.inviteCode as string;

    await request(app1.getHttpServer())
      .post("/api/groups/join")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ inviteCode })
      .expect(200);
  }, 45000);

  afterAll(async () => {
    try {
      if (prisma) {
        if (groupId) {
          await prisma.groupRoomVote.deleteMany({
            where: { room: { groupId } },
          });
          await prisma.groupMessage.deleteMany({ where: { groupId } });
          await prisma.groupSharedItem.deleteMany({ where: { groupId } });
          await prisma.gameSession.deleteMany({
            where: { groupRoom: { groupId } },
          });
          await prisma.groupGameRoom.deleteMany({ where: { groupId } });
          await prisma.groupMember.deleteMany({ where: { groupId } });
          const hasGroupXp = await prisma.xpTransaction.count({
            where: { groupId },
          });
          if (hasGroupXp === 0) {
            await prisma.studyGroup.deleteMany({ where: { id: groupId } });
          } else {
            await prisma.studyGroup.updateMany({
              where: { id: groupId },
              data: { status: "ARCHIVED" },
            });
          }
        }
        if (createdUserIds.length > 0) {
          await prisma.aiMessage.deleteMany({
            where: { conversation: { userId: { in: createdUserIds } } },
          });
          await prisma.aiConversation.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await prisma.userGameUnlock.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await prisma.gameSession.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await prisma.userStreak.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await prisma.userPreference.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await prisma.userRole.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          const usersWithXp = await prisma.xpTransaction.findMany({
            where: { userId: { in: createdUserIds } },
            select: { userId: true },
          });
          const xpSet = new Set(usersWithXp.map((u) => u.userId));
          const deletable = createdUserIds.filter((id) => !xpSet.has(id));
          if (deletable.length > 0) {
            await prisma.user.deleteMany({ where: { id: { in: deletable } } });
          }
        }
      }
    } finally {
      if (app1) await app1.close();
      if (app2) await app2.close();
      if (adapter1) await adapter1.closeRedis();
      if (adapter2) await adapter2.closeRedis();
      if (jwksServer) {
        await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
      }
    }
  });

  it("1) Socket.IO 2 instance qua Redis Adapter: chặn thiếu JWT, phát chat xuyên instance, lọc từ cấm & khóa chat", async () => {
    const tokenA = await signToken(actors.hostA);
    const tokenB = await signToken(actors.memberB);
    const tokenC = await signToken(actors.outsiderC);

    // Thiếu JWT -> bị từ chối ngay ở handshake (connect_error)
    const unauthSocket = createSocketClient(`http://127.0.0.1:${port1}/realtime`, {
      transports: ["websocket"],
      reconnection: false,
    });
    const unauthRejected = new Promise<boolean>((resolve) => {
      unauthSocket.once("connect_error", () => resolve(true));
      unauthSocket.once("disconnect", () => resolve(true));
      setTimeout(() => resolve(false), 3000);
    });
    expect(await unauthRejected).toBe(true);
    unauthSocket.close();

    // Client A kết nối instance 1, Client B kết nối instance 2
    const socketA = createSocketClient(`http://127.0.0.1:${port1}/realtime`, {
      transports: ["websocket"],
      auth: { token: tokenA },
      reconnection: false,
    });
    const socketB = createSocketClient(`http://127.0.0.1:${port2}/realtime`, {
      transports: ["websocket"],
      auth: { token: tokenB },
      reconnection: false,
    });

    try {
      await Promise.all([
        waitForEvent(socketA, "connect"),
        waitForEvent(socketB, "connect"),
      ]);

      // Nhiều tab kết nối cùng lúc qua cả hai instance.
      const tabs = Array.from({ length: 10 }, (_, index) =>
        createSocketClient(`http://127.0.0.1:${index % 2 ? port1 : port2}/realtime`, {
          transports: ["websocket"],
          auth: { token: index % 2 ? tokenA : tokenB },
          reconnection: false,
          forceNew: true,
        }),
      );
      try {
        await Promise.all(tabs.map((tab) => waitForEvent(tab, "connect")));
        expect(tabs.every((tab) => tab.connected)).toBe(true);
      } finally {
        tabs.forEach((tab) => tab.close());
      }

      await new Promise<void>((resolve) =>
          socketA.emit(SOCKET_EVENTS.GROUP_JOIN, { groupId }, () => resolve()),
      );
      await new Promise<void>((resolve) =>
        socketB.emit(SOCKET_EVENTS.GROUP_JOIN, { groupId }, () => resolve()),
      );

      // Client A gửi trên Instance 1 -> Client B nhận trên Instance 2 nhờ Redis Adapter!
      const recvPromise = waitForEvent<GroupMessageDto>(
        socketB,
        SOCKET_EVENTS.CHAT_MESSAGE,
      );
      socketA.emit(SOCKET_EVENTS.CHAT_SEND, {
        groupId,
        content: "Xin chào nhóm Hóa 8 xuyên instance!",
      });
      const received = await recvPromise;
      expect(received.content).toBe("Xin chào nhóm Hóa 8 xuyên instance!");
      expect(received.senderId).toBe(actors.hostA.userId);

      // Chặn người ngoài nhóm xem lịch sử chat / gửi tin (403)
      await request(app1.getHttpServer())
        .get(`/api/groups/${groupId}/messages`)
        .set("Authorization", `Bearer ${tokenC}`)
        .expect(403);

      // Lọc từ ngữ nguy hiểm / không phù hợp (400)
      await request(app1.getHttpServer())
        .post(`/api/groups/${groupId}/messages`)
        .set("Authorization", `Bearer ${tokenB}`)
        .send({ content: "Hướng dẫn chế tạo bom tại nhà đi" })
        .expect(400);

      // Chủ nhóm khóa chat -> thành viên B bị chặn 403, sau đó mở khóa lại
      await request(app1.getHttpServer())
        .patch(`/api/groups/${groupId}/chat-lock`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ isChatLocked: true })
        .expect(200);

      await request(app1.getHttpServer())
        .post(`/api/groups/${groupId}/messages`)
        .set("Authorization", `Bearer ${tokenB}`)
        .send({ content: "Thử gửi khi khóa" })
        .expect(403);

      await request(app1.getHttpServer())
        .patch(`/api/groups/${groupId}/chat-lock`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ isChatLocked: false })
        .expect(200);
    } finally {
      socketA.close();
      socketB.close();
    }
  });

  it("2) Phòng chơi nhóm QD-17: khóa AI cho cả 2 thành viên khi PLAYING, không lộ đáp án, hòa phiếu theo host, chốt XP GROUP_ROOM & BXH nhóm", async () => {
    const tokenA = await signToken(actors.hostA);
    const tokenB = await signToken(actors.memberB);
    const tokenC = await signToken(actors.outsiderC);

    // Tạo phòng & thành viên B tham gia
    const created = await request(app1.getHttpServer())
      .post(`/api/groups/${groupId}/rooms`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ gameLevelId: publishedLevelId })
      .expect(201);
    const roomId = created.body.data.id as string;

    await request(app1.getHttpServer())
      .post(`/api/group-rooms/${roomId}/join`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);

    // Người ngoài C bị chặn 403
    await request(app1.getHttpServer())
      .post(`/api/group-rooms/${roomId}/join`)
      .set("Authorization", `Bearer ${tokenC}`)
      .expect(403);

    // Chủ phòng A bắt đầu phòng (WAITING -> PLAYING)
    const started = await request(app1.getHttpServer())
      .post(`/api/group-rooms/${roomId}/start`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(started.body.data.status).toBe(GroupGameRoomStatus.PLAYING);

    // Không bao giờ lộ isCorrect hay targetZone trong payload GET room state (Bất biến 1)
    const rawJson = JSON.stringify(started.body.data);
    expect(rawJson).not.toContain('"isCorrect"');
    expect(rawJson).not.toContain('"targetZone"');

    // Khóa AI Tutor tuyệt đối cho CẢ A và B khi phòng nhóm đang PLAYING (Bất biến 3, QD-06, QD-07)
    const aiBlockA = await request(app1.getHttpServer())
      .post("/api/ai-tutor/chat")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ message: "Phương trình Zn + HCl là gì?" })
      .expect(403);
    expect(aiBlockA.body.error.code).toBe("AI_LOCKED_DURING_ACTIVITY");

    const aiBlockB = await request(app1.getHttpServer())
      .post("/api/ai-tutor/chat")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ message: "Phương trình Zn + HCl là gì?" })
      .expect(403);
    expect(aiBlockB.body.error.code).toBe("AI_LOCKED_DURING_ACTIVITY");

    // Lấy toàn bộ bước + đáp án thật trong DB để kiểm chứng hòa phiếu (host thắng) & hoàn thành phòng
    const dbSteps = await prisma.gameStep.findMany({
      where: { gameLevelId: publishedLevelId },
      orderBy: { stepOrder: "asc" },
      include: { question: { include: { options: true } } },
    });

    for (let i = 0; i < dbSteps.length; i++) {
      const step = dbSteps[i]!;
      if (step.question && step.question.options.length >= 2) {
        const correctOpt = step.question.options.find((o) => o.isCorrect)!;
        const wrongOpt = step.question.options.find((o) => !o.isCorrect)!;

        // B chọn sai trước, A (chủ phòng) chọn đúng -> hòa 1-1 -> HOST_TIEBREAK chọn đáp án của A!
        await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomId}/vote`)
          .set("Authorization", `Bearer ${tokenB}`)
          .send({ selectedOptionId: wrongOpt.id })
          .expect(200);
        await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomId}/vote`)
          .set("Authorization", `Bearer ${tokenA}`)
          .send({ selectedOptionId: correctOpt.id })
          .expect(200);

        const resolved = await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomId}/resolve-step`)
          .set("Authorization", `Bearer ${tokenA}`)
          .expect(200);
        expect(resolved.body.data.resolution.decidedBy).toBe("HOST_TIEBREAK");
        expect(resolved.body.data.resolution.isCorrect).toBe(true);
      } else {
        await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomId}/resolve-step`)
          .set("Authorization", `Bearer ${tokenA}`)
          .expect(200);
      }
    }

    // Sau khi phòng FINISHED:
    // 1) AI Tutor được mở khóa cho cả A và B
    const statusAfterA = await request(app1.getHttpServer())
      .get("/api/ai-tutor/status")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(statusAfterA.body.data.lockedByActiveGame).toBe(false);

    // 2) Bảng xếp hạng nhóm lb:group:{groupId} ghi nhận điểm XP của A & B, chặn người ngoài C (403)
    const groupLb = await request(app1.getHttpServer())
      .get(`/api/leaderboard/groups/${groupId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(groupLb.body.data.entries.length).toBeGreaterThanOrEqual(2);
    expect(groupLb.body.data.entries[0].xp).toBeGreaterThan(0);

    await request(app1.getHttpServer())
      .get(`/api/leaderboard/groups/${groupId}`)
      .set("Authorization", `Bearer ${tokenC}`)
      .expect(403);
  });

  it("3) Chủ phòng rời phòng đang chờ tự động chuyển quyền host cho thành viên còn lại", async () => {
    const tokenA = await signToken(actors.hostA);
    const tokenB = await signToken(actors.memberB);

    const created = await request(app1.getHttpServer())
      .post(`/api/groups/${groupId}/rooms`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ gameLevelId: publishedLevelId })
      .expect(201);
    const roomId = created.body.data.id as string;

    await request(app1.getHttpServer())
      .post(`/api/group-rooms/${roomId}/join`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);

    const left = await request(app1.getHttpServer())
      .post(`/api/group-rooms/${roomId}/leave`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(left.body.data.newHostUserId).toBe(actors.memberB.userId);
  });

  it("4) QD-17 hết giờ với 1/2 phiếu: server tự chốt đúng 1 lần và phát xuyên 2 instance; 0 phiếu giữ chờ; đua với bấm thủ công không nhảy bước hay cộng đúp XP", async () => {
    const tokenA = await signToken(actors.hostA);
    const tokenB = await signToken(actors.memberB);
    const svc1 = app1.get(GroupsRealtimeService);
    const svc2 = app2.get(GroupsRealtimeService);
    const prevTimeout1 = svc1.getStepVoteTimeoutMs();
    const prevTimeout2 = svc2.getStepVoteTimeoutMs();

    const socketA = createSocketClient(`http://127.0.0.1:${port1}/realtime`, {
      transports: ["websocket"],
      auth: { token: tokenA },
      reconnection: false,
    });
    const socketB = createSocketClient(`http://127.0.0.1:${port2}/realtime`, {
      transports: ["websocket"],
      auth: { token: tokenB },
      reconnection: false,
    });

    try {
      svc1.setStepVoteTimeoutMs(200);
      svc2.setStepVoteTimeoutMs(200);

      await Promise.all([
        waitForEvent(socketA, "connect"),
        waitForEvent(socketB, "connect"),
      ]);

      const dbSteps = await prisma.gameStep.findMany({
        where: { gameLevelId: publishedLevelId },
        orderBy: { stepOrder: "asc" },
        include: { question: { include: { options: true } } },
      });
      const questionStep = dbSteps.find(
        (s) => s.question && s.question.options.length >= 2,
      );
      expect(questionStep).toBeDefined();

      // --- Ca A: Phòng 2 người có đúng 1 phiếu -> hết hạn tự chốt đúng 1 lần, cả 2 instance nhận event ---
      const createdAuto = await request(app1.getHttpServer())
        .post(`/api/groups/${groupId}/rooms`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ gameLevelId: publishedLevelId })
        .expect(201);
      const roomAutoId = createdAuto.body.data.id as string;

      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomAutoId}/join`)
        .set("Authorization", `Bearer ${tokenB}`)
        .expect(200);
      await new Promise<void>((resolve) =>
        socketA.emit(SOCKET_EVENTS.ROOM_JOIN, { roomId: roomAutoId }, () => resolve()),
      );
      await new Promise<void>((resolve) =>
        socketB.emit(SOCKET_EVENTS.ROOM_JOIN, { roomId: roomAutoId }, () => resolve()),
      );

      let resolvedCountA = 0;
      let resolvedCountB = 0;
      const onResolvedA = (payload: { stepOrder: number }) => {
        if (payload.stepOrder === questionStep!.stepOrder) resolvedCountA += 1;
      };
      const onResolvedB = (payload: { stepOrder: number }) => {
        if (payload.stepOrder === questionStep!.stepOrder) resolvedCountB += 1;
      };

      const startedAuto = await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomAutoId}/start`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
      expect(startedAuto.body.data.status).toBe(GroupGameRoomStatus.PLAYING);

      // Nếu bước 1 không có câu hỏi (VD VIDEO_INTRO), chủ phòng chốt nhanh để vào bước có câu hỏi
      for (const s of dbSteps) {
        if (s.stepOrder >= questionStep!.stepOrder) break;
        await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomAutoId}/resolve-step`)
          .set("Authorization", `Bearer ${tokenA}`)
          .send({ expectedStepOrder: s.stepOrder })
          .expect(200);
      }

      socketA.on(SOCKET_EVENTS.ROOM_STEP_RESOLVED, onResolvedA);
      socketB.on(SOCKET_EVENTS.ROOM_STEP_RESOLVED, onResolvedB);

      const resolvedEvtA = waitForMatchingEvent<{ stepOrder: number; decidedBy: string }>(
        socketA,
        SOCKET_EVENTS.ROOM_STEP_RESOLVED,
        (payload) => payload.stepOrder === questionStep!.stepOrder,
        4000,
      );
      const resolvedEvtB = waitForMatchingEvent<{ stepOrder: number; decidedBy: string }>(
        socketB,
        SOCKET_EVENTS.ROOM_STEP_RESOLVED,
        (payload) => payload.stepOrder === questionStep!.stepOrder,
        4000,
      );

      // Chỉ 1 người (memberB) bình chọn trong phòng 2 người
      const chosenOpt = questionStep!.question!.options[0]!;
      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomAutoId}/vote`)
        .set("Authorization", `Bearer ${tokenB}`)
        .send({ selectedOptionId: chosenOpt.id })
        .expect(200);

      const [evtA, evtB] = await Promise.all([resolvedEvtA, resolvedEvtB]);
      expect(evtA.stepOrder).toBe(questionStep!.stepOrder);
      expect(evtB.stepOrder).toBe(questionStep!.stepOrder);

      // Đợi thêm 1 nhịp để đảm bảo không phát lặp sự kiện tự chốt
      await new Promise((r) => setTimeout(r, 150));
      expect(resolvedCountA).toBe(1);
      expect(resolvedCountB).toBe(1);

      socketA.off(SOCKET_EVENTS.ROOM_STEP_RESOLVED, onResolvedA);
      socketB.off(SOCKET_EVENTS.ROOM_STEP_RESOLVED, onResolvedB);

      const stateAfterAuto = await request(app1.getHttpServer())
        .get(`/api/group-rooms/${roomAutoId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
      const hasNextStep = dbSteps.some(
        (s) => s.stepOrder > questionStep!.stepOrder,
      );
      if (hasNextStep) {
        expect(stateAfterAuto.body.data.currentStepOrder).toBeGreaterThan(
          questionStep!.stepOrder,
        );
      } else {
        expect(stateAfterAuto.body.data.status).toBe(
          GroupGameRoomStatus.FINISHED,
        );
      }

      // --- Ca B: 0 phiếu sau khi hết hạn -> giữ trạng thái chờ; khi có 1 phiếu đến sau hạn -> tự chốt ---
      const createdWait = await request(app1.getHttpServer())
        .post(`/api/groups/${groupId}/rooms`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ gameLevelId: publishedLevelId })
        .expect(201);
      const roomWaitId = createdWait.body.data.id as string;

      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomWaitId}/join`)
        .set("Authorization", `Bearer ${tokenB}`)
        .expect(200);
      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomWaitId}/start`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);

      for (const s of dbSteps) {
        if (s.stepOrder >= questionStep!.stepOrder) break;
        await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomWaitId}/resolve-step`)
          .set("Authorization", `Bearer ${tokenA}`)
          .send({ expectedStepOrder: s.stepOrder })
          .expect(200);
      }

      // Chờ quá 200ms mà KHÔNG ai bỏ phiếu
      await new Promise((r) => setTimeout(r, 320));
      const stillWaiting = await request(app1.getHttpServer())
        .get(`/api/group-rooms/${roomWaitId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
      expect(stillWaiting.body.data.status).toBe(GroupGameRoomStatus.PLAYING);
      expect(stillWaiting.body.data.currentStepOrder).toBe(
        questionStep!.stepOrder,
      );

      // Phiếu đầu tiên đến sau khi đã hết hạn -> tự chốt ngay đúng bước đó
      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomWaitId}/vote`)
        .set("Authorization", `Bearer ${tokenB}`)
        .send({ selectedOptionId: chosenOpt.id })
        .expect(200);

      const afterLateVote = await request(app1.getHttpServer())
        .get(`/api/group-rooms/${roomWaitId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
      if (hasNextStep) {
        expect(afterLateVote.body.data.currentStepOrder).toBeGreaterThan(
          questionStep!.stepOrder,
        );
      } else {
        expect(afterLateVote.body.data.status).toBe(
          GroupGameRoomStatus.FINISHED,
        );
      }

      // --- Ca C: Đua giữa tự chốt (2 instance) và bấm thủ công cùng lúc trên 1 bước ---
      const createdRace = await request(app1.getHttpServer())
        .post(`/api/groups/${groupId}/rooms`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ gameLevelId: publishedLevelId })
        .expect(201);
      const roomRaceId = createdRace.body.data.id as string;

      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomRaceId}/join`)
        .set("Authorization", `Bearer ${tokenB}`)
        .expect(200);
      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomRaceId}/start`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);

      for (const s of dbSteps) {
        if (s.stepOrder >= questionStep!.stepOrder) break;
        await request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomRaceId}/resolve-step`)
          .set("Authorization", `Bearer ${tokenA}`)
          .send({ expectedStepOrder: s.stepOrder })
          .expect(200);
      }

      const correctOpt =
        questionStep!.question!.options.find((o) => o.isCorrect) ?? chosenOpt;
      await request(app1.getHttpServer())
        .post(`/api/group-rooms/${roomRaceId}/vote`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ selectedOptionId: correctOpt.id })
        .expect(200);

      const roomBeforeRace = await prisma.groupGameRoom.findUniqueOrThrow({
        where: { id: roomRaceId },
        select: { teamXp: true, currentStepOrder: true },
      });
      await prisma.groupGameRoom.update({
        where: { id: roomRaceId },
        data: { stepStartedAt: new Date(Date.now() - 5000) },
      });

      const [auto1, auto2, manualRes] = await Promise.all([
        svc1.resolveExpiredStepIfReady(roomRaceId, questionStep!.stepOrder),
        svc2.resolveExpiredStepIfReady(roomRaceId, questionStep!.stepOrder),
        request(app1.getHttpServer())
          .post(`/api/group-rooms/${roomRaceId}/resolve-step`)
          .set("Authorization", `Bearer ${tokenA}`)
          .send({ expectedStepOrder: questionStep!.stepOrder }),
      ]);

      const winnersCount =
        (auto1 ? 1 : 0) +
        (auto2 ? 1 : 0) +
        (manualRes.status === 200 ? 1 : 0);
      expect(winnersCount).toBe(1);
      if (manualRes.status !== 200) {
        expect(manualRes.status).toBe(409);
      }

      const roomAfterRace = await prisma.groupGameRoom.findUniqueOrThrow({
        where: { id: roomRaceId },
        select: { status: true, currentStepOrder: true, teamXp: true },
      });
      const expectedNextStep = dbSteps.find(
        (s) => s.stepOrder > questionStep!.stepOrder,
      );
      if (expectedNextStep) {
        expect(roomAfterRace.currentStepOrder).toBe(expectedNextStep.stepOrder);
      } else {
        expect(roomAfterRace.status).toBe(GroupGameRoomStatus.FINISHED);
      }
      const expectedXpGain = correctOpt.isCorrect ? questionStep!.stepXp : 0;
      expect(roomAfterRace.teamXp).toBe(
        roomBeforeRace.teamXp + expectedXpGain,
      );
    } finally {
      svc1.setStepVoteTimeoutMs(prevTimeout1);
      svc2.setStepVoteTimeoutMs(prevTimeout2);
      socketA.close();
      socketB.close();
    }
  });
});
