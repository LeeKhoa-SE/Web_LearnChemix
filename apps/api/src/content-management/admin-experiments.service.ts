import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdminExperimentDetailDto,
  AdminExperimentListItemDto,
  AdminExperimentMediaDto,
  AdminExperimentStepDto,
  ApiErrorDetail,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  checkChemicalEquation,
  extractYouTubeVideoId,
  normalizeYouTubeEmbedUrl,
  resolveVisualState,
  type AdminCreateExperimentMediaRequest,
  type AdminCreateExperimentRequest,
  type AdminExperimentsQuery,
  type AdminReplaceExperimentStepsRequest,
  type AdminUpdateExperimentRequest,
  type AdminUpdateExperimentStatusRequest,
} from "@learnchemix/shared-validation";
import {
  AdminAuditActionCode,
  ExperimentMediaType,
  ExperimentMode,
  ExperimentStatus,
  KnowledgeSourceType,
  Prisma,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import { CurriculumService } from "../curriculum/curriculum.service";
import { PrismaService } from "../database/database.module";
import { parseQuickCheckQuestion } from "../lessons/lessons.mapper";
import { toGradeDto } from "../users/users.mapper";

const MIN_SAFETY_WARNING_LENGTH = 15;

@Injectable()
export class AdminExperimentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly curriculumService: CurriculumService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async listExperiments(
    query: AdminExperimentsQuery,
  ): Promise<ApiSuccessResponse<AdminExperimentListItemDto[]>> {
    const where: Prisma.ExperimentWhereInput = {
      ...(query.gradeId ? { gradeId: query.gradeId } : {}),
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.mode ? { mode: query.mode } : {}),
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
    const [total, items] = await Promise.all([
      this.prisma.experiment.count({ where }),
      this.prisma.experiment.findMany({
        where,
        include: {
          grade: true,
          topic: true,
          author: { select: { displayName: true } },
          _count: { select: { steps: true, media: true } },
        },
        orderBy: { updatedAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: items.map((exp) => ({
        id: exp.id,
        slug: exp.slug,
        title: exp.title,
        chemicalEquation: exp.chemicalEquation,
        mode: exp.mode,
        status: exp.status,
        hasSafetyWarning: Boolean(
          exp.safetyWarning &&
            exp.safetyWarning.trim().length >= MIN_SAFETY_WARNING_LENGTH,
        ),
        durationSeconds: exp.durationSeconds,
        grade: toGradeDto(exp.grade)!,
        topic: {
          id: exp.topic.id,
          slug: exp.topic.slug,
          title: exp.topic.title,
        },
        authorDisplayName: exp.author.displayName,
        stepCount: exp._count.steps,
        mediaCount: exp._count.media,
        updatedAt: exp.updatedAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getExperimentDetail(
    experimentId: string,
  ): Promise<AdminExperimentDetailDto> {
    const exp = await this.prisma.experiment.findUnique({
      where: { id: experimentId },
      include: {
        grade: true,
        topic: true,
        author: { select: { displayName: true } },
        steps: { orderBy: { stepOrder: "asc" } },
        media: { orderBy: { sortOrder: "asc" } },
      },
    });

    if (!exp) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm.",
      });
    }

    const steps: AdminExperimentStepDto[] = exp.steps.map((s) => ({
      id: s.id,
      stepOrder: s.stepOrder,
      title: s.title,
      instruction: s.instruction,
      phenomenonNote: s.phenomenonNote,
      visualStateKey: s.visualStateKey,
      quickQuestionJson: parseQuickCheckQuestion(s.quickQuestionJson),
    }));

    const media: AdminExperimentMediaDto[] = exp.media.map((m) => ({
      id: m.id,
      mediaType: m.mediaType,
      title: m.title,
      url: m.url,
      channelName: m.channelName,
      durationSeconds: m.durationSeconds,
      sortOrder: m.sortOrder,
    }));

    return {
      id: exp.id,
      slug: exp.slug,
      title: exp.title,
      description: exp.description,
      chemicalEquation: exp.chemicalEquation,
      mode: exp.mode,
      status: exp.status,
      safetyWarning: exp.safetyWarning,
      hasSafetyWarning: Boolean(
        exp.safetyWarning &&
          exp.safetyWarning.trim().length >= MIN_SAFETY_WARNING_LENGTH,
      ),
      durationSeconds: exp.durationSeconds,
      grade: toGradeDto(exp.grade)!,
      topic: {
        id: exp.topic.id,
        slug: exp.topic.slug,
        title: exp.topic.title,
      },
      authorDisplayName: exp.author.displayName,
      stepCount: steps.length,
      mediaCount: media.length,
      updatedAt: exp.updatedAt.toISOString(),
      steps,
      media,
    };
  }

  async createExperiment(
    authorUserId: string,
    input: AdminCreateExperimentRequest,
  ): Promise<AdminExperimentDetailDto> {
    await this.curriculumService.ensureGradeExists(input.gradeId);
    const topic = await this.prisma.topic.findUnique({
      where: { id: input.topicId },
      select: { id: true },
    });
    if (!topic) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Chuyên đề được chọn không tồn tại.",
      });
    }

    try {
      const created = await this.prisma.experiment.create({
        data: {
          topicId: input.topicId,
          gradeId: input.gradeId,
          authorId: authorUserId,
          slug: input.slug,
          title: input.title,
          description: input.description,
          chemicalEquation: input.chemicalEquation,
          mode: input.mode,
          safetyWarning: input.safetyWarning ?? null,
          durationSeconds: input.durationSeconds,
          status: ExperimentStatus.DRAFT,
        },
        select: { id: true },
      });
      return this.getExperimentDetail(created.id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Slug thí nghiệm đã tồn tại.",
        });
      }
      throw error;
    }
  }

  async updateExperiment(
    experimentId: string,
    input: AdminUpdateExperimentRequest,
  ): Promise<AdminExperimentDetailDto> {
    const existing = await this.prisma.experiment.findUnique({
      where: { id: experimentId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm cần chỉnh sửa.",
      });
    }

    if (input.gradeId) {
      await this.curriculumService.ensureGradeExists(input.gradeId);
    }

    await this.prisma.experiment.update({
      where: { id: experimentId },
      data: {
        ...(input.topicId !== undefined ? { topicId: input.topicId } : {}),
        ...(input.gradeId !== undefined ? { gradeId: input.gradeId } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.chemicalEquation !== undefined
          ? { chemicalEquation: input.chemicalEquation }
          : {}),
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        ...(input.safetyWarning !== undefined
          ? { safetyWarning: input.safetyWarning }
          : {}),
        ...(input.durationSeconds !== undefined
          ? { durationSeconds: input.durationSeconds }
          : {}),
      },
    });

    return this.getExperimentDetail(experimentId);
  }

  async replaceSteps(
    experimentId: string,
    input: AdminReplaceExperimentStepsRequest,
  ): Promise<AdminExperimentDetailDto> {
    const existing = await this.prisma.experiment.findUnique({
      where: { id: experimentId },
      select: { id: true, status: true, mode: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm.",
      });
    }

    if (
      existing.status === ExperimentStatus.PUBLISHED &&
      (existing.mode === ExperimentMode.SIMULATION_2D ||
        existing.mode === ExperimentMode.HYBRID) &&
      input.steps.length === 0
    ) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Thí nghiệm 2D đã xuất bản phải có ít nhất 1 bước mô phỏng.",
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.experimentStep.deleteMany({ where: { experimentId } });
      for (const step of input.steps) {
        await tx.experimentStep.create({
          data: {
            experimentId,
            stepOrder: step.stepOrder,
            title: step.title,
            instruction: step.instruction,
            phenomenonNote: step.phenomenonNote,
            visualStateKey: step.visualStateKey,
            quickQuestionJson: step.quickQuestionJson
              ? (step.quickQuestionJson as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          },
        });
      }
    });

    return this.getExperimentDetail(experimentId);
  }

  async addMedia(
    experimentId: string,
    input: AdminCreateExperimentMediaRequest,
  ): Promise<AdminExperimentMediaDto> {
    const existing = await this.prisma.experiment.findUnique({
      where: { id: experimentId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm để gắn media.",
      });
    }

    const normalizedUrl =
      input.mediaType === ExperimentMediaType.YOUTUBE_EMBED
        ? normalizeYouTubeEmbedUrl(input.url)
        : input.url;

    if (!normalizedUrl) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Đường dẫn YouTube không hợp lệ.",
      });
    }

    const created = await this.prisma.experimentMedia.create({
      data: {
        experimentId,
        mediaType: input.mediaType,
        title: input.title,
        url: normalizedUrl,
        channelName: input.channelName ?? null,
        durationSeconds: input.durationSeconds ?? null,
        sortOrder: input.sortOrder,
      },
    });

    return {
      id: created.id,
      mediaType: created.mediaType,
      title: created.title,
      url: created.url,
      channelName: created.channelName,
      durationSeconds: created.durationSeconds,
      sortOrder: created.sortOrder,
    };
  }

  async deleteMedia(
    experimentId: string,
    mediaId: string,
  ): Promise<{ deleted: true; mediaId: string }> {
    const existing = await this.prisma.experimentMedia.findFirst({
      where: { id: mediaId, experimentId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy media thuộc thí nghiệm này.",
      });
    }

    await this.prisma.experimentMedia.delete({ where: { id: mediaId } });
    return { deleted: true, mediaId };
  }

  /**
   * Cổng kiểm duyệt vòng đời thí nghiệm:
   * - BẮT BUỘC có safety_warning (>= 15 ký tự) mới được PUBLISH (01-bao-mat-va-tre-em.md).
   * - BẮT BUỘC phương trình cân bằng (checkChemicalEquation).
   * - Chế độ 2D/HYBRID bắt buộc có >= 1 bước với visual_state_key hợp lệ trong VISUAL_STATE_REGISTRY.
   * - Chế độ YOUTUBE_REAL/HYBRID bắt buộc có >= 1 video YouTube hợp lệ.
   * - Publish/Archive ghi admin_audit_logs & đồng bộ/gỡ knowledge_chunks trong cùng transaction.
   */
  async updateStatus(
    adminUserId: string,
    experimentId: string,
    input: AdminUpdateExperimentStatusRequest,
    ipAddress?: string,
  ): Promise<AdminExperimentDetailDto> {
    const exp = await this.prisma.experiment.findUnique({
      where: { id: experimentId },
      include: {
        steps: { orderBy: { stepOrder: "asc" } },
        media: { orderBy: { sortOrder: "asc" } },
      },
    });

    if (!exp) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy thí nghiệm.",
      });
    }

    if (input.status === ExperimentStatus.PUBLISHED) {
      const details: ApiErrorDetail[] = [];

      if (
        !exp.safetyWarning ||
        exp.safetyWarning.trim().length < MIN_SAFETY_WARNING_LENGTH
      ) {
        details.push({
          field: "safetyWarning",
          issue:
            "Thí nghiệm bắt buộc có cảnh báo an toàn (safety_warning tối thiểu 15 ký tự) trước khi xuất bản.",
        });
      }

      const eqResult = checkChemicalEquation(exp.chemicalEquation);
      if (!eqResult.balanced) {
        details.push({
          field: "chemicalEquation",
          issue: eqResult.parseError
            ? `Phương trình lỗi cú pháp: ${eqResult.parseError}`
            : `Phương trình "${exp.chemicalEquation}" chưa cân bằng nguyên tố hoặc điện tích.`,
        });
      }

      if (
        exp.mode === ExperimentMode.SIMULATION_2D ||
        exp.mode === ExperimentMode.HYBRID
      ) {
        if (exp.steps.length === 0) {
          details.push({
            field: "steps",
            issue:
              "Thí nghiệm chế độ 2D/HYBRID bắt buộc có ít nhất 1 bước quan sát.",
          });
        }
        for (const step of exp.steps) {
          if (!resolveVisualState(step.visualStateKey)) {
            details.push({
              field: `steps[${step.stepOrder}].visualStateKey`,
              issue: `Mã trạng thái 2D "${step.visualStateKey}" không tồn tại trong bảng ánh xạ hợp lệ.`,
            });
          }
        }
      }

      if (
        exp.mode === ExperimentMode.YOUTUBE_REAL ||
        exp.mode === ExperimentMode.HYBRID
      ) {
        const validYouTube = exp.media.some(
          (m) =>
            m.mediaType === ExperimentMediaType.YOUTUBE_EMBED &&
            Boolean(extractYouTubeVideoId(m.url)),
        );
        if (!validYouTube) {
          details.push({
            field: "media",
            issue:
              "Thí nghiệm chế độ YOUTUBE_REAL/HYBRID bắt buộc có ít nhất 1 video YouTube hợp lệ.",
          });
        }
      }

      if (details.length > 0) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message:
            "Không thể xuất bản thí nghiệm vì chưa đạt điều kiện an toàn và chuẩn Hóa học.",
          details,
        });
      }
    }

    const previousStatus = exp.status;

    await this.prisma.$transaction(async (tx) => {
      await tx.experiment.update({
        where: { id: experimentId },
        data: { status: input.status },
      });

      if (input.status === ExperimentStatus.PUBLISHED) {
        const stepsText = exp.steps
          .map((s) => `${s.title}: ${s.phenomenonNote}`)
          .join("\n");
        await tx.knowledgeChunk.upsert({
          where: {
            sourceType_sourceId: {
              sourceType: KnowledgeSourceType.EXPERIMENT,
              sourceId: exp.id,
            },
          },
          update: {
            gradeId: exp.gradeId,
            title: exp.title,
            chunkText: `${exp.description}\nPhương trình: ${exp.chemicalEquation}\nAn toàn: ${exp.safetyWarning ?? ""}\n${stepsText}`,
            isApproved: true,
          },
          create: {
            sourceType: KnowledgeSourceType.EXPERIMENT,
            sourceId: exp.id,
            gradeId: exp.gradeId,
            title: exp.title,
            chunkText: `${exp.description}\nPhương trình: ${exp.chemicalEquation}\nAn toàn: ${exp.safetyWarning ?? ""}\n${stepsText}`,
            isApproved: true,
          },
        });

        await this.auditLogService.record(
          {
            adminUserId,
            actionCode: AdminAuditActionCode.PUBLISH_EXPERIMENT,
            entityType: "EXPERIMENT",
            entityId: exp.id,
            beforeSnapshot: { status: previousStatus, slug: exp.slug },
            afterSnapshot: {
              status: input.status,
              slug: exp.slug,
              reason: input.reason ?? "Xuất bản thí nghiệm đã kiểm duyệt an toàn",
            },
            ipAddress: ipAddress ?? null,
          },
          tx,
        );
      } else {
        await tx.knowledgeChunk.deleteMany({
          where: {
            sourceType: KnowledgeSourceType.EXPERIMENT,
            sourceId: exp.id,
          },
        });

        if (
          previousStatus === ExperimentStatus.PUBLISHED ||
          input.status === ExperimentStatus.ARCHIVED
        ) {
          await this.auditLogService.record(
            {
              adminUserId,
              actionCode: AdminAuditActionCode.ARCHIVE_EXPERIMENT,
              entityType: "EXPERIMENT",
              entityId: exp.id,
              beforeSnapshot: { status: previousStatus, slug: exp.slug },
              afterSnapshot: {
                status: input.status,
                slug: exp.slug,
                reason: input.reason ?? "Gỡ xuất bản / lưu trữ thí nghiệm",
              },
              ipAddress: ipAddress ?? null,
            },
            tx,
          );
        }
      }
    });

    return this.getExperimentDetail(experimentId);
  }
}
