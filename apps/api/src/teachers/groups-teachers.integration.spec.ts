import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  EducationLevel,
  ExperimentMode,
  ExperimentStatus,
  GradeCode,
  LessonStatus,
  QuestionDifficulty,
  QuizSource,
  QuizStatus,
  QuizVisibility,
  RoleCode,
  TeacherVerificationStatus,
  UserStatus,
} from "@prisma/client";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { XpService } from "../xp/xp.service";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";

describe("Groups, Verified Teacher Classes, 4-Type Assignments, Shuffle, Hide-Answers-Before-Due & Gradebook (Real Postgres + Redis + JWKS)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let jwksServer: Server;
  let privateKey: KeyLike;
  let jwksIssuer: string;
  const keyId = "learnchemix-teacher22-kid";
  const runPrefix = `t22-${randomUUID().slice(0, 8)}`;

  let grade8Id: string;
  let topicId: string;
  let quizId: string;
  let groupOnlyQuizId: string;
  let lessonId: string;
  let experimentId: string;
  const createdGroupIds: string[] = [];

  const actors = {} as Record<
    | "teacherVerifiedA"
    | "teacherVerifiedB"
    | "teacherPending"
    | "studentMember"
    | "studentOutsider",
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

  async function seedActor(params: {
    key: keyof typeof actors;
    roleCode: RoleCode;
    displayName: string;
    teacherStatus?: TeacherVerificationStatus;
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
        ...(params.teacherStatus
          ? {
              teacherProfile: {
                create: {
                  schoolName: "THPT Chuyên Hóa [DEMO]",
                  province: "TP. Hồ Chí Minh",
                  teachingGradeIds: [],
                  verificationStatus: params.teacherStatus,
                  verifiedAt:
                    params.teacherStatus === TeacherVerificationStatus.VERIFIED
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
    process.env["API_PORT"] = "4010";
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
        slug: `${runPrefix}-topic-teacher`,
        title: `Chuyên đề giao bài ${runPrefix}`,
        isActive: true,
      },
    });
    topicId = topic.id;

    await seedActor({
      key: "teacherVerifiedA",
      roleCode: RoleCode.TEACHER,
      displayName: "Cô Minh A",
      teacherStatus: TeacherVerificationStatus.VERIFIED,
    });
    await seedActor({
      key: "teacherVerifiedB",
      roleCode: RoleCode.TEACHER,
      displayName: "Thầy Hùng B",
      teacherStatus: TeacherVerificationStatus.VERIFIED,
    });
    await seedActor({
      key: "teacherPending",
      roleCode: RoleCode.TEACHER,
      displayName: "GV Chờ duyệt",
      teacherStatus: TeacherVerificationStatus.PENDING,
    });
    await seedActor({
      key: "studentMember",
      roleCode: RoleCode.STUDENT,
      displayName: "=CMD('calc') An", // cố tình chứa ký tự công thức kiểm tra không rò rỉ
    });
    await seedActor({
      key: "studentOutsider",
      roleCode: RoleCode.STUDENT,
      displayName: "HS Ngoài lớp",
    });

    // Tạo bài học, thí nghiệm, bộ Quiz PUBLIC & GROUP_ONLY cho test giao bài
    const lesson = await prisma.lesson.create({
      data: {
        topicId,
        slug: `${runPrefix}-lesson`,
        title: `Bài học giao bài ${runPrefix}`,
        summary: "Tóm tắt bài học chuẩn GDPT 2018.",
        status: LessonStatus.PUBLISHED,
        authorId: actors.teacherVerifiedA.userId,
        publishedAt: new Date(),
      },
    });
    lessonId = lesson.id;

    const exp = await prisma.experiment.create({
      data: {
        topicId,
        gradeId: grade8Id,
        authorId: actors.teacherVerifiedA.userId,
        slug: `${runPrefix}-exp`,
        title: `Thí nghiệm giao bài ${runPrefix}`,
        description: "Mô phỏng Zn + 2HCl -> ZnCl2 + H2.",
        chemicalEquation: "Zn + 2HCl -> ZnCl2 + H2",
        mode: ExperimentMode.SIMULATION_2D,
        safetyWarning: "Đeo kính bảo hộ khi làm thí nghiệm với hydrochloric acid.",
        status: ExperimentStatus.PUBLISHED,
      },
    });
    experimentId = exp.id;

    const quiz = await prisma.quiz.create({
      data: {
        creatorId: actors.teacherVerifiedA.userId,
        quizSource: QuizSource.TEACHER_CURATED,
        title: `Quiz giao lớp ${runPrefix}`,
        gradeId: grade8Id,
        visibility: QuizVisibility.PUBLIC,
        questionCount: 2,
        status: QuizStatus.PUBLISHED,
        questions: {
          create: [1, 2].map((idx) => ({
            orderIndex: idx,
            customPrompt: `Câu hỏi giao lớp ${idx}: 1 mol khí ở 25 °C, 1 bar chiếm bao nhiêu lít?`,
            customExplanation: "Thể tích mol khí chuẩn GDPT 2018 là 24,79 L/mol.",
            difficulty: QuestionDifficulty.RECOGNITION,
            points: 1,
            options: {
              create: [
                { optionKey: "A", contentText: "24,79 L", isCorrect: true, sortOrder: 1 },
                { optionKey: "B", contentText: "22,40 L", isCorrect: false, sortOrder: 2 },
                { optionKey: "C", contentText: "24,00 L", isCorrect: false, sortOrder: 3 },
                { optionKey: "D", contentText: "12,395 L", isCorrect: false, sortOrder: 4 },
              ],
            },
          })),
        },
      },
    });
    quizId = quiz.id;

    const gQuiz = await prisma.quiz.create({
      data: {
        creatorId: actors.teacherVerifiedA.userId,
        quizSource: QuizSource.CUSTOM_USER,
        title: `Quiz GROUP_ONLY ${runPrefix}`,
        gradeId: grade8Id,
        visibility: QuizVisibility.GROUP_ONLY,
        questionCount: 1,
        status: QuizStatus.PUBLISHED,
        questions: {
          create: {
            orderIndex: 1,
            customPrompt: "Câu nội bộ nhóm học",
            difficulty: QuestionDifficulty.RECOGNITION,
            points: 1,
            options: {
              create: [
                { optionKey: "A", contentText: "Đúng", isCorrect: true, sortOrder: 1 },
                { optionKey: "B", contentText: "Sai 1", isCorrect: false, sortOrder: 2 },
                { optionKey: "C", contentText: "Sai 2", isCorrect: false, sortOrder: 3 },
                { optionKey: "D", contentText: "Sai 3", isCorrect: false, sortOrder: 4 },
              ],
            },
          },
        },
      },
    });
    groupOnlyQuizId = gQuiz.id;
  }, 30_000);

  afterAll(async () => {
    const userIds = Object.values(actors).map((a) => a.userId);
    if (prisma) {
      await prisma.assignmentSubmission.deleteMany({
        where: { studentId: { in: userIds } },
      });
      await prisma.quizAttemptAnswer.deleteMany({
        where: { attempt: { userId: { in: userIds } } },
      });
      await prisma.quizAttempt.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.groupAssignment.deleteMany({
        where: { teacherId: { in: userIds } },
      });
      await prisma.groupMember.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.studyGroup.deleteMany({
        where: {
          OR: [{ id: { in: createdGroupIds } }, { ownerId: { in: userIds } }],
        },
      });
      await prisma.quiz.deleteMany({
        where: { id: { in: [quizId, groupOnlyQuizId] } },
      });
      await prisma.userExperimentView.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userLessonProgress.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.experiment.deleteMany({ where: { id: experimentId } });
      await prisma.lessonSection.deleteMany({ where: { lessonId } });
      await prisma.lesson.deleteMany({ where: { id: lessonId } });
      await prisma.topic.deleteMany({ where: { id: topicId } });
      await prisma.userStreak.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.teacherProfile.deleteMany({
        where: { userId: { in: userIds } },
      });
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
      const keys = await client.keys("rl:teachers:*");
      if (keys.length > 0) await client.del(...keys);
      const gKeys = await client.keys("rl:groups:*");
      if (gKeys.length > 0) await client.del(...gKeys);
    }
    if (app) await app.close();
    if (jwksServer) {
      await new Promise<void>((resolveClose) =>
        jwksServer.close(() => resolveClose()),
      );
    }
  });

  it("mở dashboard song song chỉ tạo một chuỗi học đầu tiên", async () => {
    const userId = actors.studentOutsider.userId;
    const xp = app.get(XpService);
    const streaks = await Promise.all(Array.from({ length: 8 }, () => xp.getMyStreak(userId)));
    expect(streaks.every((s) => s.totalXp === 0)).toBe(true);
    expect(await prisma.userStreak.count({ where: { userId } })).toBe(1);
  });

  it("1. QD-14: TEACHER PENDING & STUDENT bị chặn 403 trên mọi API quản lý lớp/giao bài", async () => {
    const pendingToken = await signToken(actors.teacherPending);
    const studentToken = await signToken(actors.studentMember);

    await request(app.getHttpServer())
      .get("/api/teachers/classes")
      .set("Authorization", `Bearer ${pendingToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/teachers/classes")
      .set("Authorization", `Bearer ${pendingToken}`)
      .send({
        name: "Lớp thử Pending",
        codeBadge: "H8P",
        gradeId: grade8Id,
      })
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/teachers/classes")
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(403);
  });

  it("2. Tạo lớp, mã mời, duyệt PENDING -> ACTIVE, GROUP_ONLY Quiz và chống IDOR giữa 2 GV VERIFIED", async () => {
    const tokenA = await signToken(actors.teacherVerifiedA);
    const tokenB = await signToken(actors.teacherVerifiedB);
    const studentInToken = await signToken(actors.studentMember);
    const studentOutToken = await signToken(actors.studentOutsider);

    // GV A tạo lớp với chế độ duyệt thành viên (requireMemberApproval = true)
    const classRes = await request(app.getHttpServer())
      .post("/api/teachers/classes")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: `Lớp 8A Hóa học ${runPrefix}`,
        codeBadge: "H8A",
        gradeId: grade8Id,
        requireMemberApproval: true,
        isChatLocked: true,
      })
      .expect(201);

    const classId = classRes.body.data.id as string;
    const inviteCode = classRes.body.data.inviteCode as string;
    createdGroupIds.push(classId);
    expect(inviteCode.length).toBeGreaterThanOrEqual(8);

    // Chống IDOR: GV B không xem được bảng điểm hay xuất Excel lớp GV A
    await request(app.getHttpServer())
      .get(`/api/teachers/classes/${classId}/gradebook`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/teachers/classes/${classId}/export`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);

    // HS vào lớp bằng mã mời -> ở trạng thái PENDING, chưa xem được chi tiết lớp
    const joinRes = await request(app.getHttpServer())
      .post("/api/groups/join")
      .set("Authorization", `Bearer ${studentInToken}`)
      .send({ inviteCode })
      .expect(200);
    expect(joinRes.body.data.membershipStatus).toBe("PENDING");

    await request(app.getHttpServer())
      .get(`/api/groups/${classId}`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .expect(403);

    // GV A duyệt thành viên PENDING -> ACTIVE
    const gradebookPending = await request(app.getHttpServer())
      .get(`/api/teachers/classes/${classId}/gradebook`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    const memberRowId = gradebookPending.body.data.pendingMembers[0].id as string;

    await request(app.getHttpServer())
      .patch(`/api/groups/${classId}/members/${memberRowId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ decision: "APPROVE" })
      .expect(200);

    // Sau khi ACTIVE: HS xem được lớp và truy cập được Quiz GROUP_ONLY; người ngoài bị 403!
    await request(app.getHttpServer())
      .get(`/api/groups/${classId}`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/quizzes/${groupOnlyQuizId}`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/quizzes/${groupOnlyQuizId}`)
      .set("Authorization", `Bearer ${studentOutToken}`)
      .expect(403);

    // Giao bài Quiz với shuffle + maxAttempts=1 + showAnswersAfterDue=true (hạn ở tương lai)
    const futureDue = new Date(Date.now() + 86_400_000).toISOString();
    const assignQuizRes = await request(app.getHttpServer())
      .post("/api/teachers/assignments")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        groupId: classId,
        assignmentType: "QUIZ",
        targetId: quizId,
        title: "Kiểm tra 15p Mol khí chuẩn",
        maxAttempts: 1,
        shuffleQuestions: true,
        shuffleOptions: true,
        dueAt: futureDue,
        showAnswersAfterDue: true,
      })
      .expect(201);
    const quizAssignmentId = assignQuizRes.body.data.id as string;

    // Giao thêm bài EXPERIMENT (QD-22)
    const assignExpRes = await request(app.getHttpServer())
      .post("/api/teachers/assignments")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        groupId: classId,
        assignmentType: "EXPERIMENT",
        targetId: experimentId,
        title: "Quan sát thí nghiệm Zn + HCl",
        maxAttempts: 3,
      })
      .expect(201);
    const expAssignmentId = assignExpRes.body.data.id as string;

    // Giao sai target_id không tồn tại -> 400
    await request(app.getHttpServer())
      .post("/api/teachers/assignments")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        groupId: classId,
        assignmentType: "LESSON",
        targetId: randomUUID(),
        title: "Bài không tồn tại",
      })
      .expect(400);

    // HS làm Quiz được giao -> nộp bài -> trước dueAt chỉ nhận điểm, ẩn review (show_answers_after_due)
    const startAttempt = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .send({ assignmentId: quizAssignmentId })
      .expect(200);
    const attemptId = startAttempt.body.data.attemptId as string;
    const qs = startAttempt.body.data.questions as Array<{ id: string }>;

    const submitAttempt = await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${attemptId}/submit`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .send({
        answers: qs.map((q) => ({ quizQuestionId: q.id, selectedOptionKey: "A" })),
      })
      .expect(200);

    expect(submitAttempt.body.data.score10).toBe(10);
    expect(submitAttempt.body.data.review).toBeNull();
    expect(submitAttempt.body.data.answersHiddenUntilDueAt).toBeTruthy();

    // Làm lần 2 vượt maxAttempts=1 -> 409 CONFLICT
    await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .send({ assignmentId: quizAssignmentId })
      .expect(409);

    // Đồng bộ bài tập EXPERIMENT sau khi HS xem thí nghiệm
    await prisma.userExperimentView.create({
      data: {
        userId: actors.studentMember.userId,
        experimentId,
        lastStepOrder: 3,
        isCompleted: true,
        watchSeconds: 120,
      },
    });
    const syncExpRes = await request(app.getHttpServer())
      .post(`/api/assignments/${expAssignmentId}/sync-submission`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .expect(200);
    expect(syncExpRes.body.data.status).toBe("SUBMITTED");
    expect(syncExpRes.body.data.score10).toBe(10);

    const section = await prisma.lessonSection.create({
      data: { lessonId, title: "Mục 1", orderIndex: 1, contentMarkdown: "Nội dung" },
    });
    const lessonAssignment = await request(app.getHttpServer())
      .post("/api/teachers/assignments")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ groupId: classId, assignmentType: "LESSON", targetId: lessonId,
        title: "Đọc bài lý thuyết", maxAttempts: 1, dueAt: futureDue })
      .expect(201);
    const assignmentId = lessonAssignment.body.data.id as string;
    const studentId = actors.studentMember.userId;
    await request(app.getHttpServer())
      .post(`/api/lessons/${runPrefix}-lesson/progress`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .send({ completedSectionIds: [section.id] })
      .expect(200);
    const where = { assignmentId_studentId: { assignmentId, studentId } };
    const automatic = await prisma.assignmentSubmission.findUniqueOrThrow({ where });
    expect(automatic.status).toBe("SUBMITTED");
    expect(Number(automatic.score10)).toBe(10);

    // Mô phỏng đồng bộ lại sau hạn với bài đã hoàn tất đúng hạn.
    const submittedAt = automatic.submittedAt;
    if (!submittedAt) throw new Error("Thiếu thời điểm nộp bài");
    await prisma.groupAssignment.update({ where: { id: assignmentId }, data: { dueAt: submittedAt } });
    const again = await request(app.getHttpServer())
      .post(`/api/assignments/${assignmentId}/sync-submission`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .expect(200);
    expect(again.body.data.status).toBe("SUBMITTED");
    expect((await prisma.assignmentSubmission.findUnique({ where }))?.submittedAt).toEqual(submittedAt);

    const expWhere = { assignmentId_studentId: { assignmentId: expAssignmentId, studentId } };
    const exp = await prisma.assignmentSubmission.findUniqueOrThrow({ where: expWhere });
    await prisma.groupAssignment.update({
      where: { id: expAssignmentId }, data: { dueAt: exp.submittedAt },
    });
    const expAgain = await request(app.getHttpServer())
      .post(`/api/assignments/${expAssignmentId}/sync-submission`)
      .set("Authorization", `Bearer ${studentInToken}`)
      .expect(200);
    expect(expAgain.body.data.status).toBe("SUBMITTED");
    expect((await prisma.assignmentSubmission.findUniqueOrThrow({ where: expWhere })).submittedAt)
      .toEqual(exp.submittedAt);

    // Kiểm tra bảng điểm: đủ điểm, KHÔNG lộ email học sinh
    const gradebookRes = await request(app.getHttpServer())
      .get(`/api/teachers/classes/${classId}/gradebook`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(gradebookRes.body.data.students).toHaveLength(1);
    expect(gradebookRes.body.data.students[0].averageScore10).toBe(10);
    expect(JSON.stringify(gradebookRes.body)).not.toContain(
      actors.studentMember.email,
    );

    // Yêu cầu xuất Excel bảng điểm -> trả 202 ACCEPTED + jobId
    const exportReq = await request(app.getHttpServer())
      .post(`/api/teachers/classes/${classId}/export`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(202);
    expect(exportReq.body.data.status).toBe("QUEUED");
    const exportJobId = exportReq.body.data.jobId as string;

    // GV B bị chặn xem trạng thái export của GV A
    await request(app.getHttpServer())
      .get(`/api/teachers/exports/${exportJobId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(403);
  });

  it("3. Làm lại Quiz được giao: không ghi đè bài đã nộp, giữ mốc nộp đầu/điểm cao nhất/lượt tốt nhất, phục hồi dữ liệu cũ IN_PROGRESS và giữ giới hạn lượt", async () => {
    const tokenB = await signToken(actors.teacherVerifiedB);
    const studentToken = await signToken(actors.studentOutsider);
    const studentId = actors.studentOutsider.userId;

    const classRes = await request(app.getHttpServer())
      .post("/api/teachers/classes")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        name: `Lớp 8B Làm lại Quiz ${runPrefix}`,
        codeBadge: "H8B",
        gradeId: grade8Id,
        requireMemberApproval: false,
      })
      .expect(201);
    const retryClassId = classRes.body.data.id as string;
    const inviteCode = classRes.body.data.inviteCode as string;
    createdGroupIds.push(retryClassId);

    await request(app.getHttpServer())
      .post("/api/groups/join")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ inviteCode })
      .expect(200);

    const futureDue = new Date(Date.now() + 86_400_000).toISOString();
    const mainAssignRes = await request(app.getHttpServer())
      .post("/api/teachers/assignments")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        groupId: retryClassId,
        assignmentType: "QUIZ",
        targetId: quizId,
        title: "Bài kiểm tra làm lại chính",
        maxAttempts: 4,
        dueAt: futureDue,
      })
      .expect(201);
    const assignmentMainId = mainAssignRes.body.data.id as string;

    const legacyAssignRes = await request(app.getHttpServer())
      .post("/api/teachers/assignments")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        groupId: retryClassId,
        assignmentType: "QUIZ",
        targetId: quizId,
        title: "Bài kiểm tra phục hồi dữ liệu cũ",
        maxAttempts: 2,
        dueAt: futureDue,
      })
      .expect(201);
    const assignmentLegacyId = legacyAssignRes.body.data.id as string;

    const mainWhere = {
      assignmentId_studentId: { assignmentId: assignmentMainId, studentId },
    };
    const legacyWhere = {
      assignmentId_studentId: { assignmentId: assignmentLegacyId, studentId },
    };

    // 1. assignmentMain - Lượt 1: 1 đúng (A), 1 sai (B) -> 5/10
    const start1 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentMainId })
      .expect(200);
    const attempt1Id = start1.body.data.attemptId as string;
    const qs1 = start1.body.data.questions as Array<{ id: string }>;

    const submit1 = await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${attempt1Id}/submit`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        answers: [
          { quizQuestionId: qs1[0]!.id, selectedOptionKey: "A" },
          { quizQuestionId: qs1[1]!.id, selectedOptionKey: "B" },
        ],
      })
      .expect(200);
    expect(submit1.body.data.score10).toBe(5);

    const subAfter1 = await prisma.assignmentSubmission.findUniqueOrThrow({
      where: mainWhere,
    });
    expect(subAfter1.status).toBe("SUBMITTED");
    expect(Number(subAfter1.score10)).toBe(5);
    expect(subAfter1.quizAttemptId).toBe(attempt1Id);
    const firstSubmittedAt = subAfter1.submittedAt;
    if (!firstSubmittedAt) throw new Error("Thiếu mốc nộp hợp lệ đầu tiên");

    // 2. Mở lượt 2 rồi Kết thúc sớm (abandon) -> không ghi đè bài đã nộp
    const start2 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentMainId })
      .expect(200);
    const attempt2Id = start2.body.data.attemptId as string;

    const subWhile2 = await prisma.assignmentSubmission.findUniqueOrThrow({
      where: mainWhere,
    });
    expect(subWhile2.status).toBe("SUBMITTED");
    expect(Number(subWhile2.score10)).toBe(5);
    expect(subWhile2.quizAttemptId).toBe(attempt1Id);
    expect(subWhile2.submittedAt).toEqual(firstSubmittedAt);

    await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${attempt2Id}/abandon`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);

    const subAfterAbandon2 =
      await prisma.assignmentSubmission.findUniqueOrThrow({ where: mainWhere });
    expect(subAfterAbandon2.status).toBe("SUBMITTED");
    expect(Number(subAfterAbandon2.score10)).toBe(5);
    expect(subAfterAbandon2.quizAttemptId).toBe(attempt1Id);
    expect(subAfterAbandon2.submittedAt).toEqual(firstSubmittedAt);

    const gbAfter1 = await request(app.getHttpServer())
      .get(`/api/teachers/classes/${retryClassId}/gradebook`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(gbAfter1.body.data.students[0].submittedCount).toBe(1);
    expect(gbAfter1.body.data.students[0].averageScore10).toBe(5);

    // 3. Giả lập dữ liệu cũ IN_PROGRESS + đặt dueAt = firstSubmittedAt (nộp sau hạn)
    await prisma.assignmentSubmission.update({
      where: mainWhere,
      data: { status: "IN_PROGRESS", quizAttemptId: attempt2Id },
    });
    await prisma.groupAssignment.update({
      where: { id: assignmentMainId },
      data: { dueAt: firstSubmittedAt },
    });

    // Mở lượt 3 -> tự phục hồi về SUBMITTED/5/attempt1Id/firstSubmittedAt
    const start3 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentMainId })
      .expect(200);
    const attempt3Id = start3.body.data.attemptId as string;
    const qs3 = start3.body.data.questions as Array<{ id: string }>;

    const subRecoveredOnStart3 =
      await prisma.assignmentSubmission.findUniqueOrThrow({ where: mainWhere });
    expect(subRecoveredOnStart3.status).toBe("SUBMITTED");
    expect(Number(subRecoveredOnStart3.score10)).toBe(5);
    expect(subRecoveredOnStart3.quizAttemptId).toBe(attempt1Id);
    expect(subRecoveredOnStart3.submittedAt).toEqual(firstSubmittedAt);

    // Nộp lượt 3 điểm thấp hơn (0/10) sau hạn -> giữ SUBMITTED, 5/10, attempt1Id, firstSubmittedAt
    const submit3 = await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${attempt3Id}/submit`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        answers: qs3.map((q) => ({ quizQuestionId: q.id, selectedOptionKey: "B" })),
      })
      .expect(200);
    expect(submit3.body.data.score10).toBe(0);

    const subAfter3 = await prisma.assignmentSubmission.findUniqueOrThrow({
      where: mainWhere,
    });
    expect(subAfter3.status).toBe("SUBMITTED");
    expect(Number(subAfter3.score10)).toBe(5);
    expect(subAfter3.quizAttemptId).toBe(attempt1Id);
    expect(subAfter3.submittedAt).toEqual(firstSubmittedAt);

    // 4. Lượt 4 điểm cao hơn (10/10) sau hạn -> cập nhật điểm/lượt tốt nhất, giữ SUBMITTED & firstSubmittedAt
    const start4 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentMainId })
      .expect(200);
    const attempt4Id = start4.body.data.attemptId as string;
    const qs4 = start4.body.data.questions as Array<{ id: string }>;

    const submit4 = await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${attempt4Id}/submit`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        answers: qs4.map((q) => ({ quizQuestionId: q.id, selectedOptionKey: "A" })),
      })
      .expect(200);
    expect(submit4.body.data.score10).toBe(10);

    const subAfter4 = await prisma.assignmentSubmission.findUniqueOrThrow({
      where: mainWhere,
    });
    expect(subAfter4.status).toBe("SUBMITTED");
    expect(Number(subAfter4.score10)).toBe(10);
    expect(subAfter4.quizAttemptId).toBe(attempt4Id);
    expect(subAfter4.submittedAt).toEqual(firstSubmittedAt);

    // Lượt 5 vượt maxAttempts=4 -> 409 CONFLICT
    await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentMainId })
      .expect(409);

    // 5. assignmentLegacy: phục hồi dữ liệu cũ IN_PROGRESS ngay khi abandon + giữ bảng điểm = 2 bài đã nộp
    const legacyStart1 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentLegacyId })
      .expect(200);
    const legacyAttempt1Id = legacyStart1.body.data.attemptId as string;
    const legacyQs1 = legacyStart1.body.data.questions as Array<{ id: string }>;

    await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${legacyAttempt1Id}/submit`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        answers: [
          { quizQuestionId: legacyQs1[0]!.id, selectedOptionKey: "A" },
          { quizQuestionId: legacyQs1[1]!.id, selectedOptionKey: "B" },
        ],
      })
      .expect(200);

    const legacySub1 = await prisma.assignmentSubmission.findUniqueOrThrow({
      where: legacyWhere,
    });
    const legacyFirstSubmittedAt = legacySub1.submittedAt;
    if (!legacyFirstSubmittedAt) {
      throw new Error("Thiếu mốc nộp hợp lệ đầu tiên của assignmentLegacy");
    }

    const legacyStart2 = await request(app.getHttpServer())
      .post(`/api/quizzes/${quizId}/attempts`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ assignmentId: assignmentLegacyId })
      .expect(200);
    const legacyAttempt2Id = legacyStart2.body.data.attemptId as string;

    // Giả lập dữ liệu cũ bị ghi đè IN_PROGRESS
    await prisma.assignmentSubmission.update({
      where: legacyWhere,
      data: { status: "IN_PROGRESS", quizAttemptId: legacyAttempt2Id },
    });

    await request(app.getHttpServer())
      .post(`/api/quiz-attempts/${legacyAttempt2Id}/abandon`)
      .set("Authorization", `Bearer ${studentToken}`)
      .expect(200);

    const legacySubAfterAbandon =
      await prisma.assignmentSubmission.findUniqueOrThrow({
        where: legacyWhere,
      });
    expect(legacySubAfterAbandon.status).toBe("SUBMITTED");
    expect(Number(legacySubAfterAbandon.score10)).toBe(5);
    expect(legacySubAfterAbandon.quizAttemptId).toBe(legacyAttempt1Id);
    expect(legacySubAfterAbandon.submittedAt).toEqual(legacyFirstSubmittedAt);

    const finalGradebook = await request(app.getHttpServer())
      .get(`/api/teachers/classes/${retryClassId}/gradebook`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(finalGradebook.body.data.students).toHaveLength(1);
    expect(finalGradebook.body.data.students[0].submittedCount).toBe(2);
    expect(finalGradebook.body.data.students[0].averageScore10).toBe(7.5);
  });
});
