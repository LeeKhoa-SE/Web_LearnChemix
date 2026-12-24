import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  EducationLevel,
  GameSessionStatus,
  GradeCode,
  RoleCode,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";
import { ActiveGameService } from "./active-game.service";

describe("Game Engine, Anti-Cheat, Unlock Chain & Admin CMS (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let activeGameService: ActiveGameService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-game-test-kid";
  const runPrefix = `t14-${randomUUID().slice(0, 8)}`;

  let topicId: string;
  let level1Id: string;
  let level2Id: string;
  let draftLevelId: string;

  const actors = {} as Record<
    "studentA" | "studentB" | "contentEditor" | "supportAgent",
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
    process.env["API_PORT"] = "4005";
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

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = modRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    activeGameService = app.get(ActiveGameService);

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

    const topic = await prisma.topic.create({
      data: {
        gradeId: grade8.id,
        slug: `${runPrefix}-topic-game`,
        title: "Chuyên đề Test Game 1.4",
        sortOrder: 99,
      },
    });
    topicId = topic.id;

    await Promise.all([
      seedActor({
        key: "studentA",
        roleCode: RoleCode.STUDENT,
        displayName: "Học sinh Game A",
      }),
      seedActor({
        key: "studentB",
        roleCode: RoleCode.STUDENT,
        displayName: "Học sinh Game B",
      }),
      seedActor({
        key: "contentEditor",
        roleCode: RoleCode.CONTENT_EDITOR,
        displayName: "Biên tập Game",
      }),
      seedActor({
        key: "supportAgent",
        roleCode: RoleCode.SUPPORT_AGENT,
        displayName: "Hỗ trợ chỉ xem",
      }),
    ]);
  });

  afterAll(async () => {
    const userIds = Object.values(actors).map((a) => a.userId);
    const levelIds = [level1Id, level2Id, draftLevelId].filter(Boolean);

    if (prisma) {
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
      }
      if (levelIds.length > 0) {
        await prisma.gameLevel.deleteMany({
          where: { id: { in: levelIds } },
        });
      }
      if (topicId) {
        await prisma.topic.deleteMany({ where: { id: topicId } });
      }
    }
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
      await new Promise<void>((res) => jwksServer.close(() => res()));
    }
  });

  it("Admin CMS phân quyền 2FA/RBAC chặt chẽ, Cổng Publish chặn màn thiếu bước/lỗi zone và ghi audit log", async () => {
    const studentToken = await signToken(actors.studentA);
    const editorAal1Token = await signToken({
      ...actors.contentEditor,
      aal: "aal1",
    });
    const editorAal2Token = await signToken({
      ...actors.contentEditor,
      aal: "aal2",
    });
    const supportAal2Token = await signToken({
      ...actors.supportAgent,
      aal: "aal2",
    });

    // STUDENT & thiếu 2FA bị chặn 403
    await request(app.getHttpServer())
      .get("/api/admin/games/levels")
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/admin/games/levels")
      .set("Authorization", `Bearer ${editorAal1Token}`)
      .expect(403);

    // SUPPORT_AGENT chỉ xem (GET 200, POST 403)
    await request(app.getHttpServer())
      .get("/api/admin/games/levels")
      .set("Authorization", `Bearer ${supportAal2Token}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/admin/games/levels")
      .set("Authorization", `Bearer ${supportAal2Token}`)
      .send({
        topicId,
        slug: `${runPrefix}-forbidden`,
        title: "Không được tạo",
        description: "Support agent không có quyền tạo màn chơi.",
        unlockOrder: 1,
      })
      .expect(403);

    // CONTENT_EDITOR tạo Màn 1 (DRAFT)
    const createRes = await request(app.getHttpServer())
      .post("/api/admin/games/levels")
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({
        topicId,
        slug: `${runPrefix}-level-1`,
        title: "[TEST] Màn 1 Zn + HCl",
        description: "Màn kiểm thử tự động đủ 5 loại bước mô phỏng.",
        difficulty: "EASY",
        unlockOrder: 1,
        baseXp: 20,
        timeLimitSeconds: 600,
      })
      .expect(201);

    level1Id = createRes.body.data.id;
    expect(createRes.body.data.aiLockEnforced).toBe(true);

    // Cổng Publish chặn khi chưa có bước nào
    await request(app.getHttpServer())
      .patch(`/api/admin/games/levels/${level1Id}/status`)
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({ status: "PUBLISHED" })
      .expect(400);

    // Nạp đủ 5 loại bước hợp lệ cho Màn 1
    await request(app.getHttpServer())
      .put(`/api/admin/games/levels/${level1Id}/steps`)
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({
        steps: [
          {
            stepOrder: 1,
            stepType: "VIDEO_INTRO",
            title: "Bước 1: Giới thiệu an toàn",
            instruction: "Đọc hướng dẫn an toàn và xác nhận.",
            hintText: "Nhấn xác nhận để bắt đầu.",
            sceneConfig: {
              visualStateBefore: "IDLE_BEAKER",
              visualStateAfter: "IDLE_BEAKER",
            },
            stepXp: 0,
            question: null,
          },
          {
            stepOrder: 2,
            stepType: "DRAG_DROP_APPARATUS",
            title: "Bước 2: Chọn dụng cụ",
            instruction: "Đặt ống nghiệm vào giá đỡ.",
            hintText: "Không dùng ngọn lửa gần khí H2.",
            sceneConfig: {
              visualStateBefore: "IDLE_BEAKER",
              visualStateAfter: "IDLE_BEAKER",
              zones: [{ id: "zone_stand", label: "Giá đỡ" }],
            },
            stepXp: 20,
            question: {
              promptText: "Đặt đúng dụng cụ vào giá đỡ:",
              explanationAfterAnswer: "Dùng ống nghiệm sạch ở nhiệt độ phòng.",
              pointsXp: 20,
              options: [
                {
                  optionKey: "TUBE",
                  label: "Ống nghiệm thủy tinh",
                  targetZone: "zone_stand",
                  isCorrect: true,
                  feedbackText: "Đúng ống nghiệm!",
                  sortOrder: 1,
                },
                {
                  optionKey: "FLAME",
                  label: "Đèn cồn hở",
                  targetZone: null,
                  isCorrect: false,
                  feedbackText: "Nguy hiểm gần H2!",
                  sortOrder: 2,
                },
              ],
            },
          },
          {
            stepOrder: 3,
            stepType: "DRAG_DROP_REAGENT",
            title: "Bước 3: Chọn hóa chất",
            instruction: "Đặt Zn vào zone_solid và HCl vào zone_liquid.",
            hintText: "Chọn kim loại Zn và acid HCl.",
            sceneConfig: {
              visualStateBefore: "IDLE_BEAKER",
              visualStateAfter: "CLEAR_SOLUTION",
              zones: [
                { id: "zone_solid", label: "Chất rắn" },
                { id: "zone_liquid", label: "Dung dịch" },
              ],
            },
            stepXp: 20,
            question: {
              promptText: "Đặt đúng cặp hóa chất:",
              explanationAfterAnswer: "Zn tác dụng với HCl loãng.",
              pointsXp: 20,
              options: [
                {
                  optionKey: "ZN",
                  label: "Zinc",
                  chemicalFormula: "Zn",
                  targetZone: "zone_solid",
                  isCorrect: true,
                  feedbackText: "Đúng Zn!",
                  sortOrder: 1,
                },
                {
                  optionKey: "HCL",
                  label: "Hydrochloric acid",
                  chemicalFormula: "HCl",
                  targetZone: "zone_liquid",
                  isCorrect: true,
                  feedbackText: "Đúng HCl!",
                  sortOrder: 2,
                },
                {
                  optionKey: "CU",
                  label: "Copper",
                  chemicalFormula: "Cu",
                  targetZone: null,
                  isCorrect: false,
                  feedbackText: "Cu không phản ứng với HCl loãng!",
                  sortOrder: 3,
                },
              ],
            },
          },
          {
            stepOrder: 4,
            stepType: "PREDICT_PHENOMENON",
            title: "Bước 4: Dự đoán hiện tượng",
            instruction: "Chọn hiện tượng đúng.",
            hintText: "Có khí không màu bay lên.",
            sceneConfig: {
              visualStateBefore: "CLEAR_SOLUTION",
              visualStateAfter: "GAS_BUBBLES_H2",
            },
            stepXp: 20,
            question: {
              promptText: "Hiện tượng quan sát được là gì?",
              explanationAfterAnswer: "Khí H2 không màu sủi bọt mạnh.",
              pointsXp: 20,
              options: [
                {
                  optionKey: "A",
                  label: "Sủi bọt khí không màu H2",
                  isCorrect: true,
                  feedbackText: "Chính xác!",
                  sortOrder: 1,
                },
                {
                  optionKey: "B",
                  label: "Kết tủa xanh lam",
                  isCorrect: false,
                  feedbackText: "Sai hiện tượng.",
                  sortOrder: 2,
                },
              ],
            },
          },
          {
            stepOrder: 5,
            stepType: "MULTIPLE_CHOICE",
            title: "Bước 5: Chọn phương trình cân bằng",
            instruction: "Chọn phương trình chuẩn.",
            hintText: "Kiểm tra số nguyên tử H và Cl.",
            sceneConfig: {
              visualStateBefore: "GAS_BUBBLES_H2",
              visualStateAfter: "GAS_BUBBLES_H2",
            },
            stepXp: 20,
            question: {
              promptText: "Phương trình đúng là:",
              explanationAfterAnswer: "Zn + 2HCl -> ZnCl2 + H2.",
              pointsXp: 20,
              options: [
                {
                  optionKey: "A",
                  label: "Zn + 2HCl -> ZnCl2 + H2",
                  isCorrect: true,
                  feedbackText: "Đúng phương trình!",
                  sortOrder: 1,
                },
                {
                  optionKey: "B",
                  label: "Zn + HCl -> ZnCl + H2",
                  isCorrect: false,
                  feedbackText: "Sai công thức muối.",
                  sortOrder: 2,
                },
              ],
            },
          },
        ],
      })
      .expect(200);

    // Publish Màn 1 thành công và ghi audit log
    await request(app.getHttpServer())
      .patch(`/api/admin/games/levels/${level1Id}/status`)
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({ status: "PUBLISHED", reason: "Duyệt màn kiểm thử 1" })
      .expect(200);

    const auditCount = await prisma.adminAuditLog.count({
      where: { entityId: level1Id, actionCode: "PUBLISH_GAME_LEVEL" },
    });
    expect(auditCount).toBe(1);

    // Tạo & Publish Màn 2 phụ thuộc Màn 1 (để test tự động mở khóa)
    const createL2 = await request(app.getHttpServer())
      .post("/api/admin/games/levels")
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({
        topicId,
        slug: `${runPrefix}-level-2`,
        title: "[TEST] Màn 2 Mở khóa sau Màn 1",
        description: "Màn 2 yêu cầu hoàn thành Màn 1 trước khi mở.",
        difficulty: "MEDIUM",
        unlockOrder: 2,
        prerequisiteLevelId: level1Id,
        baseXp: 25,
      })
      .expect(201);
    level2Id = createL2.body.data.id;

    await request(app.getHttpServer())
      .put(`/api/admin/games/levels/${level2Id}/steps`)
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({
        steps: [
          {
            stepOrder: 1,
            stepType: "VIDEO_INTRO",
            title: "Giới thiệu màn 2",
            instruction: "Xác nhận bắt đầu màn 2.",
            sceneConfig: { visualStateBefore: "BLUE_CUSO4_SOLUTION" },
            stepXp: 0,
            question: null,
          },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/admin/games/levels/${level2Id}/status`)
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({ status: "PUBLISHED" })
      .expect(200);

    // Tạo Màn DRAFT để chứng minh học sinh không mở được
    const createDraft = await request(app.getHttpServer())
      .post("/api/admin/games/levels")
      .set("Authorization", `Bearer ${editorAal2Token}`)
      .send({
        topicId,
        slug: `${runPrefix}-draft`,
        title: "[TEST] Màn nháp",
        description: "Màn nháp chưa publish không cho phép tạo phiên.",
        unlockOrder: 3,
      })
      .expect(201);
    draftLevelId = createDraft.body.data.id;
  });

  it("chặn màn DRAFT & màn bị khóa, không lộ đáp án trong JSON, chống race 2 tab, chống nhảy bước/nộp lặp, chấm 1-3 sao, mở khóa Màn 2 và chống cày XP khi chơi lại", async () => {
    const tokenA = await signToken(actors.studentA);

    // 1. Không mở được màn DRAFT (404) và màn 2 đang bị khóa (403)
    await request(app.getHttpServer())
      .post(`/api/games/levels/${draftLevelId}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/games/levels/${level2Id}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(403);

    // 2. Hai tab bấm mở Màn 1 song song -> trả cùng 1 phiên duy nhất
    const [tab1, tab2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/games/levels/${level1Id}/sessions`)
        .set("Authorization", `Bearer ${tokenA}`),
      request(app.getHttpServer())
        .post(`/api/games/levels/${level1Id}/sessions`)
        .set("Authorization", `Bearer ${tokenA}`),
    ]);
    expect(tab1.status).toBe(200);
    expect(tab2.status).toBe(200);
    expect(tab1.body.data.id).toBe(tab2.body.data.id);

    const sessionId: string = tab1.body.data.id;
    expect(await activeGameService.hasActiveGameSession(actors.studentA.userId)).toBe(
      true,
    );

    // 3. Quét JSON GET /sessions/:id — TUYỆT ĐỐI không có đáp án hay visualStateAfter
    const getSessRes = await request(app.getHttpServer())
      .get(`/api/games/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const rawJson = JSON.stringify(getSessRes.body);
    for (const forbidden of [
      "isCorrect",
      "is_correct",
      "targetZone",
      "target_zone",
      "explanationAfterAnswer",
      "visualStateAfter",
    ]) {
      expect(rawJson).not.toContain(forbidden);
    }

    // Lấy ID các bước từ DB chỉ phục vụ test assert anti-cheat
    const dbSteps = await prisma.gameStep.findMany({
      where: { gameLevelId: level1Id },
      orderBy: { stepOrder: "asc" },
      include: { question: { include: { options: true } } },
    });

    // 4. Chống nhảy bước: nộp step 2 khi đang ở step 1 -> 400
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[1]!.id,
        requestId: "req_skip_step_01",
        payload: { acknowledged: true },
      })
      .expect(400);

    // 5. Bước 1: VIDEO_INTRO (không XP)
    const ans1 = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[0]!.id,
        requestId: "req_step1_ack_01",
        payload: { acknowledged: true },
      })
      .expect(200);
    expect(ans1.body.data.isCorrect).toBe(true);
    expect(ans1.body.data.xpAwardedForStep).toBe(0);
    expect(ans1.body.data.nextStepOrder).toBe(2);

    // 6. Bước 2: DRAG_DROP_APPARATUS — thử sai (thừa vật nhiễu) rồi đúng lần 2 (50% XP = 10)
    const step2Opts = dbSteps[1]!.question!.options;
    const tubeOpt = step2Opts.find((o) => o.optionKey === "TUBE")!;
    const flameOpt = step2Opts.find((o) => o.optionKey === "FLAME")!;

    // Kiểm tra GET bước 2 vẫn không lộ targetZone/isCorrect
    const step2Get = await request(app.getHttpServer())
      .get(`/api/games/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(JSON.stringify(step2Get.body)).not.toContain("targetZone");
    expect(JSON.stringify(step2Get.body)).not.toContain("isCorrect");

    // Nộp optionId của bước 3 sang bước 2 -> 400
    const step3Opts = dbSteps[2]!.question!.options;
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[1]!.id,
        requestId: "req_step2_foreign_opt",
        payload: {
          placements: [{ optionId: step3Opts[0]!.id, zone: "zone_stand" }],
        },
      })
      .expect(400);

    // Nộp thừa đèn cồn -> sai, visualStateAfter = null
    const ans2Wrong = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[1]!.id,
        requestId: "req_step2_wrong_01",
        payload: {
          placements: [
            { optionId: tubeOpt.id, zone: "zone_stand" },
            { optionId: flameOpt.id, zone: "zone_stand" },
          ],
        },
      })
      .expect(200);
    expect(ans2Wrong.body.data.isCorrect).toBe(false);
    expect(ans2Wrong.body.data.visualStateAfter).toBeNull();
    expect(ans2Wrong.body.data.feedbackText).toContain("Nguy hiểm");

    // Nộp đúng lần 2 -> nhận 50% stepXp = 10
    const ans2Ok = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[1]!.id,
        requestId: "req_step2_ok_02",
        payload: {
          placements: [{ optionId: tubeOpt.id, zone: "zone_stand" }],
        },
      })
      .expect(200);
    expect(ans2Ok.body.data.isCorrect).toBe(true);
    expect(ans2Ok.body.data.xpAwardedForStep).toBe(10);

    // 7. Bước 3: DRAG_DROP_REAGENT — nộp đúng lần 1 (100% XP = 20)
    const znOpt = step3Opts.find((o) => o.optionKey === "ZN")!;
    const hclOpt = step3Opts.find((o) => o.optionKey === "HCL")!;
    const ans3 = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[2]!.id,
        requestId: "req_step3_ok_01",
        payload: {
          placements: [
            { optionId: znOpt.id, zone: "zone_solid" },
            { optionId: hclOpt.id, zone: "zone_liquid" },
          ],
        },
      })
      .expect(200);
    expect(ans3.body.data.isCorrect).toBe(true);
    expect(ans3.body.data.xpAwardedForStep).toBe(20);
    expect(ans3.body.data.visualStateAfter).toBe("CLEAR_SOLUTION");

    // 8. Bước 4: PREDICT_PHENOMENON + nộp lặp cùng requestId -> idempotent
    const step4Right = dbSteps[3]!.question!.options.find((o) => o.isCorrect)!;
    const ans4 = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[3]!.id,
        requestId: "req_step4_ok_dup",
        payload: { optionId: step4Right.id },
      })
      .expect(200);
    expect(ans4.body.data.isCorrect).toBe(true);
    expect(ans4.body.data.visualStateAfter).toBe("GAS_BUBBLES_H2");
    expect(ans4.body.data.isDuplicateRequest).toBe(false);

    const ans4Dup = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[3]!.id,
        requestId: "req_step4_ok_dup",
        payload: { optionId: step4Right.id },
      })
      .expect(200);
    expect(ans4Dup.body.data.isDuplicateRequest).toBe(true);
    expect(ans4Dup.body.data.xpAwardedForStep).toBe(20);

    // 9. Bước 5 (cuối): MULTIPLE_CHOICE -> chốt 2 sao (1 lần sai, 0 gợi ý), XP = 10+20+20+20 + base 20 = 90, mở khóa Màn 2
    const step5Right = dbSteps[4]!.question!.options.find((o) => o.isCorrect)!;
    const ans5 = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: dbSteps[4]!.id,
        requestId: "req_step5_final",
        payload: { optionId: step5Right.id },
      })
      .expect(200);

    expect(ans5.body.data.sessionStatus).toBe("COMPLETED");
    expect(ans5.body.data.completionSummary.starsEarned).toBe(2);
    expect(ans5.body.data.completionSummary.earnedXp).toBe(90);
    expect(ans5.body.data.completionSummary.xpDeltaAwarded).toBe(90);
    expect(
      ans5.body.data.completionSummary.unlockedNextLevels.some(
        (l: { id: string }) => l.id === level2Id,
      ),
    ).toBe(true);

    // Xem bảng kết quả W06
    const resultRes = await request(app.getHttpServer())
      .get(`/api/games/sessions/${sessionId}/result`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(resultRes.body.data.starsEarned).toBe(2);
    expect(resultRes.body.data.reviewSteps).toHaveLength(5);

    // Màn 2 nay đã mở khóa thành công!
    const startL2 = await request(app.getHttpServer())
      .post(`/api/games/levels/${level2Id}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    // Hủy phiên Màn 2 để test chơi lại Màn 1
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${startL2.body.data.id}/abandon`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);

    // 10. Chơi lại Màn 1 đạt điểm tối đa 3 sao (100 XP) -> chỉ cộng chênh +10 XP; chơi lần 3 -> +0 XP (chống cày XP QD-05)
    const playPerfect = async (tag: string) => {
      const s = await request(app.getHttpServer())
        .post(`/api/games/levels/${level1Id}/sessions`)
        .set("Authorization", `Bearer ${tokenA}`)
        .expect(200);
      const sid: string = s.body.data.id;
      await request(app.getHttpServer())
        .post(`/api/games/sessions/${sid}/answers`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ stepId: dbSteps[0]!.id, requestId: `${tag}_1`, payload: { acknowledged: true } })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/games/sessions/${sid}/answers`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ stepId: dbSteps[1]!.id, requestId: `${tag}_2`, payload: { placements: [{ optionId: tubeOpt.id, zone: "zone_stand" }] } })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/games/sessions/${sid}/answers`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ stepId: dbSteps[2]!.id, requestId: `${tag}_3`, payload: { placements: [{ optionId: znOpt.id, zone: "zone_solid" }, { optionId: hclOpt.id, zone: "zone_liquid" }] } })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/games/sessions/${sid}/answers`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ stepId: dbSteps[3]!.id, requestId: `${tag}_4`, payload: { optionId: step4Right.id } })
        .expect(200);
      return request(app.getHttpServer())
        .post(`/api/games/sessions/${sid}/answers`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ stepId: dbSteps[4]!.id, requestId: `${tag}_5`, payload: { optionId: step5Right.id } })
        .expect(200);
    };

    const replay2 = await playPerfect("replay2");
    expect(replay2.body.data.completionSummary.starsEarned).toBe(3);
    expect(replay2.body.data.completionSummary.earnedXp).toBe(100);
    expect(replay2.body.data.completionSummary.xpDeltaAwarded).toBe(10); // 100 - 90

    const replay3 = await playPerfect("replay3");
    expect(replay3.body.data.completionSummary.starsEarned).toBe(3);
    expect(replay3.body.data.completionSummary.xpDeltaAwarded).toBe(0); // Chống cày XP!
  });

  it("chống IDOR trên phiên người khác, ghi hints_used và tự chuyển EXPIRED khi quá expires_at (QD-06)", async () => {
    const tokenA = await signToken(actors.studentA);
    const tokenB = await signToken(actors.studentB);

    const sessRes = await request(app.getHttpServer())
      .post(`/api/games/levels/${level1Id}/sessions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const sessionId: string = sessRes.body.data.id;

    // Student B cố truy cập mọi endpoint phiên của Student A -> 403
    await request(app.getHttpServer())
      .get(`/api/games/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/hints`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/abandon`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/games/sessions/${sessionId}/result`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);

    // Chủ phiên xin gợi ý -> hintsUsed tăng lên 1
    const hintRes = await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/hints`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(hintRes.body.data.hintsUsed).toBe(1);

    // Giả lập hết giờ (expires_at < NOW) -> nộp đáp án bị từ chối 409 SESSION_EXPIRED & chuyển trạng thái EXPIRED
    await prisma.gameSession.update({
      where: { id: sessionId },
      data: {
        startedAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 10_000),
      },
    });

    const firstStep = await prisma.gameStep.findFirstOrThrow({
      where: { gameLevelId: level1Id, stepOrder: 1 },
    });

    await request(app.getHttpServer())
      .post(`/api/games/sessions/${sessionId}/answers`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        stepId: firstStep.id,
        requestId: "req_expired_session",
        payload: { acknowledged: true },
      })
      .expect(409);

    const dbAfter = await prisma.gameSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(dbAfter.status).toBe(GameSessionStatus.EXPIRED);
    expect(
      await activeGameService.hasActiveGameSession(actors.studentA.userId),
    ).toBe(false);
  });
});
