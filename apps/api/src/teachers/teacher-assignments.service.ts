import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  GroupAssignmentItemDto,
  GroupMemberItemDto,
  StudentAssignmentItemDto,
  StudyGroupSummaryDto,
  TeacherAssignableTargetsDto,
  TeacherClassGradebookDto,
  TeacherClassGradebookStudentRowDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type CreateStudyGroupRequest,
  type CreateTeacherAssignmentRequest,
  type GroupsListQuery,
  type StudentAssignmentsQuery,
  type UpdateAssignmentStatusRequest,
  type UpdateSubmissionFeedbackRequest,
} from "@learnchemix/shared-validation";
import {
  AssignmentStatus,
  AssignmentSubmissionStatus,
  AssignmentType,
  ExperimentStatus,
  GameLevelStatus,
  GameSessionStatus,
  GroupMemberRole,
  GroupMembershipStatus,
  LessonProgressStatus,
  LessonStatus,
  Prisma,
  QuizStatus,
  StudyGroupStatus,
  type UserLessonProgress,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { GroupsService } from "../groups/groups.service";
import {
  TEACHER_CLASS_LIMIT_PORT,
  type TeacherClassLimitPort,
} from "./teacher-class-limit.port";

const CLASS_SUMMARY_INCLUDE = {
  grade: { select: { code: true, name: true } },
  focusTopic: { select: { title: true } },
  owner: { select: { displayName: true } },
  members: {
    select: {
      userId: true,
      memberRole: true,
      membershipStatus: true,
    },
  },
  assignments: {
    where: { status: AssignmentStatus.OPEN },
    select: { id: true },
  },
} as const;

@Injectable()
export class TeacherAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
    @Inject(TEACHER_CLASS_LIMIT_PORT)
    private readonly classLimitPort: TeacherClassLimitPort,
  ) {}

  async listMyClasses(
    teacher: AuthenticatedUser,
    query: GroupsListQuery,
  ): Promise<ApiSuccessResponse<StudyGroupSummaryDto[]>> {
    const where: Prisma.StudyGroupWhereInput = {
      ownerId: teacher.userId,
      status: { not: StudyGroupStatus.ARCHIVED },
      ...(query.gradeId ? { gradeId: query.gradeId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { codeBadge: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.studyGroup.count({ where }),
      this.prisma.studyGroup.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
        include: CLASS_SUMMARY_INCLUDE,
      }),
    ]);

    return {
      data: rows.map((row) =>
        this.groupsService.toSummaryDto(row, teacher.userId),
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createTeacherClass(
    teacher: AuthenticatedUser,
    body: CreateStudyGroupRequest,
  ): Promise<StudyGroupSummaryDto> {
    await this.groupsService.assertGradeAndOptionalTopic(
      body.gradeId,
      body.focusTopicId ?? null,
    );

    const maxClasses = await this.classLimitPort.getMaxClassesForTeacher(
      teacher.userId,
    );
    const inviteCode = await this.groupsService.generateUniqueInviteCode();

    const createdId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${teacher.userId}::uuid FOR UPDATE`;

      const currentActiveClasses = await tx.studyGroup.count({
        where: {
          ownerId: teacher.userId,
          status: StudyGroupStatus.ACTIVE,
        },
      });
      if (maxClasses !== -1 && currentActiveClasses >= maxClasses) {
        throw new HttpException(
          {
            code: API_ERROR_CODES.QUOTA_EXCEEDED,
            message: `Gói hiện tại hỗ trợ tối đa ${maxClasses} lớp học đang hoạt động. Nâng cấp Giáo viên Pro để mở rộng lên đến 20 lớp.`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const created = await tx.studyGroup.create({
        data: {
          name: body.name,
          codeBadge: body.codeBadge.toUpperCase(),
          gradeId: body.gradeId,
          focusTopicId: body.focusTopicId ?? null,
          inviteCode,
          isPrivate: true,
          maxMembers: body.maxMembers,
          isChatLocked: body.isChatLocked,
          requireMemberApproval: body.requireMemberApproval,
          autoRemindDue: body.autoRemindDue,
          ownerId: teacher.userId,
          status: StudyGroupStatus.ACTIVE,
          members: {
            create: {
              userId: teacher.userId,
              memberRole: GroupMemberRole.OWNER,
              membershipStatus: GroupMembershipStatus.ACTIVE,
            },
          },
        },
        select: { id: true },
      });

      return created.id;
    });

    const loaded = await this.prisma.studyGroup.findUniqueOrThrow({
      where: { id: createdId },
      include: CLASS_SUMMARY_INCLUDE,
    });
    return this.groupsService.toSummaryDto(loaded, teacher.userId);
  }

  async getAssignableTargets(
    teacher: AuthenticatedUser,
  ): Promise<TeacherAssignableTargetsDto> {
    const [quizzes, lessons, gameLevels, experiments] = await Promise.all([
      this.prisma.quiz.findMany({
        where: {
          status: QuizStatus.PUBLISHED,
          OR: [{ creatorId: teacher.userId }, { visibility: "PUBLIC" }],
        },
        orderBy: { updatedAt: "desc" },
        take: 50,
        include: { grade: { select: { name: true } } },
      }),
      this.prisma.lesson.findMany({
        where: { status: LessonStatus.PUBLISHED },
        orderBy: { updatedAt: "desc" },
        take: 50,
        include: { topic: { include: { grade: { select: { name: true } } } } },
      }),
      this.prisma.gameLevel.findMany({
        where: { status: GameLevelStatus.PUBLISHED },
        orderBy: { unlockOrder: "asc" },
        take: 50,
        include: { topic: { include: { grade: { select: { name: true } } } } },
      }),
      this.prisma.experiment.findMany({
        where: { status: ExperimentStatus.PUBLISHED },
        orderBy: { updatedAt: "desc" },
        take: 50,
        include: { grade: { select: { name: true } } },
      }),
    ]);

    return {
      quizzes: quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        gradeName: q.grade.name,
        questionCount: q.questionCount,
      })),
      lessons: lessons.map((l) => ({
        id: l.id,
        slug: l.slug,
        title: l.title,
        gradeName: l.topic.grade.name,
      })),
      gameLevels: gameLevels.map((g) => ({
        id: g.id,
        slug: g.slug,
        title: g.title,
        gradeName: g.topic.grade.name,
      })),
      experiments: experiments.map((e) => ({
        id: e.id,
        slug: e.slug,
        title: e.title,
        gradeName: e.grade.name,
      })),
    };
  }

  async createAssignment(
    teacher: AuthenticatedUser,
    body: CreateTeacherAssignmentRequest,
  ): Promise<GroupAssignmentItemDto> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: body.groupId },
      include: {
        members: {
          where: {
            membershipStatus: GroupMembershipStatus.ACTIVE,
            memberRole: GroupMemberRole.MEMBER,
          },
          select: { userId: true },
        },
      },
    });
    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy lớp học.",
      });
    }
    if (group.ownerId !== teacher.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn chỉ được giao bài cho các lớp do chính mình sở hữu.",
      });
    }

    // Xác minh target_id tồn tại, đúng loại (QUIZ/LESSON/GAME_LEVEL/EXPERIMENT) và đã xuất bản (QD-22)
    const targetInfo = await this.assertValidPublishedTarget(
      teacher.userId,
      body.assignmentType as AssignmentType,
      body.targetId,
    );

    const dueAtDate = body.dueAt ? new Date(body.dueAt) : null;
    const created = await this.prisma.groupAssignment.create({
      data: {
        groupId: group.id,
        teacherId: teacher.userId,
        assignmentType: body.assignmentType as AssignmentType,
        targetId: body.targetId,
        title: body.title,
        instructions: body.instructions ?? null,
        maxAttempts: body.maxAttempts,
        shuffleQuestions: body.shuffleQuestions,
        shuffleOptions: body.shuffleOptions,
        dueAt: dueAtDate,
        showAnswersAfterDue: body.showAnswersAfterDue,
        status: AssignmentStatus.OPEN,
      },
      include: {
        teacher: { select: { displayName: true } },
      },
    });

    return {
      id: created.id,
      groupId: created.groupId,
      groupName: group.name,
      teacherId: created.teacherId,
      teacherDisplayName: created.teacher.displayName,
      assignmentType: created.assignmentType,
      targetId: created.targetId,
      targetTitle: targetInfo.title,
      targetHref: targetInfo.href,
      title: created.title,
      instructions: created.instructions,
      maxAttempts: created.maxAttempts,
      shuffleQuestions: created.shuffleQuestions,
      shuffleOptions: created.shuffleOptions,
      dueAt: created.dueAt ? created.dueAt.toISOString() : null,
      showAnswersAfterDue: created.showAnswersAfterDue,
      status: created.status,
      submittedCount: 0,
      totalStudentsCount: group.members.length,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async getClassGradebook(
    teacher: AuthenticatedUser,
    groupId: string,
  ): Promise<TeacherClassGradebookDto> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      include: {
        ...CLASS_SUMMARY_INCLUDE,
        members: {
          orderBy: { joinedAt: "asc" },
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                grade: { select: { name: true } },
              },
            },
          },
        },
        assignments: {
          orderBy: { createdAt: "desc" },
          include: {
            teacher: { select: { displayName: true } },
            submissions: true,
          },
        },
      },
    });

    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy lớp học.",
      });
    }
    if (group.ownerId !== teacher.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền xem bảng điểm của lớp giáo viên khác.",
      });
    }

    const summary = this.groupsService.toSummaryDto(group, teacher.userId);
    const activeStudents = group.members.filter(
      (m) =>
        m.membershipStatus === GroupMembershipStatus.ACTIVE &&
        m.memberRole === GroupMemberRole.MEMBER,
    );
    const pendingMembers: GroupMemberItemDto[] = group.members
      .filter((m) => m.membershipStatus === GroupMembershipStatus.PENDING)
      .map((m) => ({
        id: m.id,
        userId: m.userId,
        displayName: m.user.displayName,
        avatarUrl: m.user.avatarUrl,
        gradeName: m.user.grade?.name ?? null,
        memberRole: m.memberRole,
        membershipStatus: m.membershipStatus,
        groupXp: m.groupXp,
        joinedAt: m.joinedAt.toISOString(),
      }));

    const targetMap = await this.groupsService.resolveAssignmentTargets(
      group.assignments.map((a) => ({
        assignmentType: a.assignmentType,
        targetId: a.targetId,
      })),
    );

    const assignmentsDto: GroupAssignmentItemDto[] = group.assignments.map(
      (a) => {
        const info = targetMap.get(`${a.assignmentType}:${a.targetId}`);
        const submittedCount = a.submissions.filter(
          (s) =>
            s.status === AssignmentSubmissionStatus.SUBMITTED ||
            s.status === AssignmentSubmissionStatus.LATE,
        ).length;
        return {
          id: a.id,
          groupId: a.groupId,
          groupName: group.name,
          teacherId: a.teacherId,
          teacherDisplayName: a.teacher.displayName,
          assignmentType: a.assignmentType,
          targetId: a.targetId,
          targetTitle: info?.title ?? a.title,
          targetHref: info?.href ?? "/quizzes",
          title: a.title,
          instructions: a.instructions,
          maxAttempts: a.maxAttempts,
          shuffleQuestions: a.shuffleQuestions,
          shuffleOptions: a.shuffleOptions,
          dueAt: a.dueAt ? a.dueAt.toISOString() : null,
          showAnswersAfterDue: a.showAnswersAfterDue,
          status: a.status,
          submittedCount,
          totalStudentsCount: activeStudents.length,
          createdAt: a.createdAt.toISOString(),
        };
      },
    );

    const studentsDto: TeacherClassGradebookStudentRowDto[] =
      activeStudents.map((member) => {
        let scoreSum = 0;
        let scoreCount = 0;
        let submittedCount = 0;
        let lateCount = 0;

        const subs = group.assignments.map((a) => {
          const found = a.submissions.find(
            (s) => s.studentId === member.userId,
          );
          const status = found?.status ?? AssignmentSubmissionStatus.NOT_STARTED;
          const score =
            found && found.score10 !== null ? Number(found.score10) : null;

          if (
            status === AssignmentSubmissionStatus.SUBMITTED ||
            status === AssignmentSubmissionStatus.LATE
          ) {
            submittedCount += 1;
          }
          if (status === AssignmentSubmissionStatus.LATE) {
            lateCount += 1;
          }
          if (score !== null) {
            scoreSum += score;
            scoreCount += 1;
          }

          return {
            submissionId: found?.id ?? null,
            assignmentId: a.id,
            status,
            score10: score,
            submittedAt: found?.submittedAt
              ? found.submittedAt.toISOString()
              : null,
            teacherFeedback: found?.teacherFeedback ?? null,
          };
        });

        return {
          studentId: member.userId,
          displayName: member.user.displayName,
          avatarUrl: member.user.avatarUrl,
          averageScore10:
            scoreCount > 0
              ? Math.round((scoreSum / scoreCount) * 100) / 100
              : null,
          submittedCount,
          lateCount,
          totalAssignments: group.assignments.length,
          submissions: subs,
        };
      });

    return {
      group: summary,
      pendingMembers,
      assignments: assignmentsDto,
      students: studentsDto,
    };
  }

  async updateAssignmentStatus(
    teacher: AuthenticatedUser,
    assignmentId: string,
    body: UpdateAssignmentStatusRequest,
  ): Promise<{ assignmentId: string; status: AssignmentStatus }> {
    const existing = await this.prisma.groupAssignment.findUnique({
      where: { id: assignmentId },
      include: { group: { select: { ownerId: true } } },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài giao.",
      });
    }
    if (existing.group.ownerId !== teacher.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền thay đổi bài giao của lớp khác.",
      });
    }

    await this.prisma.groupAssignment.update({
      where: { id: assignmentId },
      data: { status: body.status as AssignmentStatus },
    });

    return { assignmentId, status: body.status as AssignmentStatus };
  }

  async updateSubmissionFeedback(
    teacher: AuthenticatedUser,
    submissionId: string,
    body: UpdateSubmissionFeedbackRequest,
  ): Promise<{ submissionId: string; teacherFeedback: string | null }> {
    const existing = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: {
        assignment: { include: { group: { select: { ownerId: true } } } },
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài nộp của học sinh.",
      });
    }
    if (existing.assignment.group.ownerId !== teacher.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền nhận xét bài nộp của lớp khác.",
      });
    }

    await this.prisma.assignmentSubmission.update({
      where: { id: submissionId },
      data: { teacherFeedback: body.teacherFeedback },
    });

    return {
      submissionId,
      teacherFeedback: body.teacherFeedback,
    };
  }

  /**
   * Danh sách bài tập được Giáo viên giao cho chính học sinh (hiển thị ở W01 Dashboard & W07).
   */
  async listStudentAssignments(
    userId: string,
    query: StudentAssignmentsQuery,
  ): Promise<ApiSuccessResponse<StudentAssignmentItemDto[]>> {
    const memberships = await this.prisma.groupMember.findMany({
      where: {
        userId,
        membershipStatus: GroupMembershipStatus.ACTIVE,
        memberRole: GroupMemberRole.MEMBER,
        group: { status: StudyGroupStatus.ACTIVE },
      },
      select: { groupId: true },
    });

    const groupIds = memberships.map((m) => m.groupId);
    if (groupIds.length === 0) {
      return {
        data: [],
        meta: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
      };
    }

    const where: Prisma.GroupAssignmentWhereInput = {
      groupId: { in: groupIds },
      ...(query.onlyOpen ? { status: AssignmentStatus.OPEN } : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.groupAssignment.count({ where }),
      this.prisma.groupAssignment.findMany({
        where,
        orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
        skip,
        take: query.limit,
        include: {
          group: { select: { name: true } },
          submissions: {
            where: { studentId: userId },
            take: 1,
          },
          quizAttempts: {
            where: { userId },
            select: { id: true },
          },
        },
      }),
    ]);

    const targetMap = await this.groupsService.resolveAssignmentTargets(
      rows.map((r) => ({
        assignmentType: r.assignmentType,
        targetId: r.targetId,
      })),
    );

    const data: StudentAssignmentItemDto[] = rows.map((r) => {
      const info = targetMap.get(`${r.assignmentType}:${r.targetId}`);
      const sub = r.submissions[0];
      const baseHref = info?.href ?? "/quizzes";
      const targetHref =
        r.assignmentType === AssignmentType.QUIZ
          ? `${baseHref}?assignmentId=${r.id}`
          : baseHref;

      return {
        assignmentId: r.id,
        groupId: r.groupId,
        groupName: r.group.name,
        assignmentType: r.assignmentType,
        targetId: r.targetId,
        targetTitle: info?.title ?? r.title,
        targetHref,
        title: r.title,
        instructions: r.instructions,
        maxAttempts: r.maxAttempts,
        attemptsUsed: r.quizAttempts.length,
        dueAt: r.dueAt ? r.dueAt.toISOString() : null,
        showAnswersAfterDue: r.showAnswersAfterDue,
        assignmentStatus: r.status,
        submissionStatus:
          sub?.status ?? AssignmentSubmissionStatus.NOT_STARTED,
        score10: sub && sub.score10 !== null ? Number(sub.score10) : null,
        submittedAt: sub?.submittedAt ? sub.submittedAt.toISOString() : null,
        teacherFeedback: sub?.teacherFeedback ?? null,
      };
    });

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  private completionStatus(submittedAt: Date, dueAt: Date | null) {
    return dueAt && submittedAt > dueAt
      ? AssignmentSubmissionStatus.LATE
      : AssignmentSubmissionStatus.SUBMITTED;
  }

  async recordLessonCompletionTx(
    tx: Prisma.TransactionClient,
    progress: UserLessonProgress,
  ): Promise<void> {
    const assignments = await tx.groupAssignment.findMany({
      where: {
        assignmentType: AssignmentType.LESSON,
        targetId: progress.lessonId,
        status: AssignmentStatus.OPEN,
        group: {
          status: StudyGroupStatus.ACTIVE,
          members: {
            some: {
              userId: progress.userId,
              membershipStatus: GroupMembershipStatus.ACTIVE,
              memberRole: GroupMemberRole.MEMBER,
            },
          },
        },
      },
      select: { id: true, dueAt: true, createdAt: true },
      orderBy: { id: "asc" },
    });

    for (const assignment of assignments) {
      await this.saveLessonSubmission(tx, assignment, progress);
    }
  }

  private async saveLessonSubmission(
    tx: Prisma.TransactionClient,
    assignment: { id: string; dueAt: Date | null; createdAt: Date },
    progress: UserLessonProgress,
  ) {
    const assignmentId = assignment.id;
    const studentId = progress.userId;
    const completed = progress.status === LessonProgressStatus.COMPLETED;
    // Bài học đã hoàn thành trước khi giao được ghi nhận sớm nhất từ ngày giao.
    const completedAt = progress.completedAt ?? new Date();
    const submittedAt = completed
      ? (completedAt < assignment.createdAt ? assignment.createdAt : completedAt)
      : null;
    const status = submittedAt
      ? this.completionStatus(submittedAt, assignment.dueAt)
      : AssignmentSubmissionStatus.IN_PROGRESS;
    const score10 = progress.progressPercent / 10;
    const data = { lessonProgressId: progress.id, status, score10, submittedAt };
    await tx.assignmentSubmission.upsert({
      where: { assignmentId_studentId: { assignmentId, studentId } },
      update: data,
      create: { assignmentId, studentId, ...data },
    });
    return { assignmentId, status, score10 };
  }

  /**
   * Đồng bộ bài nộp cho các bài giao dạng LESSON, GAME_LEVEL, EXPERIMENT (QD-22).
   * Server đọc tiến độ thật từ bảng tương ứng, tự đánh dấu SUBMITTED hoặc LATE.
   */
  async syncStudentSubmission(
    user: AuthenticatedUser,
    assignmentId: string,
  ): Promise<{
    assignmentId: string;
    status: AssignmentSubmissionStatus;
    score10: number | null;
  }> {
    const assignment = await this.prisma.groupAssignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài tập được giao.",
      });
    }

    const member = await this.prisma.groupMember.findFirst({
      where: {
        groupId: assignment.groupId,
        userId: user.userId,
        membershipStatus: GroupMembershipStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!member) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không phải thành viên của lớp học nhận bài tập này.",
      });
    }

    if (assignment.assignmentType === AssignmentType.LESSON) {
      const progress = await this.prisma.userLessonProgress.findUnique({
        where: {
          userId_lessonId: {
            userId: user.userId,
            lessonId: assignment.targetId,
          },
        },
      });
      if (!progress) {
        return {
          assignmentId,
          status: AssignmentSubmissionStatus.NOT_STARTED,
          score10: null,
        };
      }
      return this.saveLessonSubmission(this.prisma, assignment, progress);
    }

    const previous = await this.prisma.assignmentSubmission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId: user.userId } },
      select: { submittedAt: true },
    });

    if (assignment.assignmentType === AssignmentType.EXPERIMENT) {
      const view = await this.prisma.userExperimentView.findUnique({
        where: {
          userId_experimentId: {
            userId: user.userId,
            experimentId: assignment.targetId,
          },
        },
      });
      if (!view) {
        return {
          assignmentId,
          status: AssignmentSubmissionStatus.NOT_STARTED,
          score10: null,
        };
      }
      const submittedAt = previous?.submittedAt ?? new Date();
      const status = view.isCompleted
        ? this.completionStatus(submittedAt, assignment.dueAt)
        : AssignmentSubmissionStatus.IN_PROGRESS;
      const score10 = view.isCompleted ? 10 : 5;

      await this.prisma.assignmentSubmission.upsert({
        where: {
          assignmentId_studentId: { assignmentId, studentId: user.userId },
        },
        update: {
          experimentViewId: view.id,
          status,
          score10: new Prisma.Decimal(score10.toFixed(2)),
          ...(view.isCompleted ? { submittedAt } : {}),
        },
        create: {
          assignmentId,
          studentId: user.userId,
          experimentViewId: view.id,
          status,
          score10: new Prisma.Decimal(score10.toFixed(2)),
          submittedAt: view.isCompleted ? submittedAt : null,
        },
      });
      return { assignmentId, status, score10 };
    }

    if (assignment.assignmentType === AssignmentType.GAME_LEVEL) {
      const bestSession = await this.prisma.gameSession.findFirst({
        where: {
          userId: user.userId,
          gameLevelId: assignment.targetId,
          status: GameSessionStatus.COMPLETED,
        },
        orderBy: [{ starsEarned: "desc" }, { completedAt: "desc" }],
      });
      if (!bestSession) {
        return {
          assignmentId,
          status: AssignmentSubmissionStatus.NOT_STARTED,
          score10: null,
        };
      }
      const submittedAt = previous?.submittedAt ?? bestSession.completedAt ?? new Date();
      const doneStatus = this.completionStatus(submittedAt, assignment.dueAt);
      const score10 =
        bestSession.starsEarned >= 3
          ? 10
          : bestSession.starsEarned === 2
            ? 8.5
            : 7;

      await this.prisma.assignmentSubmission.upsert({
        where: {
          assignmentId_studentId: { assignmentId, studentId: user.userId },
        },
        update: {
          gameSessionId: bestSession.id,
          status: doneStatus,
          score10: new Prisma.Decimal(score10.toFixed(2)),
          submittedAt,
        },
        create: {
          assignmentId,
          studentId: user.userId,
          gameSessionId: bestSession.id,
          status: doneStatus,
          score10: new Prisma.Decimal(score10.toFixed(2)),
          submittedAt,
        },
      });
      return { assignmentId, status: doneStatus, score10 };
    }

    throw new BadRequestException({
      code: API_ERROR_CODES.VALIDATION_FAILED,
      message:
        "Bài giao dạng Quiz được đồng bộ tự động khi nộp bài trên phòng làm bài Quiz.",
    });
  }

  private async assertValidPublishedTarget(
    teacherUserId: string,
    type: AssignmentType,
    targetId: string,
  ): Promise<{ title: string; href: string }> {
    if (type === AssignmentType.QUIZ) {
      const quiz = await this.prisma.quiz.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          title: true,
          status: true,
          visibility: true,
          creatorId: true,
          questionCount: true,
        },
      });
      if (
        !quiz ||
        quiz.status !== QuizStatus.PUBLISHED ||
        quiz.questionCount < 1 ||
        (quiz.visibility !== "PUBLIC" && quiz.creatorId !== teacherUserId)
      ) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message:
            "Bộ Quiz giao bài không tồn tại, chưa xuất bản hoặc không thuộc quyền sử dụng của bạn.",
        });
      }
      return { title: quiz.title, href: `/quizzes/${quiz.id}/play` };
    }

    if (type === AssignmentType.LESSON) {
      const lesson = await this.prisma.lesson.findUnique({
        where: { id: targetId },
        select: { id: true, slug: true, title: true, status: true },
      });
      if (!lesson || lesson.status !== LessonStatus.PUBLISHED) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Bài học giao bài không tồn tại hoặc chưa xuất bản.",
        });
      }
      return { title: lesson.title, href: `/lessons/${lesson.slug}/read` };
    }

    if (type === AssignmentType.GAME_LEVEL) {
      const level = await this.prisma.gameLevel.findUnique({
        where: { id: targetId },
        select: { id: true, title: true, status: true },
      });
      if (!level || level.status !== GameLevelStatus.PUBLISHED) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Màn trò chơi giao bài không tồn tại hoặc chưa xuất bản.",
        });
      }
      return { title: level.title, href: `/games/${level.id}/play` };
    }

    const exp = await this.prisma.experiment.findUnique({
      where: { id: targetId },
      select: { id: true, slug: true, title: true, status: true },
    });
    if (!exp || exp.status !== ExperimentStatus.PUBLISHED) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Thí nghiệm 2D giao bài không tồn tại hoặc chưa xuất bản.",
      });
    }
    return { title: exp.title, href: `/experiments/${exp.slug}` };
  }
}
