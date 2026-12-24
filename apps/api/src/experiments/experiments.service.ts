import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  ExperimentDetailDto,
  ExperimentListItemDto,
  ExperimentStepQuickCheckResultDto,
  ExperimentViewSummaryDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type ExperimentsListQuery,
  type RecordExperimentViewRequest,
  type SubmitQuickCheckRequest,
} from "@learnchemix/shared-validation";
import {
  ExperimentMediaType,
  ExperimentStatus,
  Prisma,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { parseQuickCheckQuestion } from "../lessons/lessons.mapper";
import { toGradeDto } from "../users/users.mapper";
import {
  toExperimentMediaPublicDto,
  toExperimentStepPublicDto,
  toExperimentViewSummaryDto,
} from "./experiments.mapper";

@Injectable()
export class ExperimentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublishedExperiments(
    user: AuthenticatedUser,
    query: ExperimentsListQuery,
  ): Promise<ApiSuccessResponse<ExperimentListItemDto[]>> {
    let matchedIds: string[] | undefined;

    if (query.search && query.search.trim().length > 0) {
      const pattern = `%${query.search.trim()}%`;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM experiments
        WHERE status = 'PUBLISHED'
          AND unaccent(lower(title || ' ' || description || ' ' || chemical_equation))
              LIKE unaccent(lower(${pattern}))
      `;
      matchedIds = rows.map((r) => r.id);
      if (matchedIds.length === 0) {
        return {
          data: [],
          meta: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
        };
      }
    }

    const where: Prisma.ExperimentWhereInput = {
      status: ExperimentStatus.PUBLISHED,
      ...(matchedIds ? { id: { in: matchedIds } } : {}),
      ...(query.gradeId ? { gradeId: query.gradeId } : {}),
      ...(query.gradeCode ? { grade: { code: query.gradeCode } } : {}),
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.mode ? { mode: query.mode } : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, items] = await Promise.all([
      this.prisma.experiment.count({ where }),
      this.prisma.experiment.findMany({
        where,
        include: {
          grade: true,
          topic: true,
          _count: { select: { steps: true } },
          media: {
            where: { mediaType: ExperimentMediaType.YOUTUBE_EMBED },
            select: { id: true },
            take: 1,
          },
          views: {
            where: { userId: user.userId },
            take: 1,
          },
        },
        orderBy: [{ grade: { sortOrder: "asc" } }, { createdAt: "desc" }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: items.map((exp) => ({
        id: exp.id,
        slug: exp.slug,
        title: exp.title,
        description: exp.description,
        chemicalEquation: exp.chemicalEquation,
        mode: exp.mode,
        safetyWarning: exp.safetyWarning,
        durationSeconds: exp.durationSeconds,
        grade: toGradeDto(exp.grade)!,
        topic: {
          id: exp.topic.id,
          slug: exp.topic.slug,
          title: exp.topic.title,
          moleculeIconCode: exp.topic.moleculeIconCode,
        },
        stepCount: exp._count.steps,
        hasYouTubeVideo: exp.media.length > 0,
        view: exp.views[0] ? toExperimentViewSummaryDto(exp.views[0]) : null,
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getPublishedExperimentDetail(
    user: AuthenticatedUser,
    slug: string,
  ): Promise<ExperimentDetailDto> {
    const exp = await this.prisma.experiment.findFirst({
      where: {
        slug,
        status: ExperimentStatus.PUBLISHED,
      },
      include: {
        grade: true,
        topic: true,
        steps: { orderBy: { stepOrder: "asc" } },
        media: { orderBy: { sortOrder: "asc" } },
        views: {
          where: { userId: user.userId },
          take: 1,
        },
      },
    });

    if (!exp) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm hoặc thí nghiệm chưa được xuất bản.",
      });
    }

    return {
      id: exp.id,
      slug: exp.slug,
      title: exp.title,
      description: exp.description,
      chemicalEquation: exp.chemicalEquation,
      mode: exp.mode,
      safetyWarning: exp.safetyWarning,
      durationSeconds: exp.durationSeconds,
      grade: toGradeDto(exp.grade)!,
      topic: {
        id: exp.topic.id,
        slug: exp.topic.slug,
        title: exp.topic.title,
      },
      steps: exp.steps.map(toExperimentStepPublicDto),
      media: exp.media.map(toExperimentMediaPublicDto),
      view: toExperimentViewSummaryDto(exp.views[0]),
    };
  }

  async submitStepQuickCheck(
    slug: string,
    stepId: string,
    input: SubmitQuickCheckRequest,
  ): Promise<ExperimentStepQuickCheckResultDto> {
    const exp = await this.prisma.experiment.findFirst({
      where: { slug, status: ExperimentStatus.PUBLISHED },
      include: {
        steps: {
          where: { id: stepId },
          select: { id: true, quickQuestionJson: true },
        },
      },
    });

    if (!exp) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm đã xuất bản.",
      });
    }

    const step = exp.steps[0];
    if (!step) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bước thí nghiệm tương ứng.",
      });
    }

    const question = parseQuickCheckQuestion(step.quickQuestionJson);
    if (!question) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Bước thí nghiệm này không có câu hỏi quan sát nhanh.",
      });
    }

    const chosen = question.options.find(
      (opt) => opt.key === input.selectedOptionKey,
    );
    if (!chosen) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Phương án đã chọn không hợp lệ.",
      });
    }

    return {
      stepId: step.id,
      selectedOptionKey: input.selectedOptionKey,
      isCorrect: chosen.isCorrect,
      explanation: question.explanation,
    };
  }

  async recordView(
    user: AuthenticatedUser,
    slug: string,
    input: RecordExperimentViewRequest,
  ): Promise<ExperimentViewSummaryDto> {
    const exp = await this.prisma.experiment.findFirst({
      where: { slug, status: ExperimentStatus.PUBLISHED },
      include: {
        steps: { select: { stepOrder: true } },
      },
    });

    if (!exp) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm đã xuất bản.",
      });
    }

    const maxStepOrder = exp.steps.reduce(
      (acc, cur) => Math.max(acc, cur.stepOrder),
      0,
    );
    if (maxStepOrder > 0 && input.lastStepOrder > maxStepOrder) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Thứ tự bước thí nghiệm vượt quá số bước thực tế.",
      });
    }

    const watchDelta = Math.max(0, input.watchSecondsDelta);
    const initialCompleted =
      maxStepOrder > 0 ? input.lastStepOrder >= maxStepOrder : watchDelta >= 30;
    const now = new Date();
    const newId = randomUUID();

    const rows = await this.prisma.$queryRaw<
      Array<{
        last_step_order: number;
        is_completed: boolean;
        watch_seconds: number;
        last_viewed_at: Date;
      }>
    >`
      INSERT INTO user_experiment_views (
        id,
        user_id,
        experiment_id,
        last_step_order,
        is_completed,
        watch_seconds,
        last_viewed_at
      )
      VALUES (
        ${newId}::uuid,
        ${user.userId}::uuid,
        ${exp.id}::uuid,
        ${input.lastStepOrder},
        ${initialCompleted},
        ${watchDelta},
        ${now}
      )
      ON CONFLICT (user_id, experiment_id) DO UPDATE SET
        last_step_order = GREATEST(user_experiment_views.last_step_order, EXCLUDED.last_step_order),
        watch_seconds = user_experiment_views.watch_seconds + EXCLUDED.watch_seconds,
        is_completed = (
          user_experiment_views.is_completed
          OR CASE
            WHEN ${maxStepOrder} > 0
              THEN GREATEST(user_experiment_views.last_step_order, EXCLUDED.last_step_order) >= ${maxStepOrder}
            ELSE (user_experiment_views.watch_seconds + EXCLUDED.watch_seconds) >= 30
          END
        ),
        last_viewed_at = EXCLUDED.last_viewed_at
      RETURNING last_step_order, is_completed, watch_seconds, last_viewed_at
    `;

    const saved = rows[0]!;
    return {
      lastStepOrder: saved.last_step_order,
      isCompleted: saved.is_completed,
      watchSeconds: saved.watch_seconds,
      lastViewedAt: new Date(saved.last_viewed_at).toISOString(),
    };
  }
}
