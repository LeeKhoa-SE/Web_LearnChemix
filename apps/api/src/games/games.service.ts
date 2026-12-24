import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import type {
  ActiveGameSessionSummaryDto,
  ApiSuccessResponse,
  GameAnswerSubmissionResultDto,
  GameHintResponseDto,
  GameLevelListItemDto,
  GameSessionDetailDto,
  GameSessionResultDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  calculateGameStars,
  calculateStepXp,
  type GameLevelsListQuery,
  type SubmitGameAnswerRequest,
} from "@learnchemix/shared-validation";
import {
  GameLevelStatus,
  GameSessionMode,
  GameSessionStatus,
  GameStepType,
  Prisma,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import { ActiveGameService } from "./active-game.service";
import { parseGameSceneConfig, toPublicGameStep } from "./games.mapper";
import { XP_AWARD_PORT, type XpAwardPort } from "./xp-award.port";

const MAX_SESSION_TTL_SECONDS = 7200; // QD-06: tối đa 2 giờ

interface LockedUnlockRow {
  id: string;
  best_xp: number;
  best_stars: number;
  best_time_seconds: number | null;
  attempts_count: number;
}

@Injectable()
export class GamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activeGameService: ActiveGameService,
    private readonly leaderboardService: LeaderboardService,
    @Inject(XP_AWARD_PORT) private readonly xpAwardPort: XpAwardPort,
  ) {}

  async listPublishedLevels(
    user: AuthenticatedUser,
    query: GameLevelsListQuery,
  ): Promise<ApiSuccessResponse<GameLevelListItemDto[]>> {
    await this.activeGameService.expireStaleSessionsForUser(user.userId);

    const where: Prisma.GameLevelWhereInput = {
      status: GameLevelStatus.PUBLISHED,
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(query.gradeCode ? { topic: { grade: { code: query.gradeCode } } } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { description: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, levels, unlocks, activeSession] = await Promise.all([
      this.prisma.gameLevel.count({ where }),
      this.prisma.gameLevel.findMany({
        where,
        orderBy: [{ unlockOrder: "asc" }, { createdAt: "asc" }],
        skip,
        take: query.limit,
        include: {
          topic: {
            include: {
              grade: true,
            },
          },
          experiment: {
            select: {
              slug: true,
              safetyWarning: true,
            },
          },
          prerequisiteLevel: {
            select: {
              id: true,
              title: true,
            },
          },
          steps: {
            select: {
              stepXp: true,
            },
          },
        },
      }),
      this.prisma.userGameUnlock.findMany({
        where: { userId: user.userId },
      }),
      this.activeGameService.findActiveSessionForUser(user.userId),
    ]);

    const unlockMap = new Map(unlocks.map((u) => [u.gameLevelId, u]));

    const data: GameLevelListItemDto[] = levels.map((lvl) => {
      const unlock = unlockMap.get(lvl.id);
      const isUnlocked =
        lvl.prerequisiteLevelId === null || unlock?.isUnlocked === true;
      const maxStepXp = lvl.steps.reduce((acc, s) => acc + s.stepXp, 0);

      return {
        id: lvl.id,
        slug: lvl.slug,
        title: lvl.title,
        description: lvl.description,
        difficulty: lvl.difficulty,
        unlockOrder: lvl.unlockOrder,
        prerequisiteLevelId: lvl.prerequisiteLevelId,
        prerequisiteTitle: lvl.prerequisiteLevel?.title ?? null,
        baseXp: lvl.baseXp,
        maxStepXp,
        timeLimitSeconds: lvl.timeLimitSeconds,
        stepCount: lvl.steps.length,
        grade: {
          id: lvl.topic.grade.id,
          code: lvl.topic.grade.code,
          name: lvl.topic.grade.name,
          level: lvl.topic.grade.level,
          sortOrder: lvl.topic.grade.sortOrder,
        },
        topic: {
          id: lvl.topic.id,
          slug: lvl.topic.slug,
          title: lvl.topic.title,
        },
        experimentSlug: lvl.experiment?.slug ?? null,
        safetyWarning: lvl.experiment?.safetyWarning ?? null,
        isUnlocked,
        bestStars: unlock?.bestStars ?? 0,
        bestXp: unlock?.bestXp ?? 0,
        bestTimeSeconds: unlock?.bestTimeSeconds ?? null,
        attemptsCount: unlock?.attemptsCount ?? 0,
        activeSessionId:
          activeSession?.gameLevelId === lvl.id ? activeSession.sessionId : null,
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

  async getActiveSessionSummary(
    user: AuthenticatedUser,
  ): Promise<ActiveGameSessionSummaryDto | null> {
    return this.activeGameService.findActiveSessionForUser(user.userId);
  }

  async startOrResumeSession(
    user: AuthenticatedUser,
    levelId: string,
  ): Promise<GameSessionDetailDto> {
    await this.activeGameService.expireStaleSessionsForUser(user.userId);

    const level = await this.prisma.gameLevel.findFirst({
      where: {
        id: levelId,
        status: GameLevelStatus.PUBLISHED,
      },
      include: {
        steps: {
          orderBy: { stepOrder: "asc" },
          select: { id: true, stepOrder: true },
        },
      },
    });

    if (!level) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Màn chơi không tồn tại hoặc chưa được xuất bản.",
      });
    }

    if (level.steps.length === 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Màn chơi chưa có kịch bản bước hợp lệ.",
      });
    }

    // Kiểm tra điều kiện mở khóa ở server (Bất biến 2 & 5)
    if (level.prerequisiteLevelId) {
      const unlock = await this.prisma.userGameUnlock.findUnique({
        where: {
          userId_gameLevelId: {
            userId: user.userId,
            gameLevelId: level.id,
          },
        },
      });
      if (!unlock?.isUnlocked) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message:
            "Màn chơi này đang bị khóa. Hãy hoàn thành màn trước để mở khóa.",
        });
      }
    }

    // Nếu đã có phiên IN_PROGRESS: trùng màn thì tiếp tục, khác màn thì trả 409 CONFLICT
    const existingActive = await this.prisma.gameSession.findFirst({
      where: {
        userId: user.userId,
        status: GameSessionStatus.IN_PROGRESS,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, gameLevelId: true },
    });

    if (existingActive) {
      if (existingActive.gameLevelId === level.id) {
        return this.getSessionDetail(user, existingActive.id);
      }
      throw new ConflictException({
        code: API_ERROR_CODES.CONFLICT,
        message:
          "Bạn đang có một phiên chơi ở màn khác chưa kết thúc. Hãy hoàn thành hoặc bỏ dở phiên hiện tại trước khi mở màn mới.",
      });
    }

    const now = new Date();
    const ttlSeconds = Math.min(
      level.timeLimitSeconds ?? MAX_SESSION_TTL_SECONDS,
      MAX_SESSION_TTL_SECONDS,
    );
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
    const firstStepOrder = level.steps[0]!.stepOrder;

    try {
      const created = await this.prisma.gameSession.create({
        data: {
          userId: user.userId,
          gameLevelId: level.id,
          mode: GameSessionMode.SOLO,
          status: GameSessionStatus.IN_PROGRESS,
          currentStepOrder: firstStepOrder,
          totalSteps: level.steps.length,
          startedAt: now,
          expiresAt,
        },
        select: { id: true },
      });

      return this.getSessionDetail(user, created.id);
    } catch (error: unknown) {
      // Xử lý race condition 2 tab bấm "Chơi ngay" cùng lúc (partial unique index P2002)
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const raced = await this.prisma.gameSession.findFirst({
          where: {
            userId: user.userId,
            status: GameSessionStatus.IN_PROGRESS,
            expiresAt: { gt: new Date() },
          },
          select: { id: true, gameLevelId: true },
        });
        if (raced && raced.gameLevelId === level.id) {
          return this.getSessionDetail(user, raced.id);
        }
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Bạn đang có một phiên chơi khác còn hiệu lực.",
        });
      }
      throw error;
    }
  }

  async getSessionDetail(
    user: AuthenticatedUser,
    sessionId: string,
  ): Promise<GameSessionDetailDto> {
    let session = await this.loadOwnedSessionWithLevel(user.userId, sessionId);

    // Nếu đã quá hạn, chuyển sang EXPIRED bền vững trong DB
    if (
      session.status === GameSessionStatus.IN_PROGRESS &&
      session.expiresAt.getTime() <= Date.now()
    ) {
      await this.prisma.gameSession.updateMany({
        where: {
          id: session.id,
          status: GameSessionStatus.IN_PROGRESS,
        },
        data: {
          status: GameSessionStatus.EXPIRED,
          completedAt: new Date(),
        },
      });
      session = await this.loadOwnedSessionWithLevel(user.userId, sessionId);
    }

    const solvedStepIds = new Set(
      session.answers.filter((a) => a.isCorrect).map((a) => a.gameStepId),
    );
    const orderedSteps = [...session.gameLevel.steps].sort(
      (a, b) => a.stepOrder - b.stepOrder,
    );
    const activeStep =
      session.status === GameSessionStatus.IN_PROGRESS
        ? (orderedSteps.find((s) => s.stepOrder === session.currentStepOrder) ??
          null)
        : null;

    return {
      id: session.id,
      gameLevelId: session.gameLevelId,
      levelSlug: session.gameLevel.slug,
      levelTitle: session.gameLevel.title,
      difficulty: session.gameLevel.difficulty,
      chemicalEquation: session.gameLevel.experiment?.chemicalEquation ?? null,
      safetyWarning: session.gameLevel.experiment?.safetyWarning ?? null,
      status: session.status,
      currentStepOrder: session.currentStepOrder,
      totalSteps: session.totalSteps,
      hintsUsed: session.hintsUsed,
      wrongAttemptsCount: session.wrongAttemptsCount,
      correctCount: session.correctCount,
      earnedXp: session.earnedXp,
      totalXpAwarded: session.totalXpAwarded,
      starsEarned: session.starsEarned,
      startedAt: session.startedAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      completedAt: session.completedAt?.toISOString() ?? null,
      aiLockedDuringPlay: true,
      currentStep: activeStep ? toPublicGameStep(activeStep, session.id) : null,
      stepsSummary: orderedSteps.map((st) => ({
        stepOrder: st.stepOrder,
        title: st.title,
        stepType: st.stepType,
        completed: solvedStepIds.has(st.id),
      })),
    };
  }

  async submitAnswer(
    user: AuthenticatedUser,
    sessionId: string,
    body: SubmitGameAnswerRequest,
  ): Promise<GameAnswerSubmissionResultDto> {
    // 1. Kiểm quyền sở hữu và hết hạn bền vững trước transaction chính
    const preCheck = await this.prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        status: true,
        expiresAt: true,
      },
    });

    if (!preCheck) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phiên chơi.",
      });
    }

    if (preCheck.userId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền thao tác trên phiên chơi của người khác.",
      });
    }

    // Kiểm tra trùng requestId trước cả kiểm trạng thái (nếu client gửi lại bước cuối đã COMPLETED)
    const preExistingDup = await this.findDuplicateAnswerResult(
      sessionId,
      body.requestId,
    );
    if (preExistingDup) {
      return preExistingDup;
    }

    if (
      preCheck.status === GameSessionStatus.IN_PROGRESS &&
      preCheck.expiresAt.getTime() <= Date.now()
    ) {
      await this.prisma.gameSession.updateMany({
        where: { id: sessionId, status: GameSessionStatus.IN_PROGRESS },
        data: {
          status: GameSessionStatus.EXPIRED,
          completedAt: new Date(),
        },
      });
      throw new ConflictException({
        code: API_ERROR_CODES.SESSION_EXPIRED,
        message:
          "Phiên chơi đã hết thời gian quy định và tự chuyển sang EXPIRED.",
      });
    }

    if (preCheck.status !== GameSessionStatus.IN_PROGRESS) {
      throw new ConflictException({
        code: API_ERROR_CODES.SESSION_EXPIRED,
        message: `Phiên chơi đã kết thúc với trạng thái ${preCheck.status}, không thể nộp thêm đáp án.`,
      });
    }

    // 2. Transaction khóa dòng phiên chơi + chấm điểm + tiến bước / hoàn tất + mở màn kế
    const txResult = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM game_sessions WHERE id = ${sessionId}::uuid FOR UPDATE
      `;

      // Kiểm tra lại requestId sau khi đã khóa dòng (chống race 2 request cùng requestId)
      const dupInTx = await this.findDuplicateAnswerResultTx(
        tx,
        sessionId,
        body.requestId,
      );
      if (dupInTx) {
        return dupInTx;
      }

      const session = await tx.gameSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: {
          gameLevel: {
            include: {
              steps: {
                orderBy: { stepOrder: "asc" },
                include: {
                  question: {
                    include: {
                      options: {
                        orderBy: { sortOrder: "asc" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (
        session.status !== GameSessionStatus.IN_PROGRESS ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.SESSION_EXPIRED,
          message: "Phiên chơi không còn hiệu lực để nộp đáp án.",
        });
      }

      const orderedSteps = session.gameLevel.steps;
      const currentIdx = orderedSteps.findIndex(
        (s) => s.stepOrder === session.currentStepOrder,
      );
      const currentStep = currentIdx >= 0 ? orderedSteps[currentIdx]! : null;

      if (!currentStep) {
        throw new InternalServerErrorException({
          code: API_ERROR_CODES.INTERNAL_ERROR,
          message: "Không tìm thấy bước hiện tại của phiên chơi.",
        });
      }

      // Chống nhảy bước (lc-game-engine)
      if (currentStep.id !== body.stepId) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message:
            "Không thể nhảy bước: vui lòng hoàn thành đúng bước hiện tại của phiên chơi.",
        });
      }

      const priorAttempts = await tx.gameSessionAnswer.count({
        where: {
          gameSessionId: session.id,
          gameStepId: currentStep.id,
        },
      });
      const attemptNumber = priorAttempts + 1;

      // Chấm điểm theo đúng step_type (server là nguồn sự thật duy nhất)
      const graded = this.gradeStepPayload(currentStep, body.payload);

      const xpAwardedForStep =
        graded.isCorrect && currentStep.stepType !== GameStepType.VIDEO_INTRO
          ? calculateStepXp(currentStep.stepXp, attemptNumber)
          : 0;

      await tx.gameSessionAnswer.create({
        data: {
          gameSessionId: session.id,
          gameStepId: currentStep.id,
          selectedOptionId: graded.selectedOptionId,
          clientRequestId: body.requestId,
          attemptNumber,
          submittedPayload: body.payload as Prisma.InputJsonValue,
          isCorrect: graded.isCorrect,
          xpAwarded: xpAwardedForStep,
          responseTimeMs: body.responseTimeMs ?? null,
        },
      });

      // Trường hợp trả lời sai: tăng wrongAttemptsCount, giữ nguyên bước, KHÔNG lộ đáp án đúng
      if (!graded.isCorrect) {
        await tx.gameSession.update({
          where: { id: session.id },
          data: {
            wrongAttemptsCount: { increment: 1 },
          },
        });

        return {
          sessionId: session.id,
          stepId: currentStep.id,
          stepOrder: currentStep.stepOrder,
          isCorrect: false,
          attemptNumber,
          xpAwardedForStep: 0,
          feedbackText: graded.feedbackText,
          explanationAfterAnswer: null,
          visualStateAfter: null,
          sessionStatus: GameSessionStatus.IN_PROGRESS,
          nextStepOrder: currentStep.stepOrder,
          isDuplicateRequest: false,
          completionSummary: null,
        };
      }

      // Trường hợp trả lời đúng
      const parsedScene = parseGameSceneConfig(currentStep.sceneConfig);
      const visualStateAfter =
        parsedScene.visualStateAfter ?? parsedScene.visualStateBefore;
      const explanationAfterAnswer =
        currentStep.question?.explanationAfterAnswer ?? null;

      const nextStep = orderedSteps[currentIdx + 1] ?? null;

      if (nextStep) {
        await tx.gameSession.update({
          where: { id: session.id },
          data: {
            currentStepOrder: nextStep.stepOrder,
            correctCount: { increment: 1 },
            earnedXp: { increment: xpAwardedForStep },
          },
        });

        return {
          sessionId: session.id,
          stepId: currentStep.id,
          stepOrder: currentStep.stepOrder,
          isCorrect: true,
          attemptNumber,
          xpAwardedForStep,
          feedbackText: graded.feedbackText,
          explanationAfterAnswer,
          visualStateAfter,
          sessionStatus: GameSessionStatus.IN_PROGRESS,
          nextStepOrder: nextStep.stepOrder,
          isDuplicateRequest: false,
          completionSummary: null,
        };
      }

      // Bước cuối cùng: chốt phiên, tính 1–3 sao (QD-16), khóa dòng user_game_unlocks tính xpDelta (QD-05), mở khóa màn kế
      const completedAt = new Date();
      const finalEarnedXp =
        session.earnedXp + xpAwardedForStep + session.gameLevel.baseXp;
      const starsEarned = calculateGameStars(
        session.wrongAttemptsCount,
        session.hintsUsed,
      );
      const elapsedSeconds = Math.max(
        1,
        Math.round((completedAt.getTime() - session.startedAt.getTime()) / 1000),
      );

      // Bảo đảm dòng user_game_unlocks tồn tại trước khi SELECT ... FOR UPDATE
      await tx.userGameUnlock.upsert({
        where: {
          userId_gameLevelId: {
            userId: user.userId,
            gameLevelId: session.gameLevelId,
          },
        },
        update: {},
        create: {
          userId: user.userId,
          gameLevelId: session.gameLevelId,
          isUnlocked: true,
          bestStars: 0,
          bestXp: 0,
          attemptsCount: 0,
        },
      });

      const lockedRows = await tx.$queryRaw<LockedUnlockRow[]>`
        SELECT id, best_xp, best_stars, best_time_seconds, attempts_count
        FROM user_game_unlocks
        WHERE user_id = ${user.userId}::uuid
          AND game_level_id = ${session.gameLevelId}::uuid
        FOR UPDATE
      `;
      const lockedUnlock = lockedRows[0]!;
      const previousBestXp = lockedUnlock.best_xp;
      const xpDeltaAwarded = Math.max(0, finalEarnedXp - previousBestXp);
      const newBestXp = Math.max(previousBestXp, finalEarnedXp);
      const newBestStars = Math.max(lockedUnlock.best_stars, starsEarned);
      const newBestTimeSeconds =
        lockedUnlock.best_time_seconds === null
          ? elapsedSeconds
          : Math.min(lockedUnlock.best_time_seconds, elapsedSeconds);

      await tx.userGameUnlock.update({
        where: { id: lockedUnlock.id },
        data: {
          isUnlocked: true,
          bestXp: newBestXp,
          bestStars: newBestStars,
          bestTimeSeconds: newBestTimeSeconds,
          attemptsCount: lockedUnlock.attempts_count + 1,
        },
      });

      if (xpDeltaAwarded > 0) {
        await this.xpAwardPort.awardGameSessionXpTx(tx, {
          userId: user.userId,
          sessionId: session.id,
          gameLevelId: session.gameLevelId,
          xpDelta: xpDeltaAwarded,
          note: `Hoàn thành màn ${session.gameLevel.slug} (${starsEarned} sao)`,
        });
      }

      // Tự động mở khóa các màn phụ thuộc đã PUBLISHED
      const nextLevels = await tx.gameLevel.findMany({
        where: {
          prerequisiteLevelId: session.gameLevelId,
          status: GameLevelStatus.PUBLISHED,
        },
        orderBy: { unlockOrder: "asc" },
        select: { id: true, slug: true, title: true },
      });

      for (const nextLvl of nextLevels) {
        await tx.userGameUnlock.upsert({
          where: {
            userId_gameLevelId: {
              userId: user.userId,
              gameLevelId: nextLvl.id,
            },
          },
          update: {
            isUnlocked: true,
          },
          create: {
            userId: user.userId,
            gameLevelId: nextLvl.id,
            isUnlocked: true,
            bestStars: 0,
            bestXp: 0,
            attemptsCount: 0,
          },
        });
      }

      await tx.gameSession.update({
        where: { id: session.id },
        data: {
          status: GameSessionStatus.COMPLETED,
          correctCount: { increment: 1 },
          earnedXp: finalEarnedXp,
          totalXpAwarded: xpDeltaAwarded,
          starsEarned,
          completedAt,
        },
      });

      return {
        sessionId: session.id,
        stepId: currentStep.id,
        stepOrder: currentStep.stepOrder,
        isCorrect: true,
        attemptNumber,
        xpAwardedForStep,
        feedbackText: graded.feedbackText,
        explanationAfterAnswer,
        visualStateAfter,
        sessionStatus: GameSessionStatus.COMPLETED,
        nextStepOrder: currentStep.stepOrder,
        isDuplicateRequest: false,
        completionSummary: {
          starsEarned,
          earnedXp: finalEarnedXp,
          xpDeltaAwarded,
          previousBestXp,
          newBestXp,
          unlockedNextLevels: nextLevels,
        },
      };
    });

    // Cập nhật Redis BXH SAU KHI PostgreSQL commit; lỗi Redis không làm hủy giao dịch (lc-xp-leaderboard)
    if (txResult.completionSummary && txResult.completionSummary.xpDeltaAwarded > 0) {
      await this.leaderboardService.syncUserScoresSafe(user.userId);
    }

    return txResult;
  }

  async requestHint(
    user: AuthenticatedUser,
    sessionId: string,
  ): Promise<GameHintResponseDto> {
    const session = await this.loadOwnedSessionWithLevel(user.userId, sessionId);

    if (
      session.status === GameSessionStatus.IN_PROGRESS &&
      session.expiresAt.getTime() <= Date.now()
    ) {
      await this.prisma.gameSession.updateMany({
        where: { id: session.id, status: GameSessionStatus.IN_PROGRESS },
        data: { status: GameSessionStatus.EXPIRED, completedAt: new Date() },
      });
      throw new ConflictException({
        code: API_ERROR_CODES.SESSION_EXPIRED,
        message: "Phiên chơi đã hết hạn.",
      });
    }

    if (session.status !== GameSessionStatus.IN_PROGRESS) {
      throw new ConflictException({
        code: API_ERROR_CODES.SESSION_EXPIRED,
        message: "Chỉ có thể xem gợi ý khi phiên chơi đang diễn ra.",
      });
    }

    const currentStep = session.gameLevel.steps.find(
      (s) => s.stepOrder === session.currentStepOrder,
    );
    if (!currentStep || !currentStep.hintText) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Bước hiện tại không có gợi ý.",
      });
    }

    const updated = await this.prisma.gameSession.update({
      where: { id: session.id },
      data: {
        hintsUsed: { increment: 1 },
      },
      select: { hintsUsed: true },
    });

    return {
      sessionId: session.id,
      stepOrder: currentStep.stepOrder,
      hintText: currentStep.hintText,
      hintsUsed: updated.hintsUsed,
    };
  }

  async abandonSession(
    user: AuthenticatedUser,
    sessionId: string,
  ): Promise<{ sessionId: string; status: GameSessionStatus }> {
    const session = await this.prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true, status: true },
    });

    if (!session) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phiên chơi.",
      });
    }

    if (session.userId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền kết thúc phiên chơi của người khác.",
      });
    }

    if (session.status !== GameSessionStatus.IN_PROGRESS) {
      return { sessionId: session.id, status: session.status };
    }

    const updated = await this.prisma.gameSession.update({
      where: { id: session.id },
      data: {
        status: GameSessionStatus.ABANDONED,
        completedAt: new Date(),
      },
      select: { id: true, status: true },
    });

    return { sessionId: updated.id, status: updated.status };
  }

  async getSessionResult(
    user: AuthenticatedUser,
    sessionId: string,
  ): Promise<GameSessionResultDto> {
    const session = await this.loadOwnedSessionWithLevel(user.userId, sessionId);

    if (session.status === GameSessionStatus.IN_PROGRESS) {
      throw new ConflictException({
        code: API_ERROR_CODES.CONFLICT,
        message:
          "Phiên chơi vẫn đang diễn ra, chưa có bảng tổng kết cuối màn.",
      });
    }

    const [unlock, dependentLevels] = await Promise.all([
      this.prisma.userGameUnlock.findUnique({
        where: {
          userId_gameLevelId: {
            userId: user.userId,
            gameLevelId: session.gameLevelId,
          },
        },
      }),
      this.prisma.gameLevel.findMany({
        where: {
          prerequisiteLevelId: session.gameLevelId,
          status: GameLevelStatus.PUBLISHED,
        },
        orderBy: { unlockOrder: "asc" },
        select: { id: true, slug: true, title: true },
      }),
    ]);

    const endMs = (session.completedAt ?? new Date()).getTime();
    const durationSeconds = Math.max(
      1,
      Math.round((endMs - session.startedAt.getTime()) / 1000),
    );

    const orderedSteps = [...session.gameLevel.steps].sort(
      (a, b) => a.stepOrder - b.stepOrder,
    );
    const reviewSteps = orderedSteps.map((step) => {
      const stepAnswers = session.answers.filter(
        (a) => a.gameStepId === step.id,
      );
      const solved = stepAnswers.some((a) => a.isCorrect);
      const xpEarned = stepAnswers.reduce((acc, a) => acc + a.xpAwarded, 0);

      return {
        stepOrder: step.stepOrder,
        stepType: step.stepType,
        title: step.title,
        promptText: step.question?.promptText ?? null,
        explanationAfterAnswer:
          session.status === GameSessionStatus.COMPLETED || solved
            ? (step.question?.explanationAfterAnswer ?? null)
            : null,
        attempts: stepAnswers.length,
        solved,
        xpEarned,
      };
    });

    return {
      sessionId: session.id,
      gameLevelId: session.gameLevelId,
      levelSlug: session.gameLevel.slug,
      levelTitle: session.gameLevel.title,
      difficulty: session.gameLevel.difficulty,
      status: session.status,
      starsEarned: session.starsEarned,
      earnedXp: session.earnedXp,
      xpDeltaAwarded: session.totalXpAwarded,
      bestXp: unlock?.bestXp ?? session.earnedXp,
      bestStars: unlock?.bestStars ?? session.starsEarned,
      hintsUsed: session.hintsUsed,
      wrongAttemptsCount: session.wrongAttemptsCount,
      correctCount: session.correctCount,
      totalSteps: session.totalSteps,
      durationSeconds,
      startedAt: session.startedAt.toISOString(),
      completedAt: session.completedAt?.toISOString() ?? null,
      unlockedNextLevels:
        session.status === GameSessionStatus.COMPLETED ? dependentLevels : [],
      reviewSteps,
    };
  }

  private async loadOwnedSessionWithLevel(userId: string, sessionId: string) {
    const session = await this.prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: {
        answers: {
          orderBy: { answeredAt: "asc" },
        },
        gameLevel: {
          include: {
            experiment: {
              select: {
                chemicalEquation: true,
                safetyWarning: true,
              },
            },
            steps: {
              orderBy: { stepOrder: "asc" },
              include: {
                question: {
                  include: {
                    options: {
                      orderBy: { sortOrder: "asc" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!session) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phiên chơi.",
      });
    }

    if (session.userId !== userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền xem phiên chơi của người khác.",
      });
    }

    return session;
  }

  private gradeStepPayload(
    step: {
      stepType: GameStepType;
      question: {
        options: Array<{
          id: string;
          label: string;
          targetZone: string | null;
          isCorrect: boolean;
          feedbackText: string | null;
        }>;
      } | null;
    },
    payload: SubmitGameAnswerRequest["payload"],
  ): {
    isCorrect: boolean;
    selectedOptionId: string | null;
    feedbackText: string;
  } {
    if (step.stepType === GameStepType.VIDEO_INTRO) {
      if (!("acknowledged" in payload) || payload.acknowledged !== true) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Bước giới thiệu yêu cầu payload { acknowledged: true }.",
        });
      }
      return {
        isCorrect: true,
        selectedOptionId: null,
        feedbackText:
          "Đã xác nhận quy tắc an toàn, sẵn sàng vào phòng thí nghiệm!",
      };
    }

    if (!step.question || step.question.options.length === 0) {
      throw new InternalServerErrorException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Bước chơi chưa có câu hỏi hoặc phương án hợp lệ.",
      });
    }

    const optionById = new Map(step.question.options.map((o) => [o.id, o]));

    if (
      step.stepType === GameStepType.DRAG_DROP_REAGENT ||
      step.stepType === GameStepType.DRAG_DROP_APPARATUS
    ) {
      if (!("placements" in payload)) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message:
            "Bước kéo-thả yêu cầu payload { placements: [{ optionId, zone }] }.",
        });
      }

      const seenOptionIds = new Set<string>();
      for (const p of payload.placements) {
        if (!optionById.has(p.optionId)) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message: "Phương án gửi lên không thuộc câu hỏi của bước hiện tại.",
          });
        }
        if (seenOptionIds.has(p.optionId)) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message:
              "Không được đặt trùng cùng một hóa chất/dụng cụ nhiều lần.",
          });
        }
        seenOptionIds.add(p.optionId);
      }

      // Tập đúng gồm mọi option có isCorrect === true và targetZone khác null
      const expected = new Map<string, string>();
      for (const opt of step.question.options) {
        if (opt.isCorrect && opt.targetZone) {
          expected.set(opt.id, opt.targetZone);
        }
      }

      let wrongFeedback: string | null = null;
      let allMatch = payload.placements.length === expected.size;

      for (const p of payload.placements) {
        const expectedZone = expected.get(p.optionId);
        if (!expectedZone || expectedZone !== p.zone) {
          allMatch = false;
          const opt = optionById.get(p.optionId);
          if (!wrongFeedback && opt?.feedbackText) {
            wrongFeedback = opt.feedbackText;
          }
        }
      }

      if (allMatch) {
        return {
          isCorrect: true,
          selectedOptionId: payload.placements[0]?.optionId ?? null,
          feedbackText: "Tuyệt vời! Bạn đã đặt chính xác toàn bộ hóa chất/dụng cụ.",
        };
      }

      return {
        isCorrect: false,
        selectedOptionId: payload.placements[0]?.optionId ?? null,
        feedbackText:
          wrongFeedback ??
          "Vị trí hoặc lựa chọn hóa chất/dụng cụ chưa đúng (thiếu, thừa hoặc sai vùng). Hãy kiểm tra lại!",
      };
    }

    // MULTIPLE_CHOICE & PREDICT_PHENOMENON
    if (!("optionId" in payload)) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Bước trắc nghiệm yêu cầu payload { optionId }.",
      });
    }

    const chosen = optionById.get(payload.optionId);
    if (!chosen) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Phương án lựa chọn không thuộc câu hỏi của bước hiện tại.",
      });
    }

    return {
      isCorrect: chosen.isCorrect,
      selectedOptionId: chosen.id,
      feedbackText:
        chosen.feedbackText ??
        (chosen.isCorrect
          ? "Chính xác!"
          : "Chưa đúng, hãy xem lại hiện tượng và thử lại."),
    };
  }

  private async findDuplicateAnswerResult(
    sessionId: string,
    requestId: string,
  ): Promise<GameAnswerSubmissionResultDto | null> {
    return this.findDuplicateAnswerResultTx(this.prisma, sessionId, requestId);
  }

  private async findDuplicateAnswerResultTx(
    db: Prisma.TransactionClient | PrismaService,
    sessionId: string,
    requestId: string,
  ): Promise<GameAnswerSubmissionResultDto | null> {
    const existing = await db.gameSessionAnswer.findFirst({
      where: {
        gameSessionId: sessionId,
        clientRequestId: requestId,
      },
      include: {
        gameStep: {
          include: {
            question: true,
          },
        },
        selectedOption: true,
        gameSession: true,
      },
    });

    if (!existing) {
      return null;
    }

    const parsedScene = parseGameSceneConfig(existing.gameStep.sceneConfig);

    return {
      sessionId,
      stepId: existing.gameStepId,
      stepOrder: existing.gameStep.stepOrder,
      isCorrect: existing.isCorrect,
      attemptNumber: existing.attemptNumber,
      xpAwardedForStep: existing.xpAwarded,
      feedbackText:
        existing.selectedOption?.feedbackText ??
        (existing.isCorrect ? "Đã ghi nhận câu trả lời chính xác." : "Câu trả lời chưa đúng."),
      explanationAfterAnswer: existing.isCorrect
        ? (existing.gameStep.question?.explanationAfterAnswer ?? null)
        : null,
      visualStateAfter: existing.isCorrect
        ? (parsedScene.visualStateAfter ?? parsedScene.visualStateBefore)
        : null,
      sessionStatus: existing.gameSession.status,
      nextStepOrder: existing.gameSession.currentStepOrder,
      isDuplicateRequest: true,
      completionSummary:
        existing.gameSession.status === GameSessionStatus.COMPLETED &&
        existing.isCorrect
          ? {
              starsEarned: existing.gameSession.starsEarned,
              earnedXp: existing.gameSession.earnedXp,
              xpDeltaAwarded: existing.gameSession.totalXpAwarded,
              previousBestXp: Math.max(
                0,
                existing.gameSession.earnedXp -
                  existing.gameSession.totalXpAwarded,
              ),
              newBestXp: existing.gameSession.earnedXp,
              unlockedNextLevels: [],
            }
          : null,
    };
  }
}
