import { randomInt } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ActiveQuizAttemptSummaryDto,
  ApiSuccessResponse,
  BankAvailabilityDto,
  QuestionDifficulty as ContractQuestionDifficulty,
  QuizAttemptDetailDto,
  QuizAttemptSummaryDto,
  QuizDetailDto,
  QuizListItemDto,
  QuizQuotasDto,
  QuizSubmitResultDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  DEFAULT_MAX_QUIZ_ATTEMPT_MINUTES,
  MAX_QUIZ_XP_ATTEMPTS_PER_DAY,
  calculateQuizRawXp,
  calculateQuizScore10,
  getVietnamDateKey,
  getVietnamIsoWeekInfo,
  type BankAvailabilityQuery,
  type CreateCustomQuizRequest,
  type GenerateRandomQuizRequest,
  type MyQuizAttemptsQuery,
  type QuizzesListQuery,
  type SubmitQuizAttemptRequest,
  type UpdateCustomQuizRequest,
} from "@learnchemix/shared-validation";
import {
  AccessTier,
  AssignmentStatus,
  AssignmentSubmissionStatus,
  AssignmentType,
  GroupMembershipStatus,
  Prisma,
  QuestionDifficulty,
  QuizAttemptStatus,
  QuizDifficultyFilter,
  QuizSource,
  QuizStatus,
  QuizVisibility,
  QuotaFeatureCode,
  XpSourceType,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { GroupsService } from "../groups/groups.service";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import { QuotasService } from "../monetization/quotas.service";
import { XpService } from "../xp/xp.service";
import { ActiveQuizService } from "./active-quiz.service";
import {
  QUIZ_ENTITLEMENT_PORT,
  type QuizEntitlementPort,
} from "./quiz-entitlement.port";
import {
  toEditableQuestionsDto,
  toQuizAttemptDetailDto,
  toQuizAttemptSummaryDto,
  toQuizListItemDto,
} from "./quizzes.mapper";

interface LockedAttemptRow {
  id: string;
  user_id: string;
  quiz_id: string;
  assignment_id: string | null;
  status: QuizAttemptStatus;
  started_at: Date;
  expires_at: Date;
}

const QUIZ_META_INCLUDE = {
  grade: { select: { code: true, name: true } },
  creator: { select: { displayName: true } },
  _count: { select: { attempts: true } },
} as const;

const ATTEMPT_FULL_INCLUDE = {
  assignment: {
    select: {
      id: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      dueAt: true,
      showAnswersAfterDue: true,
    },
  },
  quiz: {
    include: {
      grade: { select: { name: true } },
      questions: {
        orderBy: { orderIndex: "asc" as const },
        include: {
          options: { orderBy: { sortOrder: "asc" as const } },
          bankQuestion: {
            include: {
              options: { orderBy: { sortOrder: "asc" as const } },
            },
          },
        },
      },
    },
  },
  answers: true,
} as const;

function getVietnamDayBoundsUtc(date: Date = new Date()): {
  dayStartUtc: Date;
  dayEndUtc: Date;
} {
  const dateKey = getVietnamDateKey(date);
  const dayStartUtc = new Date(`${dateKey}T00:00:00.000+07:00`);
  const dayEndUtc = new Date(dayStartUtc.getTime() + 86_400_000);
  return { dayStartUtc, dayEndUtc };
}

function cryptoShuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

@Injectable()
export class QuizzesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activeQuizService: ActiveQuizService,
    private readonly groupsService: GroupsService,
    private readonly xpService: XpService,
    private readonly leaderboardService: LeaderboardService,
    private readonly quotasService: QuotasService,
    @Inject(QUIZ_ENTITLEMENT_PORT)
    private readonly entitlementPort: QuizEntitlementPort,
  ) {}

  async getMyQuotas(user: AuthenticatedUser): Promise<QuizQuotasDto> {
    const limits = await this.entitlementPort.resolveLimitsForUser(user);
    const now = new Date();
    const { periodKey, weekStartUtc, weekEndUtc } = getVietnamIsoWeekInfo(now);
    const { dayStartUtc, dayEndUtc } = getVietnamDayBoundsUtc(now);

    const [randomUsedCount, randomQuotaRow, customUsed, quizXpToday] =
      await Promise.all([
        this.prisma.quiz.count({
          where: {
            creatorId: user.userId,
            quizSource: QuizSource.RANDOM_GENERATED,
            createdAt: { gte: weekStartUtc, lt: weekEndUtc },
          },
        }),
        this.quotasService.getQuotaCount({
          userId: user.userId,
          featureCode: QuotaFeatureCode.RANDOM_QUIZ_WEEKLY,
          periodKey,
        }),
        this.prisma.quiz.count({
          where: {
            creatorId: user.userId,
            quizSource: QuizSource.CUSTOM_USER,
            status: { not: QuizStatus.ARCHIVED },
          },
        }),
        this.prisma.xpTransaction.count({
          where: {
            userId: user.userId,
            sourceType: XpSourceType.QUIZ_ATTEMPT,
            xpDelta: { gt: 0 },
            createdAt: { gte: dayStartUtc, lt: dayEndUtc },
          },
        }),
      ]);
    const randomUsed = Math.max(randomUsedCount, randomQuotaRow);

    return {
      planCode: limits.planCode,
      weekPeriodKey: periodKey,
      randomQuizzesUsedThisWeek: randomUsed,
      maxRandomQuizzesPerWeek: limits.maxRandomQuizzesPerWeek,
      maxQuestionsPerRandomQuiz: limits.maxQuestionsPerRandomQuiz,
      customQuizzesUsedTotal: customUsed,
      maxCustomQuizzesTotal: limits.maxCustomQuizzesTotal,
      maxQuestionsPerCustomQuiz: limits.maxQuestionsPerCustomQuiz,
      canUseHighDifficultyQuiz: limits.canUseHighDifficultyQuiz,
      quizXpAwardedToday: quizXpToday,
      maxQuizXpAttemptsPerDay: MAX_QUIZ_XP_ATTEMPTS_PER_DAY,
    };
  }

  async getBankAvailability(
    user: AuthenticatedUser,
    query: BankAvailabilityQuery,
  ): Promise<BankAvailabilityDto> {
    const limits = await this.entitlementPort.resolveLimitsForUser(user);

    const baseWhere: Prisma.QuestionBankWhereInput = {
      gradeId: query.gradeId,
      isApproved: true,
      isActive: true,
      ...(query.topicIds.length > 0 ? { topicId: { in: query.topicIds } } : {}),
      ...(query.difficultyFilter !== "MIXED"
        ? { difficulty: query.difficultyFilter as QuestionDifficulty }
        : {}),
    };

    const grouped = await this.prisma.questionBank.groupBy({
      by: ["difficulty", "accessTier"],
      where: baseWhere,
      _count: { _all: true },
    });

    const byDifficulty: Record<ContractQuestionDifficulty, number> = {
      RECOGNITION: 0,
      UNDERSTANDING: 0,
      APPLICATION: 0,
      HIGH_APPLICATION: 0,
    };

    let freeAvailableCount = 0;
    let premiumAvailableCount = 0;
    let availableCount = 0;

    for (const row of grouped) {
      const count = row._count._all;
      if (row.accessTier === AccessTier.FREE) {
        freeAvailableCount += count;
      } else {
        premiumAvailableCount += count;
      }

      const eligibleForUser =
        limits.canUseHighDifficultyQuiz ||
        (row.accessTier === AccessTier.FREE &&
          row.difficulty !== QuestionDifficulty.HIGH_APPLICATION);

      if (eligibleForUser) {
        byDifficulty[row.difficulty] += count;
        availableCount += count;
      }
    }

    return {
      availableCount,
      freeAvailableCount,
      premiumAvailableCount,
      byDifficulty,
    };
  }

  async listQuizzes(
    user: AuthenticatedUser,
    query: QuizzesListQuery,
  ): Promise<ApiSuccessResponse<QuizListItemDto[]>> {
    const where: Prisma.QuizWhereInput =
      query.scope === "public"
        ? {
            visibility: QuizVisibility.PUBLIC,
            status: QuizStatus.PUBLISHED,
          }
        : {
            creatorId: user.userId,
            status: { not: QuizStatus.ARCHIVED },
          };

    if (query.gradeId) {
      where.gradeId = query.gradeId;
    }
    if (query.quizSource) {
      where.quizSource = query.quizSource;
    }
    if (query.search) {
      where.title = { contains: query.search, mode: "insensitive" };
    }

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.quiz.count({ where }),
      this.prisma.quiz.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip,
        take: query.limit,
        include: QUIZ_META_INCLUDE,
      }),
    ]);

    const quizIds = rows.map((r) => r.id);
    const bestScores =
      quizIds.length > 0
        ? await this.prisma.quizAttempt.groupBy({
            by: ["quizId"],
            where: {
              userId: user.userId,
              quizId: { in: quizIds },
              status: QuizAttemptStatus.SUBMITTED,
            },
            _max: { score10: true },
          })
        : [];
    const bestByQuizId = new Map(
      bestScores.map((b) => [
        b.quizId,
        b._max.score10 !== null ? Number(b._max.score10) : null,
      ]),
    );

    return {
      data: rows.map((row) =>
        toQuizListItemDto(row, user.userId, bestByQuizId.get(row.id) ?? null),
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getQuizDetail(
    user: AuthenticatedUser,
    quizId: string,
  ): Promise<QuizDetailDto> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        ...QUIZ_META_INCLUDE,
        questions: {
          orderBy: { orderIndex: "asc" },
          include: {
            options: { orderBy: { sortOrder: "asc" } },
            bankQuestion: {
              include: {
                options: { orderBy: { sortOrder: "asc" } },
              },
            },
          },
        },
      },
    });

    if (!quiz) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bộ Quiz.",
      });
    }

    await this.assertCanViewQuiz(user, quiz);

    const [bestAgg, activeAttempt] = await Promise.all([
      this.prisma.quizAttempt.aggregate({
        where: {
          userId: user.userId,
          quizId: quiz.id,
          status: QuizAttemptStatus.SUBMITTED,
        },
        _max: { score10: true },
      }),
      this.activeQuizService.findActiveAttemptForUser(user.userId),
    ]);

    const listItem = toQuizListItemDto(
      quiz,
      user.userId,
      bestAgg._max.score10 !== null ? Number(bestAgg._max.score10) : null,
    );

    // Chỉ trả editableQuestions khi chính chủ đang chỉnh sửa bộ CUSTOM_USER chưa có lượt làm
    const canExposeEditable =
      quiz.creatorId === user.userId &&
      quiz.quizSource === QuizSource.CUSTOM_USER &&
      quiz._count.attempts === 0;

    return {
      ...listItem,
      activeAttempt:
        activeAttempt && activeAttempt.quizId === quiz.id
          ? activeAttempt
          : null,
      editableQuestions: canExposeEditable
        ? toEditableQuestionsDto(quiz.questions)
        : null,
    };
  }

  async generateRandomQuiz(
    user: AuthenticatedUser,
    body: GenerateRandomQuizRequest,
  ): Promise<QuizDetailDto> {
    const limits = await this.entitlementPort.resolveLimitsForUser(user);

    // 1. Kiểm tra quyền gói theo QD-21 (Premium mới có HIGH_APPLICATION và >20 câu)
    if (
      body.difficultyFilter === "HIGH_APPLICATION" &&
      !limits.canUseHighDifficultyQuiz
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.PREMIUM_REQUIRED,
        message:
          "Mức độ Vận dụng cao (HIGH_APPLICATION) chỉ dành cho gói Premium. Hãy nâng cấp gói hoặc chọn mức độ khác.",
      });
    }

    if (
      limits.maxQuestionsPerRandomQuiz !== -1 &&
      body.questionCount > limits.maxQuestionsPerRandomQuiz
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.PREMIUM_REQUIRED,
        message: `Gói hiện tại hỗ trợ tối đa ${limits.maxQuestionsPerRandomQuiz} câu mỗi bộ Quiz ngẫu nhiên. Hãy giảm số câu hoặc nâng cấp gói Premium.`,
      });
    }

    const grade = await this.prisma.grade.findUnique({
      where: { id: body.gradeId },
      select: { id: true, name: true },
    });
    if (!grade) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Khối lớp không tồn tại.",
      });
    }

    const uniqueTopicIds = [...new Set(body.topicIds)];
    if (uniqueTopicIds.length > 0) {
      const validTopics = await this.prisma.topic.count({
        where: { id: { in: uniqueTopicIds }, gradeId: body.gradeId },
      });
      if (validTopics !== uniqueTopicIds.length) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Một hoặc nhiều chuyên đề không thuộc khối lớp đã chọn.",
        });
      }
    }

    const now = new Date();
    const { periodKey } = getVietnamIsoWeekInfo(now);

    const createdQuizId = await this.prisma.$transaction(async (tx) => {
      // Tăng bộ đếm hạn mức nguyên tử trên bảng `feature_usage_quotas` (chịu tải 10 request song song)
      await this.quotasService.consumeQuotaTx(tx, {
        userId: user.userId,
        featureCode: QuotaFeatureCode.RANDOM_QUIZ_WEEKLY,
        periodKey,
        limit: limits.maxRandomQuizzesPerWeek,
        exceededMessage: `Bạn đã dùng hết ${limits.maxRandomQuizzesPerWeek}/${limits.maxRandomQuizzesPerWeek} lượt tạo Quiz ngẫu nhiên trong tuần ${periodKey}.`,
      });

      // Chỉ lấy câu đã duyệt (is_approved = true) & đang hoạt động (is_active = true)
      const whereBank: Prisma.QuestionBankWhereInput = {
        gradeId: body.gradeId,
        isApproved: true,
        isActive: true,
        ...(uniqueTopicIds.length > 0
          ? { topicId: { in: uniqueTopicIds } }
          : {}),
        ...(body.difficultyFilter !== "MIXED"
          ? { difficulty: body.difficultyFilter as QuestionDifficulty }
          : {}),
        ...(!limits.canUseHighDifficultyQuiz
          ? {
              accessTier: AccessTier.FREE,
              difficulty:
                body.difficultyFilter !== "MIXED"
                  ? (body.difficultyFilter as QuestionDifficulty)
                  : { not: QuestionDifficulty.HIGH_APPLICATION },
            }
          : {}),
      };

      const eligibleQuestions = await tx.questionBank.findMany({
        where: whereBank,
        select: { id: true, difficulty: true },
      });

      if (eligibleQuestions.length < body.questionCount) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: `Ngân hàng hiện có ${eligibleQuestions.length} câu phù hợp, không đủ ${body.questionCount} câu bạn yêu cầu (hệ thống không lặp câu).`,
          details: [
            {
              field: "questionCount",
              issue: `AVAILABLE_${eligibleQuestions.length}_REQUESTED_${body.questionCount}`,
            },
          ],
        });
      }

      const selected = cryptoShuffle(eligibleQuestions).slice(
        0,
        body.questionCount,
      );

      const defaultTitle = `Quiz ngẫu nhiên ${grade.name} (${selected.length} câu)`;
      const quiz = await tx.quiz.create({
        data: {
          creatorId: user.userId,
          quizSource: QuizSource.RANDOM_GENERATED,
          title: body.title ?? defaultTitle,
          description: `Bộ Quiz sinh ngẫu nhiên từ ngân hàng câu hỏi chuẩn GDPT 2018 (${grade.name}).`,
          gradeId: body.gradeId,
          topicIds: uniqueTopicIds as Prisma.InputJsonValue,
          difficultyFilter: body.difficultyFilter as QuizDifficultyFilter,
          visibility: QuizVisibility.PRIVATE,
          timeLimitMinutes: body.timeLimitMinutes ?? 15,
          questionCount: selected.length,
          status: QuizStatus.PUBLISHED,
          questions: {
            create: selected.map((item, idx) => ({
              orderIndex: idx + 1,
              bankQuestionId: item.id,
              difficulty: item.difficulty,
              points: 1,
            })),
          },
        },
        select: { id: true },
      });

      return quiz.id;
    });

    return this.getQuizDetail(user, createdQuizId);
  }

  async createCustomQuiz(
    user: AuthenticatedUser,
    body: CreateCustomQuizRequest,
  ): Promise<QuizDetailDto> {
    const limits = await this.entitlementPort.resolveLimitsForUser(user);

    if (body.questions.length > limits.maxQuestionsPerCustomQuiz) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.PREMIUM_REQUIRED,
        message: `Gói hiện tại cho phép tối đa ${limits.maxQuestionsPerCustomQuiz} câu trong mỗi bộ Quiz tự soạn.`,
      });
    }

    const grade = await this.prisma.grade.findUnique({
      where: { id: body.gradeId },
      select: { id: true },
    });
    if (!grade) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Khối lớp không tồn tại.",
      });
    }

    const uniqueTopicIds = [...new Set(body.topicIds)];
    if (uniqueTopicIds.length > 0) {
      const validTopics = await this.prisma.topic.count({
        where: { id: { in: uniqueTopicIds }, gradeId: body.gradeId },
      });
      if (validTopics !== uniqueTopicIds.length) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Một hoặc nhiều chuyên đề không thuộc khối lớp đã chọn.",
        });
      }
    }

    // Quiz PUBLIC do người dùng soạn bắt buộc qua kiểm duyệt (IN_REVIEW — lc-quiz-teacher)
    const initialStatus =
      body.visibility === "PUBLIC" ? QuizStatus.IN_REVIEW : QuizStatus.PUBLISHED;

    const createdQuizId = await this.prisma.$transaction(async (tx) => {
      await this.quotasService.consumeQuotaTx(tx, {
        userId: user.userId,
        featureCode: QuotaFeatureCode.CUSTOM_QUIZ_TOTAL,
        periodKey: "ALL_TIME",
        limit: limits.maxCustomQuizzesTotal,
        exceededMessage: `Bạn đã đạt giới hạn tối đa ${limits.maxCustomQuizzesTotal} bộ Quiz tự soạn của gói hiện tại.`,
      });

      const quiz = await tx.quiz.create({
        data: {
          creatorId: user.userId,
          quizSource: QuizSource.CUSTOM_USER,
          title: body.title,
          description: body.description ?? null,
          gradeId: body.gradeId,
          topicIds: uniqueTopicIds as Prisma.InputJsonValue,
          difficultyFilter: QuizDifficultyFilter.MIXED,
          visibility: body.visibility as QuizVisibility,
          timeLimitMinutes: body.timeLimitMinutes ?? null,
          questionCount: body.questions.length,
          status: initialStatus,
        },
        select: { id: true },
      });

      for (let i = 0; i < body.questions.length; i++) {
        const q = body.questions[i]!;
        await tx.quizQuestion.create({
          data: {
            quizId: quiz.id,
            orderIndex: i + 1,
            customPrompt: q.customPrompt,
            customExplanation: q.customExplanation ?? null,
            difficulty: q.difficulty as QuestionDifficulty,
            points: q.points,
            options: {
              create: q.options.map((opt, idx) => ({
                optionKey: opt.optionKey,
                contentText: opt.contentText,
                isCorrect: opt.isCorrect,
                sortOrder: idx + 1,
              })),
            },
          },
        });
      }

      return quiz.id;
    });

    return this.getQuizDetail(user, createdQuizId);
  }

  async updateCustomQuiz(
    user: AuthenticatedUser,
    quizId: string,
    body: UpdateCustomQuizRequest,
  ): Promise<QuizDetailDto> {
    const limits = await this.entitlementPort.resolveLimitsForUser(user);

    if (
      body.questions &&
      body.questions.length > limits.maxQuestionsPerCustomQuiz
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.PREMIUM_REQUIRED,
        message: `Gói hiện tại cho phép tối đa ${limits.maxQuestionsPerCustomQuiz} câu trong mỗi bộ Quiz tự soạn.`,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.quiz.findUnique({
        where: { id: quizId },
        select: {
          id: true,
          creatorId: true,
          quizSource: true,
          gradeId: true,
          visibility: true,
          status: true,
        },
      });

      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy bộ Quiz.",
        });
      }
      if (existing.creatorId !== user.userId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Bạn không có quyền chỉnh sửa bộ Quiz của người khác.",
        });
      }
      if (existing.quizSource !== QuizSource.CUSTOM_USER) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message:
            "Không thể chỉnh sửa trực tiếp bộ Quiz sinh ngẫu nhiên hoặc bộ Quiz biên soạn. Hãy nhân bản sang bộ Quiz mới.",
        });
      }

      // Khóa dòng Quiz để kiểm tra bất biến QD-13 (đã có lượt làm -> cấm sửa đè)
      await tx.$queryRaw`SELECT id FROM quizzes WHERE id = ${quizId}::uuid FOR UPDATE`;

      const attemptCount = await tx.quizAttempt.count({
        where: { quizId },
      });
      if (attemptCount > 0) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message:
            "Bộ Quiz này đã phát sinh lượt làm bài nên bị khóa chỉnh sửa trực tiếp để bảo toàn lịch sử điểm (QD-13). Hãy dùng tính năng Nhân bản để tạo bản mới.",
        });
      }

      const targetGradeId = body.gradeId ?? existing.gradeId;
      if (body.gradeId) {
        const gradeExists = await tx.grade.findUnique({
          where: { id: body.gradeId },
          select: { id: true },
        });
        if (!gradeExists) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message: "Khối lớp không tồn tại.",
          });
        }
      }

      if (body.topicIds && body.topicIds.length > 0) {
        const uniqueTopicIds = [...new Set(body.topicIds)];
        const validTopics = await tx.topic.count({
          where: { id: { in: uniqueTopicIds }, gradeId: targetGradeId },
        });
        if (validTopics !== uniqueTopicIds.length) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message: "Một hoặc nhiều chuyên đề không thuộc khối lớp đã chọn.",
          });
        }
      }

      const nextVisibility =
        (body.visibility as QuizVisibility | undefined) ?? existing.visibility;
      const nextStatus =
        nextVisibility === QuizVisibility.PUBLIC
          ? QuizStatus.IN_REVIEW
          : QuizStatus.PUBLISHED;

      await tx.quiz.update({
        where: { id: quizId },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.description !== undefined
            ? { description: body.description }
            : {}),
          ...(body.gradeId !== undefined ? { gradeId: body.gradeId } : {}),
          ...(body.topicIds !== undefined
            ? { topicIds: [...new Set(body.topicIds)] as Prisma.InputJsonValue }
            : {}),
          visibility: nextVisibility,
          ...(body.timeLimitMinutes !== undefined
            ? { timeLimitMinutes: body.timeLimitMinutes }
            : {}),
          status: nextStatus,
          ...(body.questions !== undefined
            ? { questionCount: body.questions.length }
            : {}),
        },
      });

      if (body.questions !== undefined) {
        await tx.quizQuestion.deleteMany({ where: { quizId } });
        for (let i = 0; i < body.questions.length; i++) {
          const q = body.questions[i]!;
          await tx.quizQuestion.create({
            data: {
              quizId,
              orderIndex: i + 1,
              customPrompt: q.customPrompt,
              customExplanation: q.customExplanation ?? null,
              difficulty: q.difficulty as QuestionDifficulty,
              points: q.points,
              options: {
                create: q.options.map((opt, idx) => ({
                  optionKey: opt.optionKey,
                  contentText: opt.contentText,
                  isCorrect: opt.isCorrect,
                  sortOrder: idx + 1,
                })),
              },
            },
          });
        }
      }
    });

    return this.getQuizDetail(user, quizId);
  }

  /**
   * Nhân bản bộ Quiz sang bản mới CUSTOM_USER PRIVATE để chỉnh sửa khi bản cũ đã khóa (QD-13).
   */
  async cloneQuiz(
    user: AuthenticatedUser,
    sourceQuizId: string,
  ): Promise<QuizDetailDto> {
    const limits = await this.entitlementPort.resolveLimitsForUser(user);

    const source = await this.prisma.quiz.findUnique({
      where: { id: sourceQuizId },
      include: {
        questions: {
          orderBy: { orderIndex: "asc" },
          include: {
            options: { orderBy: { sortOrder: "asc" } },
            bankQuestion: {
              include: {
                options: { orderBy: { sortOrder: "asc" } },
              },
            },
          },
        },
      },
    });

    if (!source) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bộ Quiz cần nhân bản.",
      });
    }

    await this.assertCanViewQuiz(user, source);

    if (source.questions.length === 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Bộ Quiz gốc không có câu hỏi để nhân bản.",
      });
    }
    if (source.questions.length > limits.maxQuestionsPerCustomQuiz) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.PREMIUM_REQUIRED,
        message: `Bộ Quiz gốc có ${source.questions.length} câu, vượt giới hạn ${limits.maxQuestionsPerCustomQuiz} câu của gói hiện tại.`,
      });
    }

    const clonedId = await this.prisma.$transaction(async (tx) => {
      await this.quotasService.consumeQuotaTx(tx, {
        userId: user.userId,
        featureCode: QuotaFeatureCode.CUSTOM_QUIZ_TOTAL,
        periodKey: "ALL_TIME",
        limit: limits.maxCustomQuizzesTotal,
        exceededMessage: `Bạn đã đạt giới hạn tối đa ${limits.maxCustomQuizzesTotal} bộ Quiz tự soạn.`,
      });

      const rawTitle = `${source.title} (Bản sao)`;
      const clonedTitle =
        rawTitle.length <= 200 ? rawTitle : `${source.title.slice(0, 189)} (Bản sao)`;

      const cloned = await tx.quiz.create({
        data: {
          creatorId: user.userId,
          quizSource: QuizSource.CUSTOM_USER,
          title: clonedTitle,
          description: source.description,
          gradeId: source.gradeId,
          topicIds: source.topicIds as Prisma.InputJsonValue,
          difficultyFilter: source.difficultyFilter,
          visibility: QuizVisibility.PRIVATE,
          timeLimitMinutes: source.timeLimitMinutes,
          questionCount: source.questions.length,
          status: QuizStatus.PUBLISHED,
        },
        select: { id: true },
      });

      for (const q of source.questions) {
        const prompt = q.customPrompt ?? q.bankQuestion?.promptMarkdown ?? "";
        const explanation =
          q.customExplanation ?? q.bankQuestion?.explanationMarkdown ?? null;
        const sourceOptions = q.bankQuestion ? q.bankQuestion.options : q.options;

        await tx.quizQuestion.create({
          data: {
            quizId: cloned.id,
            orderIndex: q.orderIndex,
            customPrompt: prompt,
            customExplanation: explanation,
            difficulty: q.difficulty,
            points: q.points,
            options: {
              create: sourceOptions.map((opt, idx) => ({
                optionKey: opt.optionKey,
                contentText: opt.contentText,
                isCorrect: opt.isCorrect,
                sortOrder: idx + 1,
              })),
            },
          },
        });
      }

      return cloned.id;
    });

    return this.getQuizDetail(user, clonedId);
  }

  async archiveQuiz(
    user: AuthenticatedUser,
    quizId: string,
  ): Promise<{ archived: true; quizId: string }> {
    const existing = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      select: { id: true, creatorId: true, quizSource: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bộ Quiz.",
      });
    }
    if (existing.creatorId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền lưu trữ bộ Quiz của người khác.",
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({
        where: { id: quizId },
        data: { status: QuizStatus.ARCHIVED },
      });
      if (
        existing.quizSource === QuizSource.CUSTOM_USER &&
        existing.status !== QuizStatus.ARCHIVED
      ) {
        await this.quotasService.decrementQuotaTx(tx, {
          userId: user.userId,
          featureCode: QuotaFeatureCode.CUSTOM_QUIZ_TOTAL,
          periodKey: "ALL_TIME",
        });
      }
    });

    return { archived: true, quizId };
  }

  async getActiveAttempt(
    user: AuthenticatedUser,
  ): Promise<ActiveQuizAttemptSummaryDto | null> {
    return this.activeQuizService.findActiveAttemptForUser(user.userId);
  }

  async listMyAttempts(
    user: AuthenticatedUser,
    query: MyQuizAttemptsQuery,
  ): Promise<ApiSuccessResponse<QuizAttemptSummaryDto[]>> {
    await this.activeQuizService.expireStaleAttemptsForUser(user.userId);

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.quizAttempt.count({ where: { userId: user.userId } }),
      this.prisma.quizAttempt.findMany({
        where: { userId: user.userId },
        orderBy: { startedAt: "desc" },
        skip,
        take: query.limit,
        include: {
          quiz: {
            select: {
              title: true,
              quizSource: true,
              grade: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return {
      data: rows.map((row) => toQuizAttemptSummaryDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async startOrResumeAttempt(
    user: AuthenticatedUser,
    quizId: string,
    assignmentId?: string,
  ): Promise<QuizAttemptDetailDto> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        _count: { select: { questions: true } },
      },
    });
    if (!quiz) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bộ Quiz.",
      });
    }

    let validatedAssignment: {
      id: string;
      groupId: string;
      maxAttempts: number;
    } | null = null;

    if (assignmentId) {
      const assignment = await this.prisma.groupAssignment.findUnique({
        where: { id: assignmentId },
        select: {
          id: true,
          groupId: true,
          assignmentType: true,
          targetId: true,
          status: true,
          maxAttempts: true,
        },
      });
      if (
        !assignment ||
        assignment.assignmentType !== AssignmentType.QUIZ ||
        assignment.targetId !== quizId
      ) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Bài tập được giao không khớp với bộ Quiz này.",
        });
      }
      if (assignment.status !== AssignmentStatus.OPEN) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Bài tập giao này đã đóng, không thể bắt đầu lượt làm mới.",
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
          message: "Bạn không phải thành viên đang hoạt động của lớp học nhận bài tập này.",
        });
      }
      validatedAssignment = {
        id: assignment.id,
        groupId: assignment.groupId,
        maxAttempts: assignment.maxAttempts,
      };
    } else {
      await this.assertCanPlayQuiz(user, quiz);
    }

    if (quiz._count.questions === 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Bộ Quiz chưa có câu hỏi nào để bắt đầu làm bài.",
      });
    }

    const attemptId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.userId}::uuid FOR UPDATE`;

      const now = new Date();
      // Dọn các phiên quá hạn của user trước khi tạo/tiếp tục
      await tx.quizAttempt.updateMany({
        where: {
          userId: user.userId,
          status: QuizAttemptStatus.IN_PROGRESS,
          expiresAt: { lte: now },
        },
        data: { status: QuizAttemptStatus.TIMED_OUT },
      });

      const active = await tx.quizAttempt.findFirst({
        where: {
          userId: user.userId,
          status: QuizAttemptStatus.IN_PROGRESS,
          expiresAt: { gt: now },
        },
        include: { quiz: { select: { title: true } } },
      });

      if (active) {
        if (
          active.quizId === quizId &&
          (!validatedAssignment || active.assignmentId === validatedAssignment.id)
        ) {
          return active.id;
        }
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: `Bạn đang có bài Quiz "${active.quiz.title}" chưa nộp. Hãy hoàn thành hoặc kết thúc bài đang làm trước khi mở bộ Quiz mới.`,
        });
      }

      if (validatedAssignment) {
        const usedAttempts = await tx.quizAttempt.count({
          where: {
            assignmentId: validatedAssignment.id,
            userId: user.userId,
          },
        });
        if (usedAttempts >= validatedAssignment.maxAttempts) {
          throw new ConflictException({
            code: API_ERROR_CODES.CONFLICT,
            message: `Bạn đã dùng hết ${validatedAssignment.maxAttempts}/${validatedAssignment.maxAttempts} lượt làm bài cho bài tập này.`,
          });
        }
      }

      const durationMinutes = Math.min(
        quiz.timeLimitMinutes ?? DEFAULT_MAX_QUIZ_ATTEMPT_MINUTES,
        DEFAULT_MAX_QUIZ_ATTEMPT_MINUTES,
      );
      const expiresAt = new Date(now.getTime() + durationMinutes * 60_000);

      const created = await tx.quizAttempt.create({
        data: {
          quizId,
          userId: user.userId,
          assignmentId: validatedAssignment?.id ?? null,
          status: QuizAttemptStatus.IN_PROGRESS,
          totalQuestions: quiz._count.questions,
          startedAt: now,
          expiresAt,
        },
        select: { id: true },
      });

      if (validatedAssignment) {
        const hasSubmittedAttempt =
          await this.reconcileQuizAssignmentSubmissionTx(
            tx,
            validatedAssignment.id,
            user.userId,
          );
        if (!hasSubmittedAttempt) {
          const existingSub = await tx.assignmentSubmission.findUnique({
            where: {
              assignmentId_studentId: {
                assignmentId: validatedAssignment.id,
                studentId: user.userId,
              },
            },
            select: { status: true },
          });
          if (
            existingSub?.status !== AssignmentSubmissionStatus.SUBMITTED &&
            existingSub?.status !== AssignmentSubmissionStatus.LATE
          ) {
            await tx.assignmentSubmission.upsert({
              where: {
                assignmentId_studentId: {
                  assignmentId: validatedAssignment.id,
                  studentId: user.userId,
                },
              },
              update: {
                quizAttemptId: created.id,
                status: AssignmentSubmissionStatus.IN_PROGRESS,
              },
              create: {
                assignmentId: validatedAssignment.id,
                studentId: user.userId,
                quizAttemptId: created.id,
                status: AssignmentSubmissionStatus.IN_PROGRESS,
              },
            });
          }
        }
      }

      return created.id;
    });

    const loaded = await this.prisma.quizAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: ATTEMPT_FULL_INCLUDE,
    });

    return toQuizAttemptDetailDto(loaded);
  }

  async getAttemptDetail(
    user: AuthenticatedUser,
    attemptId: string,
  ): Promise<QuizAttemptDetailDto> {
    await this.activeQuizService.expireStaleAttemptsForUser(user.userId);

    const attempt = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: ATTEMPT_FULL_INCLUDE,
    });

    if (!attempt) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy lượt làm bài Quiz.",
      });
    }
    if (attempt.userId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền xem lượt làm bài của người khác.",
      });
    }

    return toQuizAttemptDetailDto(attempt);
  }

  async submitAttempt(
    user: AuthenticatedUser,
    attemptId: string,
    body: SubmitQuizAttemptRequest,
  ): Promise<QuizSubmitResultDto> {
    const txResult = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<LockedAttemptRow[]>`
        SELECT id, user_id, quiz_id, assignment_id, status, started_at, expires_at
        FROM quiz_attempts
        WHERE id = ${attemptId}::uuid
        FOR UPDATE
      `;
      const locked = lockedRows[0];
      if (!locked) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy lượt làm bài Quiz.",
        });
      }
      if (locked.user_id !== user.userId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Bạn không có quyền nộp bài của người khác.",
        });
      }
      if (locked.status === QuizAttemptStatus.SUBMITTED) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Lượt làm bài Quiz này đã được nộp trước đó.",
        });
      }
      if (locked.status === QuizAttemptStatus.TIMED_OUT) {
        if (locked.assignment_id) {
          await this.reconcileQuizAssignmentSubmissionTx(
            tx,
            locked.assignment_id,
            user.userId,
          );
        }
        return { timedOut: true as const };
      }

      const now = new Date();
      if (locked.expires_at.getTime() <= now.getTime()) {
        // Lưu trạng thái TIMED_OUT bền vững để mở khóa AI Tutor ngay rồi ném SESSION_EXPIRED ngoài transaction
        await tx.quizAttempt.update({
          where: { id: attemptId },
          data: { status: QuizAttemptStatus.TIMED_OUT },
        });
        if (locked.assignment_id) {
          await this.reconcileQuizAssignmentSubmissionTx(
            tx,
            locked.assignment_id,
            user.userId,
          );
        }
        return { timedOut: true as const };
      }

      const quiz = await tx.quiz.findUniqueOrThrow({
        where: { id: locked.quiz_id },
        include: {
          questions: {
            orderBy: { orderIndex: "asc" },
            include: {
              options: { orderBy: { sortOrder: "asc" } },
              bankQuestion: {
                include: {
                  options: { orderBy: { sortOrder: "asc" } },
                },
              },
            },
          },
        },
      });

      const questionById = new Map(quiz.questions.map((q) => [q.id, q]));
      for (const ans of body.answers) {
        if (!questionById.has(ans.quizQuestionId)) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message: "Có câu hỏi không thuộc bộ Quiz của lượt làm bài này.",
          });
        }
      }

      const submittedByQId = new Map(
        body.answers.map((a) => [a.quizQuestionId, a.selectedOptionKey]),
      );

      let correctCount = 0;
      let correctPoints = 0;
      let totalPoints = 0;

      const answerRows: Prisma.QuizAttemptAnswerCreateManyInput[] = [];

      for (const q of quiz.questions) {
        totalPoints += q.points;
        const selectedKey = submittedByQId.get(q.id);
        if (!selectedKey) {
          continue;
        }
        const sourceOptions = q.bankQuestion ? q.bankQuestion.options : q.options;
        const correctOpt = sourceOptions.find((o) => o.isCorrect);
        const isCorrect =
          correctOpt !== undefined && correctOpt.optionKey === selectedKey;

        if (isCorrect) {
          correctCount += 1;
          correctPoints += q.points;
        }

        answerRows.push({
          attemptId,
          quizQuestionId: q.id,
          selectedOptionKey: selectedKey,
          isCorrect,
          answeredAt: now,
        });
      }

      if (answerRows.length > 0) {
        await tx.quizAttemptAnswer.createMany({ data: answerRows });
      }

      const score10 = calculateQuizScore10(correctPoints, totalPoints);

      // Tính XP chống cày theo QD-19:
      // - CUSTOM_USER = 0 XP
      // - RANDOM_GENERATED / TEACHER_CURATED: tối đa 3 lượt nhận XP/ngày (Asia/Ho_Chi_Minh),
      //   mỗi bộ Quiz chỉ cộng phần chênh vượt kỷ lục cũ.
      let xpAwarded = 0;
      let xpNote: string | null = null;
      let streakBonusAwarded = 0;
      let totalXpAfter = 0;
      let xpCappedDaily = false;

      if (quiz.quizSource === QuizSource.CUSTOM_USER) {
        xpNote =
          "Bộ Quiz tự soạn không cộng điểm XP để đảm bảo công bằng bảng xếp hạng (QD-19).";
        const currentStreak = await tx.userStreak.upsert({
          where: { userId: user.userId },
          update: {},
          create: { userId: user.userId },
          select: { totalXp: true },
        });
        totalXpAfter = currentStreak.totalXp;
      } else {
        // Khóa dòng user_streaks trước khi đếm để chống race 2 lượt nộp song song vượt 3 lượt/ngày
        await tx.userStreak.upsert({
          where: { userId: user.userId },
          update: {},
          create: { userId: user.userId },
        });
        const lockedStreakRows = await tx.$queryRaw<
          Array<{ total_xp: number }>
        >`
          SELECT total_xp FROM user_streaks WHERE user_id = ${user.userId}::uuid FOR UPDATE
        `;
        totalXpAfter = lockedStreakRows[0]?.total_xp ?? 0;

        const rawXp = calculateQuizRawXp({
          quizSource: quiz.quizSource,
          score10,
          correctCount,
        });

        if (rawXp === 0) {
          xpNote = "Chưa có câu trả lời đúng nên lượt này nhận 0 XP.";
        } else {
          const prevBest = await tx.quizAttempt.aggregate({
            where: {
              userId: user.userId,
              quizId: quiz.id,
              status: QuizAttemptStatus.SUBMITTED,
              id: { not: attemptId },
            },
            _max: { xpAwarded: true },
          });
          const prevBestXp = prevBest._max.xpAwarded ?? 0;
          const xpDeltaCandidate = Math.max(0, rawXp - prevBestXp);

          if (xpDeltaCandidate === 0) {
            xpNote =
              "Bạn đã nhận mức XP cao hơn hoặc bằng lượt này ở bộ Quiz trước đó.";
          } else {
            const { dayStartUtc, dayEndUtc } = getVietnamDayBoundsUtc(now);
            const awardedToday = await tx.xpTransaction.count({
              where: {
                userId: user.userId,
                sourceType: XpSourceType.QUIZ_ATTEMPT,
                xpDelta: { gt: 0 },
                createdAt: { gte: dayStartUtc, lt: dayEndUtc },
              },
            });

            if (awardedToday >= MAX_QUIZ_XP_ATTEMPTS_PER_DAY) {
              xpCappedDaily = true;
              xpNote = `Bạn đã đạt tối đa ${MAX_QUIZ_XP_ATTEMPTS_PER_DAY} lượt Quiz nhận XP hôm nay. Lượt này vẫn được chấm điểm và lưu lịch sử.`;
            } else {
              const awardRes = await this.xpService.awardXpTx(tx, {
                userId: user.userId,
                sourceType: XpSourceType.QUIZ_ATTEMPT,
                sourceId: attemptId,
                xpDelta: xpDeltaCandidate,
                note: `Hoàn thành Quiz "${quiz.title}" (${score10.toFixed(2)}/10)`,
                studyMinutesDelta: Math.max(
                  1,
                  Math.min(
                    60,
                    Math.round(
                      (now.getTime() - locked.started_at.getTime()) / 60_000,
                    ),
                  ),
                ),
              });
              xpAwarded = awardRes.applied ? xpDeltaCandidate : 0;
              streakBonusAwarded = awardRes.streakBonusAwarded;
              totalXpAfter = awardRes.totalXp;
              xpNote = `Cộng +${xpAwarded} XP (lượt nhận XP thứ ${awardedToday + 1}/${MAX_QUIZ_XP_ATTEMPTS_PER_DAY} trong ngày).`;
            }
          }
        }
      }

      await tx.quizAttempt.update({
        where: { id: attemptId },
        data: {
          status: QuizAttemptStatus.SUBMITTED,
          correctCount,
          score10: new Prisma.Decimal(score10.toFixed(2)),
          xpAwarded,
          submittedAt: now,
        },
      });

      // Nếu lượt làm bài thuộc bài giao của Giáo viên -> đồng bộ assignment_submissions
      // theo mốc nộp hợp lệ đầu tiên, điểm cao nhất và lượt đạt điểm cao nhất.
      if (locked.assignment_id) {
        await this.reconcileQuizAssignmentSubmissionTx(
          tx,
          locked.assignment_id,
          user.userId,
        );
      }

      return {
        timedOut: false as const,
        xpAwarded,
        xpNote,
        streakBonusAwarded,
        totalXpAfter,
        xpCappedDaily,
      };
    });

    if (txResult.timedOut) {
      throw new BadRequestException({
        code: API_ERROR_CODES.SESSION_EXPIRED,
        message:
          "Lượt làm bài Quiz đã hết giờ. Trợ lý AI đã được mở khóa trở lại.",
      });
    }

    if (txResult.xpAwarded > 0) {
      await this.leaderboardService.syncUserScoresSafe(user.userId);
    }

    const loaded = await this.prisma.quizAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: ATTEMPT_FULL_INCLUDE,
    });

    return {
      ...toQuizAttemptDetailDto(loaded, txResult.xpNote),
      streakBonusAwarded: txResult.streakBonusAwarded,
      totalXpAfter: txResult.totalXpAfter,
      xpCappedDaily: txResult.xpCappedDaily,
    };
  }

  async abandonAttempt(
    user: AuthenticatedUser,
    attemptId: string,
  ): Promise<{ abandoned: true; attemptId: string }> {
    await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          user_id: string;
          assignment_id: string | null;
          status: QuizAttemptStatus;
        }>
      >`
        SELECT id, user_id, assignment_id, status
        FROM quiz_attempts
        WHERE id = ${attemptId}::uuid
        FOR UPDATE
      `;
      const attempt = lockedRows[0];

      if (!attempt) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy lượt làm bài Quiz.",
        });
      }
      if (attempt.user_id !== user.userId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Bạn không có quyền kết thúc lượt làm bài của người khác.",
        });
      }

      if (attempt.status === QuizAttemptStatus.IN_PROGRESS) {
        await tx.quizAttempt.update({
          where: { id: attemptId },
          data: { status: QuizAttemptStatus.TIMED_OUT },
        });
      }

      if (attempt.assignment_id) {
        await this.reconcileQuizAssignmentSubmissionTx(
          tx,
          attempt.assignment_id,
          user.userId,
        );
      }
    });

    return { abandoned: true, attemptId };
  }

  /**
   * Đồng bộ `assignment_submissions` cho bài giao Quiz từ toàn bộ lượt `SUBMITTED`:
   * - Giữ mốc nộp hợp lệ đầu tiên (`firstSubmittedAt`) để xét `SUBMITTED` / `LATE`.
   * - Giữ điểm cao nhất và liên kết tới lượt tốt nhất (bằng điểm ưu tiên lượt đạt trước).
   * - Tự phục hồi dữ liệu cũ bị ghi đè `IN_PROGRESS` dù đã có lượt `SUBMITTED`.
   */
  private async reconcileQuizAssignmentSubmissionTx(
    tx: Prisma.TransactionClient,
    assignmentId: string,
    studentId: string,
  ): Promise<boolean> {
    const assignment = await tx.groupAssignment.findUnique({
      where: { id: assignmentId },
      select: { id: true, dueAt: true },
    });
    if (!assignment) {
      return false;
    }

    const submittedAttempts = await tx.quizAttempt.findMany({
      where: {
        assignmentId: assignment.id,
        userId: studentId,
        status: QuizAttemptStatus.SUBMITTED,
      },
      select: {
        id: true,
        score10: true,
        submittedAt: true,
        startedAt: true,
      },
    });

    if (submittedAttempts.length === 0) {
      return false;
    }

    let firstSubmittedAt =
      submittedAttempts[0]!.submittedAt ?? submittedAttempts[0]!.startedAt;
    let bestAttempt = submittedAttempts[0]!;
    let bestScore = Number(bestAttempt.score10);
    let bestTime = (bestAttempt.submittedAt ?? bestAttempt.startedAt).getTime();

    for (let i = 1; i < submittedAttempts.length; i += 1) {
      const candidate = submittedAttempts[i]!;
      const candidateSubmittedAt = candidate.submittedAt ?? candidate.startedAt;
      const candidateTime = candidateSubmittedAt.getTime();
      if (candidateTime < firstSubmittedAt.getTime()) {
        firstSubmittedAt = candidateSubmittedAt;
      }

      const candidateScore = Number(candidate.score10);
      if (
        candidateScore > bestScore ||
        (candidateScore === bestScore && candidateTime < bestTime)
      ) {
        bestAttempt = candidate;
        bestScore = candidateScore;
        bestTime = candidateTime;
      }
    }

    const isLate =
      assignment.dueAt !== null &&
      firstSubmittedAt.getTime() > assignment.dueAt.getTime();
    const subStatus = isLate
      ? AssignmentSubmissionStatus.LATE
      : AssignmentSubmissionStatus.SUBMITTED;
    const scoreDecimal = new Prisma.Decimal(bestScore.toFixed(2));

    await tx.assignmentSubmission.upsert({
      where: {
        assignmentId_studentId: {
          assignmentId: assignment.id,
          studentId,
        },
      },
      update: {
        quizAttemptId: bestAttempt.id,
        status: subStatus,
        score10: scoreDecimal,
        submittedAt: firstSubmittedAt,
      },
      create: {
        assignmentId: assignment.id,
        studentId,
        quizAttemptId: bestAttempt.id,
        status: subStatus,
        score10: scoreDecimal,
        submittedAt: firstSubmittedAt,
      },
    });

    return true;
  }

  private async assertCanViewQuiz(
    user: AuthenticatedUser,
    quiz: {
      creatorId: string;
      visibility: QuizVisibility;
      status: QuizStatus;
    },
  ): Promise<void> {
    const isAdminContent = user.roles.some(
      (r) =>
        r === "SUPER_ADMIN" ||
        r === "CONTENT_EDITOR" ||
        r === "SUPPORT_AGENT",
    );
    if (quiz.creatorId === user.userId || isAdminContent) {
      return;
    }
    if (
      quiz.visibility === QuizVisibility.PUBLIC &&
      quiz.status === QuizStatus.PUBLISHED
    ) {
      return;
    }
    if (
      quiz.visibility === QuizVisibility.GROUP_ONLY &&
      quiz.status === QuizStatus.PUBLISHED
    ) {
      const shared = await this.groupsService.sharesActiveGroupWith(
        user.userId,
        quiz.creatorId,
      );
      if (shared) return;
    }
    throw new ForbiddenException({
      code: API_ERROR_CODES.FORBIDDEN,
      message: "Bạn không có quyền truy cập bộ Quiz này.",
    });
  }

  private async assertCanPlayQuiz(
    user: AuthenticatedUser,
    quiz: {
      creatorId: string;
      visibility: QuizVisibility;
      status: QuizStatus;
    },
  ): Promise<void> {
    if (quiz.status === QuizStatus.ARCHIVED) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bộ Quiz này đã bị lưu trữ và không thể làm bài.",
      });
    }
    if (quiz.creatorId === user.userId) {
      return;
    }
    if (
      quiz.visibility === QuizVisibility.PUBLIC &&
      quiz.status === QuizStatus.PUBLISHED
    ) {
      return;
    }
    if (
      quiz.visibility === QuizVisibility.GROUP_ONLY &&
      quiz.status === QuizStatus.PUBLISHED
    ) {
      const shared = await this.groupsService.sharesActiveGroupWith(
        user.userId,
        quiz.creatorId,
      );
      if (shared) return;
    }
    throw new ForbiddenException({
      code: API_ERROR_CODES.FORBIDDEN,
      message: "Bạn không có quyền làm bài bộ Quiz này.",
    });
  }
}
