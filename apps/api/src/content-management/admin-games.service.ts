import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdminGameLevelDetailDto,
  AdminGameLevelListItemDto,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type AdminCreateGameLevelRequest,
  type AdminGameLevelsQuery,
  type AdminReplaceGameStepsRequest,
  type AdminUpdateGameLevelRequest,
  type AdminUpdateGameLevelStatusRequest,
} from "@learnchemix/shared-validation";
import {
  AdminAuditActionCode,
  GameLevelStatus,
  GameStepType,
  Prisma,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { parseGameSceneConfig } from "../games/games.mapper";

@Injectable()
export class AdminGamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async listLevels(
    query: AdminGameLevelsQuery,
  ): Promise<ApiSuccessResponse<AdminGameLevelListItemDto[]>> {
    const where: Prisma.GameLevelWhereInput = {
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { slug: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, levels] = await Promise.all([
      this.prisma.gameLevel.count({ where }),
      this.prisma.gameLevel.findMany({
        where,
        orderBy: [{ unlockOrder: "asc" }, { updatedAt: "desc" }],
        skip,
        take: query.limit,
        include: {
          topic: { include: { grade: true } },
          author: { select: { displayName: true } },
          _count: { select: { steps: true } },
        },
      }),
    ]);

    const data: AdminGameLevelListItemDto[] = levels.map((lvl) => ({
      id: lvl.id,
      slug: lvl.slug,
      title: lvl.title,
      difficulty: lvl.difficulty,
      unlockOrder: lvl.unlockOrder,
      baseXp: lvl.baseXp,
      timeLimitSeconds: lvl.timeLimitSeconds,
      status: lvl.status,
      aiLockEnforced: true,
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
      authorDisplayName: lvl.author.displayName,
      stepCount: lvl._count.steps,
      updatedAt: lvl.updatedAt.toISOString(),
    }));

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

  async getLevelDetail(levelId: string): Promise<AdminGameLevelDetailDto> {
    const lvl = await this.prisma.gameLevel.findUnique({
      where: { id: levelId },
      include: {
        topic: { include: { grade: true } },
        author: { select: { displayName: true } },
        steps: {
          orderBy: { stepOrder: "asc" },
          include: {
            question: {
              include: {
                options: { orderBy: { sortOrder: "asc" } },
              },
            },
          },
        },
      },
    });

    if (!lvl) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy màn chơi.",
      });
    }

    return {
      id: lvl.id,
      slug: lvl.slug,
      title: lvl.title,
      description: lvl.description,
      difficulty: lvl.difficulty,
      unlockOrder: lvl.unlockOrder,
      baseXp: lvl.baseXp,
      timeLimitSeconds: lvl.timeLimitSeconds,
      status: lvl.status,
      aiLockEnforced: true,
      experimentId: lvl.experimentId,
      prerequisiteLevelId: lvl.prerequisiteLevelId,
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
      authorDisplayName: lvl.author.displayName,
      stepCount: lvl.steps.length,
      updatedAt: lvl.updatedAt.toISOString(),
      steps: lvl.steps.map((st) => ({
        id: st.id,
        stepOrder: st.stepOrder,
        stepType: st.stepType,
        title: st.title,
        instruction: st.instruction,
        hintText: st.hintText,
        sceneConfig:
          st.sceneConfig && typeof st.sceneConfig === "object"
            ? (st.sceneConfig as Record<string, unknown>)
            : {},
        stepXp: st.stepXp,
        question: st.question
          ? {
              id: st.question.id,
              promptText: st.question.promptText,
              explanationAfterAnswer: st.question.explanationAfterAnswer,
              pointsXp: st.question.pointsXp,
              options: st.question.options.map((o) => ({
                id: o.id,
                optionKey: o.optionKey,
                label: o.label,
                chemicalFormula: o.chemicalFormula,
                targetZone: o.targetZone,
                isCorrect: o.isCorrect,
                feedbackText: o.feedbackText,
                sortOrder: o.sortOrder,
              })),
            }
          : null,
      })),
    };
  }

  async createLevel(
    actor: AuthenticatedUser,
    body: AdminCreateGameLevelRequest,
  ): Promise<AdminGameLevelDetailDto> {
    const topic = await this.prisma.topic.findUnique({
      where: { id: body.topicId },
      select: { id: true },
    });
    if (!topic) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Chuyên đề không tồn tại.",
      });
    }

    if (body.experimentId) {
      const exp = await this.prisma.experiment.findUnique({
        where: { id: body.experimentId },
        select: { id: true },
      });
      if (!exp) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Thí nghiệm liên kết không tồn tại.",
        });
      }
    }

    if (body.prerequisiteLevelId) {
      const pre = await this.prisma.gameLevel.findUnique({
        where: { id: body.prerequisiteLevelId },
        select: { id: true },
      });
      if (!pre) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Màn chơi điều kiện trước không tồn tại.",
        });
      }
    }

    try {
      const created = await this.prisma.gameLevel.create({
        data: {
          topicId: body.topicId,
          experimentId: body.experimentId ?? null,
          authorId: actor.userId,
          slug: body.slug,
          title: body.title,
          description: body.description,
          difficulty: body.difficulty,
          unlockOrder: body.unlockOrder,
          prerequisiteLevelId: body.prerequisiteLevelId ?? null,
          baseXp: body.baseXp,
          timeLimitSeconds: body.timeLimitSeconds ?? null,
          status: GameLevelStatus.DRAFT,
        },
        select: { id: true },
      });
      return this.getLevelDetail(created.id);
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: `Slug màn chơi "${body.slug}" đã tồn tại.`,
        });
      }
      throw error;
    }
  }

  async updateLevel(
    levelId: string,
    body: AdminUpdateGameLevelRequest,
  ): Promise<AdminGameLevelDetailDto> {
    const existing = await this.prisma.gameLevel.findUnique({
      where: { id: levelId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy màn chơi.",
      });
    }

    if (body.prerequisiteLevelId && body.prerequisiteLevelId === levelId) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Màn chơi không thể chọn chính nó làm màn điều kiện trước.",
      });
    }

    await this.prisma.gameLevel.update({
      where: { id: levelId },
      data: {
        ...(body.topicId !== undefined ? { topicId: body.topicId } : {}),
        ...(body.experimentId !== undefined
          ? { experimentId: body.experimentId }
          : {}),
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined
          ? { description: body.description }
          : {}),
        ...(body.difficulty !== undefined
          ? { difficulty: body.difficulty }
          : {}),
        ...(body.unlockOrder !== undefined
          ? { unlockOrder: body.unlockOrder }
          : {}),
        ...(body.prerequisiteLevelId !== undefined
          ? { prerequisiteLevelId: body.prerequisiteLevelId }
          : {}),
        ...(body.baseXp !== undefined ? { baseXp: body.baseXp } : {}),
        ...(body.timeLimitSeconds !== undefined
          ? { timeLimitSeconds: body.timeLimitSeconds }
          : {}),
      },
    });

    return this.getLevelDetail(levelId);
  }

  async replaceSteps(
    levelId: string,
    body: AdminReplaceGameStepsRequest,
  ): Promise<AdminGameLevelDetailDto> {
    const level = await this.prisma.gameLevel.findUnique({
      where: { id: levelId },
      include: { _count: { select: { sessions: true } } },
    });
    if (!level) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy màn chơi.",
      });
    }

    if (level._count.sessions > 0) {
      throw new ConflictException({
        code: API_ERROR_CODES.CONFLICT,
        message:
          "Màn chơi đã phát sinh phiên chơi thực tế; không thể xóa/thay toàn bộ bước làm hỏng lịch sử đáp án. Hãy tạo màn chơi mới hoặc lưu trữ màn cũ.",
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.gameStep.deleteMany({ where: { gameLevelId: levelId } });

      for (const st of body.steps) {
        const createdStep = await tx.gameStep.create({
          data: {
            gameLevelId: levelId,
            stepOrder: st.stepOrder,
            stepType: st.stepType,
            title: st.title,
            instruction: st.instruction,
            hintText: st.hintText ?? null,
            sceneConfig: st.sceneConfig as Prisma.InputJsonValue,
            stepXp: st.stepType === GameStepType.VIDEO_INTRO ? 0 : st.stepXp,
          },
          select: { id: true },
        });

        if (st.question && st.stepType !== GameStepType.VIDEO_INTRO) {
          const createdQ = await tx.gameQuestion.create({
            data: {
              gameStepId: createdStep.id,
              promptText: st.question.promptText,
              explanationAfterAnswer: st.question.explanationAfterAnswer,
              pointsXp: st.question.pointsXp,
            },
            select: { id: true },
          });

          await tx.gameQuestionOption.createMany({
            data: st.question.options.map((opt) => ({
              gameQuestionId: createdQ.id,
              optionKey: opt.optionKey,
              label: opt.label,
              chemicalFormula: opt.chemicalFormula ?? null,
              targetZone: opt.targetZone ?? null,
              isCorrect: opt.isCorrect,
              feedbackText: opt.feedbackText ?? null,
              sortOrder: opt.sortOrder,
            })),
          });
        }
      }
    });

    return this.getLevelDetail(levelId);
  }

  async updateStatus(
    actor: AuthenticatedUser,
    levelId: string,
    body: AdminUpdateGameLevelStatusRequest,
    ipAddress?: string,
  ): Promise<AdminGameLevelDetailDto> {
    const level = await this.prisma.gameLevel.findUnique({
      where: { id: levelId },
      include: {
        steps: {
          orderBy: { stepOrder: "asc" },
          include: {
            question: { include: { options: true } },
          },
        },
      },
    });

    if (!level) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy màn chơi.",
      });
    }

    if (body.status === GameLevelStatus.PUBLISHED) {
      this.assertPublishable(level);
    }

    await this.prisma.gameLevel.update({
      where: { id: levelId },
      data: { status: body.status },
    });

    if (
      body.status === GameLevelStatus.PUBLISHED ||
      body.status === GameLevelStatus.ARCHIVED
    ) {
      await this.auditLogService.record({
        adminUserId: actor.userId,
        actionCode:
          body.status === GameLevelStatus.PUBLISHED
            ? AdminAuditActionCode.PUBLISH_GAME_LEVEL
            : AdminAuditActionCode.ARCHIVE_GAME_LEVEL,
        entityType: "game_level",
        entityId: level.id,
        beforeSnapshot: { status: level.status, slug: level.slug },
        afterSnapshot: {
          status: body.status,
          slug: level.slug,
          reason: body.reason ?? null,
        },
        ipAddress,
      });
    }

    return this.getLevelDetail(levelId);
  }

  private assertPublishable(level: {
    steps: Array<{
      stepOrder: number;
      stepType: GameStepType;
      sceneConfig: unknown;
      question: {
        options: Array<{
          optionKey: string;
          targetZone: string | null;
          isCorrect: boolean;
        }>;
      } | null;
    }>;
  }): void {
    const errors: string[] = [];

    if (level.steps.length === 0) {
      errors.push("Màn chơi phải có ít nhất 1 bước kịch bản trước khi xuất bản.");
    }

    for (const st of level.steps) {
      if (st.stepType === GameStepType.VIDEO_INTRO) {
        continue;
      }

      if (!st.question || st.question.options.length < 2) {
        errors.push(
          `Bước ${st.stepOrder} (${st.stepType}) bắt buộc có câu hỏi và tối thiểu 2 phương án.`,
        );
        continue;
      }

      const correctOptions = st.question.options.filter((o) => o.isCorrect);
      if (
        st.stepType === GameStepType.MULTIPLE_CHOICE ||
        st.stepType === GameStepType.PREDICT_PHENOMENON
      ) {
        if (correctOptions.length !== 1) {
          errors.push(
            `Bước ${st.stepOrder} (${st.stepType}) phải có đúng 1 đáp án đúng (hiện có ${correctOptions.length}).`,
          );
        }
      } else {
        // DRAG_DROP_REAGENT / DRAG_DROP_APPARATUS
        const scene = parseGameSceneConfig(st.sceneConfig);
        const zoneIds = new Set((scene.zones ?? []).map((z) => z.id));
        if (zoneIds.size === 0) {
          errors.push(
            `Bước ${st.stepOrder} (${st.stepType}) thiếu danh sách vùng thả (zones) trong sceneConfig.`,
          );
        }
        if (correctOptions.length === 0) {
          errors.push(
            `Bước ${st.stepOrder} (${st.stepType}) phải có ít nhất 1 phương án đúng có targetZone.`,
          );
        }
        for (const opt of correctOptions) {
          if (!opt.targetZone || !zoneIds.has(opt.targetZone)) {
            errors.push(
              `Bước ${st.stepOrder}: phương án đúng "${opt.optionKey}" có targetZone không khớp vùng thả trong sceneConfig.`,
            );
          }
        }
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: `Không thể xuất bản màn chơi: ${errors.join(" ")}`,
      });
    }
  }
}
