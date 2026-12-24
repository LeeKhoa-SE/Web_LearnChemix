import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import type {
  CurrentUserDto,
  DeleteAccountResponseDto,
  OwnedUserProfileDto,
  StudentDashboardDto,
  UserDataExportDto,
  UserPreferencesDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  CURRENT_PARENTAL_POLICY_VERSION,
  CURRENT_TERMS_VERSION,
  type DeleteAccountRequest,
  type UpdateUserPreferencesRequest,
  type UpdateUserProfileRequest,
} from "@learnchemix/shared-validation";
import {
  GameLevelStatus,
  GameSessionStatus,
  LessonProgressStatus,
  LessonStatus,
  ParentalConsentStatus,
  QuizAttemptStatus,
  RoleCode,
  UserStatus,
} from "@prisma/client";
import {
  SUPABASE_AUTH_PROVIDER,
  type SupabaseAuthProvider,
} from "../auth/supabase-auth.service";
import { CurriculumService } from "../curriculum/curriculum.service";
import { PrismaService } from "../database/database.module";
import { ActiveGameService } from "../games/active-game.service";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import { ActiveQuizService } from "../quizzes/active-quiz.service";
import { TeacherAssignmentsService } from "../teachers/teacher-assignments.service";
import { XpService } from "../xp/xp.service";
import {
  toCurrentUserDto,
  toOwnedUserProfileDto,
  toPreferencesDto,
} from "./users.mapper";

export const FULL_USER_INCLUDE = {
  grade: true,
  userRoles: { include: { role: true } },
  preferences: true,
  parentalConsent: true,
  teacherProfile: true,
} as const;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly curriculumService: CurriculumService,
    private readonly xpService: XpService,
    private readonly leaderboardService: LeaderboardService,
    private readonly activeGameService: ActiveGameService,
    private readonly activeQuizService: ActiveQuizService,
    private readonly teacherAssignmentsService: TeacherAssignmentsService,
    @Optional()
    @Inject(SUPABASE_AUTH_PROVIDER)
    private readonly supabaseAuthProvider?: SupabaseAuthProvider,
  ) {}

  async getCurrentUserProfile(
    userId: string,
    mfaVerified: boolean,
  ): Promise<CurrentUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: FULL_USER_INCLUDE,
    });
    if (!user) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy hồ sơ người dùng.",
      });
    }
    return toCurrentUserDto(user, mfaVerified);
  }

  async getOwnedProfile(userId: string): Promise<OwnedUserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: FULL_USER_INCLUDE,
    });
    if (!user) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy hồ sơ người dùng.",
      });
    }
    return toOwnedUserProfileDto(user);
  }

  async updateMyProfile(
    userId: string,
    mfaVerified: boolean,
    input: UpdateUserProfileRequest,
  ): Promise<CurrentUserDto> {
    if (input.gradeId) {
      await this.curriculumService.ensureGradeExists(input.gradeId);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.displayName !== undefined
          ? { displayName: input.displayName }
          : {}),
        ...(input.dateOfBirth !== undefined
          ? { dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00.000Z`) }
          : {}),
        ...(input.gradeId !== undefined ? { gradeId: input.gradeId } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
        ...(input.termsAccepted
          ? {
              termsVersion: input.termsVersion ?? CURRENT_TERMS_VERSION,
              termsAcceptedAt: new Date(),
            }
          : {}),
      },
      include: FULL_USER_INCLUDE,
    });

    // Khi hồ sơ đã đủ điều khoản sử dụng -> đồng bộ lại hạng theo cài đặt showOnGlobalLeaderboard hiện có
    if (updated.termsAcceptedAt !== null) {
      await this.leaderboardService.syncUserScoresSafe(userId);
    }

    return toCurrentUserDto(updated, mfaVerified);
  }

  async getMyPreferences(userId: string): Promise<UserPreferencesDto> {
    const pref = await this.prisma.userPreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    const dto = toPreferencesDto(pref);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy cài đặt người dùng.",
      });
    }
    return dto;
  }

  async updateMyPreferences(
    userId: string,
    input: UpdateUserPreferencesRequest,
  ): Promise<UserPreferencesDto> {
    const pref = await this.prisma.userPreference.upsert({
      where: { userId },
      update: {
        ...(input.weeklyGoalMinutes !== undefined
          ? { weeklyGoalMinutes: input.weeklyGoalMinutes }
          : {}),
        ...(input.notifyStudyReminder !== undefined
          ? { notifyStudyReminder: input.notifyStudyReminder }
          : {}),
        ...(input.notifyGroupActivity !== undefined
          ? { notifyGroupActivity: input.notifyGroupActivity }
          : {}),
        ...(input.showOnGlobalLeaderboard !== undefined
          ? { showOnGlobalLeaderboard: input.showOnGlobalLeaderboard }
          : {}),
      },
      create: {
        userId,
        weeklyGoalMinutes: input.weeklyGoalMinutes ?? 90,
        notifyStudyReminder: input.notifyStudyReminder ?? true,
        notifyGroupActivity: input.notifyGroupActivity ?? true,
        showOnGlobalLeaderboard: input.showOnGlobalLeaderboard ?? true,
      },
    });
    const dto = toPreferencesDto(pref);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không thể cập nhật cài đặt người dùng.",
      });
    }

    // Nếu người dùng bật/tắt showOnGlobalLeaderboard -> cập nhật hoặc loại ngay khỏi Redis BXH
    if (input.showOnGlobalLeaderboard !== undefined) {
      await this.leaderboardService.syncUserScoresSafe(userId);
    }

    return dto;
  }

  async getMyDashboard(userId: string): Promise<StudentDashboardDto> {
    const [
      streak,
      prefs,
      ranks,
      completedLessonsCount,
      totalPublishedLessonsCount,
      completedExperimentsCount,
      completedGameLevelsCount,
      totalPublishedGameLevelsCount,
      activeGameSession,
      activeQuizAttempt,
      dueAssignmentsRes,
      recentTxRes,
      completedLessonRows,
      unlockedGameRows,
    ] = await Promise.all([
      this.xpService.getMyStreak(userId),
      this.getMyPreferences(userId),
      this.leaderboardService.getUserRankSummary(userId),
      this.prisma.userLessonProgress.count({
        where: { userId, status: LessonProgressStatus.COMPLETED },
      }),
      this.prisma.lesson.count({ where: { status: LessonStatus.PUBLISHED } }),
      this.prisma.userExperimentView.count({
        where: { userId, isCompleted: true },
      }),
      this.prisma.userGameUnlock.count({
        where: { userId, bestStars: { gte: 1 } },
      }),
      this.prisma.gameLevel.count({
        where: { status: GameLevelStatus.PUBLISHED },
      }),
      this.activeGameService.findActiveSessionForUser(userId),
      this.activeQuizService.findActiveAttemptForUser(userId),
      this.teacherAssignmentsService.listStudentAssignments(userId, {
        page: 1,
        limit: 5,
        onlyOpen: true,
      }),
      this.xpService.listMyTransactions(userId, { page: 1, limit: 8 }),
      this.prisma.userLessonProgress.findMany({
        where: { userId, status: LessonProgressStatus.COMPLETED },
        select: { lessonId: true },
      }),
      this.prisma.userGameUnlock.findMany({
        where: { userId, bestStars: { gte: 1 } },
        select: { gameLevelId: true },
      }),
    ]);

    const completedLessonIds = completedLessonRows.map((r) => r.lessonId);
    const completedGameIds = unlockedGameRows.map((r) => r.gameLevelId);

    const [nextLesson, nextGame] = await Promise.all([
      this.prisma.lesson.findFirst({
        where: {
          status: LessonStatus.PUBLISHED,
          ...(completedLessonIds.length > 0
            ? { id: { notIn: completedLessonIds } }
            : {}),
        },
        orderBy: [{ publishedAt: "asc" }, { createdAt: "asc" }],
        include: { topic: { include: { grade: true } } },
      }),
      this.prisma.gameLevel.findFirst({
        where: {
          status: GameLevelStatus.PUBLISHED,
          ...(completedGameIds.length > 0
            ? { id: { notIn: completedGameIds } }
            : {}),
        },
        orderBy: { unlockOrder: "asc" },
        include: { topic: { include: { grade: true } } },
      }),
    ]);

    return {
      streak,
      weeklyGoalMinutes: prefs.weeklyGoalMinutes,
      showOnGlobalLeaderboard: prefs.showOnGlobalLeaderboard,
      globalRankAll: ranks.globalRankAll,
      globalRankWeekly: ranks.globalRankWeekly,
      weeklyXp: ranks.weeklyXp,
      completedLessonsCount,
      totalPublishedLessonsCount,
      completedExperimentsCount,
      completedGameLevelsCount,
      totalPublishedGameLevelsCount,
      activeGameSession,
      activeQuizAttempt,
      dueAssignments: dueAssignmentsRes.data,
      recentXpTransactions: recentTxRes.data,
      recommendedLesson: nextLesson
        ? {
            slug: nextLesson.slug,
            title: nextLesson.title,
            gradeName: nextLesson.topic.grade.name,
            xpReward: nextLesson.xpReward,
          }
        : null,
      recommendedGame: nextGame
        ? {
            id: nextGame.id,
            title: nextGame.title,
            gradeName: nextGame.topic.grade.name,
            baseXp: nextGame.baseXp,
          }
        : null,
    };
  }

  /**
   * Xuất toàn bộ dữ liệu cá nhân của chính người dùng (W15 — 01-bao-mat-va-tre-em.md).
   * Tuyệt đối KHÔNG trả authUserId, tokenHash hay dữ liệu người khác.
   */
  async exportMyData(userId: string): Promise<UserDataExportDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        ...FULL_USER_INCLUDE,
        streak: true,
      },
    });
    if (!user) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy hồ sơ người dùng.",
      });
    }

    const [
      lessonProgress,
      experimentViews,
      gameSessions,
      quizAttempts,
      xpTransactions,
      aiConversations,
    ] = await Promise.all([
      this.prisma.userLessonProgress.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        include: { lesson: { select: { slug: true, title: true } } },
      }),
      this.prisma.userExperimentView.findMany({
        where: { userId },
        orderBy: { lastViewedAt: "desc" },
        include: { experiment: { select: { slug: true, title: true } } },
      }),
      this.prisma.gameSession.findMany({
        where: { userId },
        orderBy: { startedAt: "desc" },
        include: { gameLevel: { select: { title: true } } },
      }),
      this.prisma.quizAttempt.findMany({
        where: { userId },
        orderBy: { startedAt: "desc" },
        include: { quiz: { select: { title: true, quizSource: true } } },
      }),
      this.prisma.xpTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.aiConversation.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
            select: {
              senderRole: true,
              content: true,
              wasBlocked: true,
              blockReason: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      policyVersion: CURRENT_PARENTAL_POLICY_VERSION,
      profile: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        dateOfBirth: user.dateOfBirth
          ? user.dateOfBirth.toISOString().slice(0, 10)
          : null,
        status: user.status,
        grade: user.grade
          ? { code: user.grade.code, name: user.grade.name }
          : null,
        roles: user.userRoles.map((ur) => ur.role.code),
        termsVersion: user.termsVersion,
        termsAcceptedAt: user.termsAcceptedAt
          ? user.termsAcceptedAt.toISOString()
          : null,
        createdAt: user.createdAt.toISOString(),
      },
      preferences: user.preferences
        ? {
            weeklyGoalMinutes: user.preferences.weeklyGoalMinutes,
            showOnGlobalLeaderboard: user.preferences.showOnGlobalLeaderboard,
            notifyStudyReminder: user.preferences.notifyStudyReminder,
            notifyGroupActivity: user.preferences.notifyGroupActivity,
          }
        : null,
      parentalConsents: user.parentalConsent
        ? [
            {
              id: user.parentalConsent.id,
              guardianEmail: user.parentalConsent.guardianEmail,
              consentStatus: user.parentalConsent.consentStatus,
              policyVersion: user.parentalConsent.policyVersion,
              verifiedAt: user.parentalConsent.verifiedAt
                ? user.parentalConsent.verifiedAt.toISOString()
                : null,
              revokedAt: user.parentalConsent.revokedAt
                ? user.parentalConsent.revokedAt.toISOString()
                : null,
              createdAt: user.parentalConsent.createdAt.toISOString(),
            },
          ]
        : [],
      teacherProfile: user.teacherProfile
        ? {
            schoolName: user.teacherProfile.schoolName,
            province: user.teacherProfile.province,
            verificationStatus: user.teacherProfile.verificationStatus,
            verifiedAt: user.teacherProfile.verifiedAt
              ? user.teacherProfile.verifiedAt.toISOString()
              : null,
          }
        : null,
      streak: user.streak
        ? {
            currentStreakDays: user.streak.currentStreakDays,
            longestStreakDays: user.streak.longestStreakDays,
            totalXp: user.streak.totalXp,
            lastStudyDate: user.streak.lastStudyDate
              ? user.streak.lastStudyDate.toISOString().slice(0, 10)
              : null,
          }
        : null,
      lessonProgress: lessonProgress.map((item) => ({
        lessonId: item.lessonId,
        lessonSlug: item.lesson.slug,
        lessonTitle: item.lesson.title,
        progressPercent: item.progressPercent,
        status: item.status,
        completedAt: item.completedAt ? item.completedAt.toISOString() : null,
        updatedAt: item.updatedAt.toISOString(),
      })),
      experimentViews: experimentViews.map((item) => ({
        experimentId: item.experimentId,
        experimentSlug: item.experiment.slug,
        experimentTitle: item.experiment.title,
        lastStepOrder: item.lastStepOrder,
        isCompleted: item.isCompleted,
        watchSeconds: item.watchSeconds,
        lastViewedAt: item.lastViewedAt.toISOString(),
      })),
      gameSessions: gameSessions.map((item) => ({
        sessionId: item.id,
        levelTitle: item.gameLevel.title,
        status: item.status,
        correctCount: item.correctCount,
        totalSteps: item.totalSteps,
        starsEarned: item.starsEarned,
        earnedXp: item.earnedXp,
        totalXpAwarded: item.totalXpAwarded,
        startedAt: item.startedAt.toISOString(),
        completedAt: item.completedAt ? item.completedAt.toISOString() : null,
      })),
      quizAttempts: quizAttempts.map((item) => ({
        attemptId: item.id,
        quizId: item.quizId,
        quizTitle: item.quiz.title,
        quizSource: item.quiz.quizSource,
        status: item.status,
        correctCount: item.correctCount,
        totalQuestions: item.totalQuestions,
        score10: Number(item.score10),
        xpAwarded: item.xpAwarded,
        startedAt: item.startedAt.toISOString(),
        submittedAt: item.submittedAt ? item.submittedAt.toISOString() : null,
      })),
      xpTransactions: xpTransactions.map((tx) => ({
        id: tx.id,
        sourceType: tx.sourceType,
        xpDelta: tx.xpDelta,
        note: tx.note,
        createdAt: tx.createdAt.toISOString(),
      })),
      aiConversations: aiConversations.map((conv) => ({
        id: conv.id,
        title: conv.title,
        createdAt: conv.createdAt.toISOString(),
        messages: conv.messages.map((m) => ({
          senderRole: m.senderRole,
          content: m.content,
          wasBlocked: m.wasBlocked,
          blockReason: m.blockReason,
          createdAt: m.createdAt.toISOString(),
        })),
      })),
    };
  }

  /**
   * Yêu cầu xóa tài khoản & ẩn danh hóa dữ liệu cá nhân (W15 — 01-bao-mat-va-tre-em.md).
   * - Không vi phạm trigger bất biến của xp_transactions / admin_audit_logs.
   * - Chặn xóa SUPER_ADMIN ACTIVE cuối cùng (409 CONFLICT).
   * - Xóa lịch sử hội thoại AI, thu hồi đồng ý phụ huynh, gỡ khỏi Redis BXH và xóa tài khoản trên Supabase Auth.
   */
  async requestAccountDeletion(
    userId: string,
    _input: DeleteAccountRequest,
  ): Promise<DeleteAccountResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        userRoles: { include: { role: true } },
      },
    });
    if (!user || user.status === UserStatus.DELETED) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy tài khoản cần xóa.",
      });
    }

    const isSuperAdmin = user.userRoles.some(
      (ur) => ur.role.code === RoleCode.SUPER_ADMIN,
    );
    if (isSuperAdmin) {
      const activeSuperAdminCount = await this.prisma.userRole.count({
        where: {
          role: { code: RoleCode.SUPER_ADMIN },
          user: { status: UserStatus.ACTIVE },
        },
      });
      if (activeSuperAdminCount <= 1) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message:
            "Không thể tự xóa tài khoản Quản trị tối cao (SUPER_ADMIN) đang hoạt động cuối cùng của hệ thống.",
        });
      }
    }

    const anonymizedAt = new Date();
    const anonymizedEmail = `deleted+${userId}@anonymized.learnchemix.local`;

    await this.prisma.$transaction(async (tx) => {
      const convs = await tx.aiConversation.findMany({
        where: { userId },
        select: { id: true },
      });
      if (convs.length > 0) {
        await tx.aiMessage.deleteMany({
          where: { conversationId: { in: convs.map((c) => c.id) } },
        });
        await tx.aiConversation.deleteMany({ where: { userId } });
      }
      await tx.aiUsageQuota.deleteMany({ where: { userId } });

      await tx.parentalConsent.updateMany({
        where: { userId },
        data: {
          consentStatus: ParentalConsentStatus.REVOKED,
          revokedAt: anonymizedAt,
          tokenHash: null,
          tokenExpiresAt: null,
        },
      });

      await tx.gameSession.updateMany({
        where: { userId, status: GameSessionStatus.IN_PROGRESS },
        data: { status: GameSessionStatus.ABANDONED },
      });

      await tx.quizAttempt.updateMany({
        where: { userId, status: QuizAttemptStatus.IN_PROGRESS },
        data: { status: QuizAttemptStatus.TIMED_OUT },
      });

      await tx.userPreference.upsert({
        where: { userId },
        update: {
          showOnGlobalLeaderboard: false,
          notifyStudyReminder: false,
          notifyGroupActivity: false,
        },
        create: {
          userId,
          showOnGlobalLeaderboard: false,
          notifyStudyReminder: false,
          notifyGroupActivity: false,
        },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          status: UserStatus.DELETED,
          email: anonymizedEmail,
          displayName: "Tài khoản đã xóa",
          dateOfBirth: null,
          avatarUrl: null,
        },
      });
    });

    await this.leaderboardService.syncUserScoresSafe(userId);

    if (this.supabaseAuthProvider && user.authUserId) {
      try {
        await this.supabaseAuthProvider.deleteAuthUser(user.authUserId);
      } catch {
        this.logger.warn(
          `Không thể xóa bản ghi Supabase Auth cho userId=${userId} sau khi đã ẩn danh hóa DB.`,
        );
      }
    }

    this.logger.log(`Đã ẩn danh hóa và đóng tài khoản userId=${userId}.`);

    return {
      deleted: true,
      userId,
      anonymizedAt: anonymizedAt.toISOString(),
    };
  }
}
