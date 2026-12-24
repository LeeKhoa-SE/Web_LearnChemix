import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdminLessonDetailDto,
  AdminLessonListItemDto,
  AdminLessonResourceDto,
  AdminLessonSectionDto,
  ApiErrorDetail,
  ApiSuccessResponse,
  TopicDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  checkChemicalEquation,
  extractYouTubeVideoId,
  normalizeYouTubeEmbedUrl,
  type AdminCreateLessonRequest,
  type AdminCreateLessonResourceRequest,
  type AdminCreateTopicRequest,
  type AdminLessonsQuery,
  type AdminReplaceLessonSectionsRequest,
  type AdminUpdateLessonRequest,
  type AdminUpdateLessonStatusRequest,
  type AdminUpdateTopicRequest,
} from "@learnchemix/shared-validation";
import {
  AdminAuditActionCode,
  KnowledgeSourceType,
  LessonResourceType,
  LessonStatus,
  Prisma,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import { CurriculumService } from "../curriculum/curriculum.service";
import { PrismaService } from "../database/database.module";
import {
  parseChemicalEquations,
  parseLearningObjectives,
  parseQuickCheckQuestion,
} from "../lessons/lessons.mapper";
import { toGradeDto } from "../users/users.mapper";

@Injectable()
export class ContentManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly curriculumService: CurriculumService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async listTopics(): Promise<TopicDto[]> {
    const topics = await this.prisma.topic.findMany({
      include: {
        grade: true,
        _count: {
          select: {
            lessons: { where: { status: LessonStatus.PUBLISHED } },
          },
        },
      },
      orderBy: [{ grade: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    });

    return topics.map((topic) => ({
      id: topic.id,
      gradeId: topic.gradeId,
      gradeCode: topic.grade.code,
      gradeName: topic.grade.name,
      slug: topic.slug,
      title: topic.title,
      description: topic.description,
      moleculeIconCode: topic.moleculeIconCode,
      sortOrder: topic.sortOrder,
      isActive: topic.isActive,
      publishedLessonCount: topic._count.lessons,
    }));
  }

  async createTopic(input: AdminCreateTopicRequest): Promise<TopicDto> {
    await this.curriculumService.ensureGradeExists(input.gradeId);

    try {
      const created = await this.prisma.topic.create({
        data: {
          gradeId: input.gradeId,
          slug: input.slug,
          title: input.title,
          description: input.description ?? null,
          moleculeIconCode: input.moleculeIconCode ?? null,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        },
        include: { grade: true },
      });

      return {
        id: created.id,
        gradeId: created.gradeId,
        gradeCode: created.grade.code,
        gradeName: created.grade.name,
        slug: created.slug,
        title: created.title,
        description: created.description,
        moleculeIconCode: created.moleculeIconCode,
        sortOrder: created.sortOrder,
        isActive: created.isActive,
        publishedLessonCount: 0,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Slug chuyên đề đã tồn tại.",
        });
      }
      throw error;
    }
  }

  async updateTopic(
    topicId: string,
    input: AdminUpdateTopicRequest,
  ): Promise<TopicDto> {
    const existing = await this.prisma.topic.findUnique({
      where: { id: topicId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy chuyên đề cần chỉnh sửa.",
      });
    }

    const updated = await this.prisma.topic.update({
      where: { id: topicId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.moleculeIconCode !== undefined
          ? { moleculeIconCode: input.moleculeIconCode }
          : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: {
        grade: true,
        _count: {
          select: {
            lessons: { where: { status: LessonStatus.PUBLISHED } },
          },
        },
      },
    });

    return {
      id: updated.id,
      gradeId: updated.gradeId,
      gradeCode: updated.grade.code,
      gradeName: updated.grade.name,
      slug: updated.slug,
      title: updated.title,
      description: updated.description,
      moleculeIconCode: updated.moleculeIconCode,
      sortOrder: updated.sortOrder,
      isActive: updated.isActive,
      publishedLessonCount: updated._count.lessons,
    };
  }

  async listLessons(
    query: AdminLessonsQuery,
  ): Promise<ApiSuccessResponse<AdminLessonListItemDto[]>> {
    const where: Prisma.LessonWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.gradeId ? { topic: { gradeId: query.gradeId } } : {}),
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
    const [total, lessons] = await Promise.all([
      this.prisma.lesson.count({ where }),
      this.prisma.lesson.findMany({
        where,
        include: {
          topic: { include: { grade: true } },
          author: { select: { displayName: true } },
          _count: {
            select: { sections: true, resources: true },
          },
        },
        orderBy: { updatedAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: lessons.map((lesson) => ({
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        status: lesson.status,
        estimatedMinutes: lesson.estimatedMinutes,
        xpReward: lesson.xpReward,
        grade: toGradeDto(lesson.topic.grade)!,
        topic: {
          id: lesson.topic.id,
          slug: lesson.topic.slug,
          title: lesson.topic.title,
        },
        authorDisplayName: lesson.author.displayName,
        sectionCount: lesson._count.sections,
        resourceCount: lesson._count.resources,
        publishedAt: lesson.publishedAt
          ? lesson.publishedAt.toISOString()
          : null,
        updatedAt: lesson.updatedAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getLessonDetail(lessonId: string): Promise<AdminLessonDetailDto> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: { include: { grade: true } },
        author: { select: { displayName: true } },
        sections: { orderBy: { orderIndex: "asc" } },
        resources: { orderBy: { sortOrder: "asc" } },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học.",
      });
    }

    const sections: AdminLessonSectionDto[] = lesson.sections.map((sec) => ({
      id: sec.id,
      orderIndex: sec.orderIndex,
      title: sec.title,
      contentMarkdown: sec.contentMarkdown,
      chemicalEquations: parseChemicalEquations(sec.chemicalEquations),
      quickTip: sec.quickTip,
      quickCheckQuestion: parseQuickCheckQuestion(sec.quickCheckQuestion),
    }));

    const resources: AdminLessonResourceDto[] = lesson.resources.map((res) => ({
      id: res.id,
      resourceType: res.resourceType,
      accessTier: res.accessTier,
      audience: res.audience,
      title: res.title,
      storageKey: res.storageKey,
      externalUrl: res.externalUrl,
      fileSizeBytes: res.fileSizeBytes,
      pageCount: res.pageCount,
      durationSeconds: res.durationSeconds,
      providerChannel: res.providerChannel,
      downloadCount: res.downloadCount,
      sortOrder: res.sortOrder,
    }));

    return {
      id: lesson.id,
      slug: lesson.slug,
      title: lesson.title,
      summary: lesson.summary,
      learningObjectives: parseLearningObjectives(lesson.learningObjectives),
      status: lesson.status,
      estimatedMinutes: lesson.estimatedMinutes,
      xpReward: lesson.xpReward,
      grade: toGradeDto(lesson.topic.grade)!,
      topic: {
        id: lesson.topic.id,
        slug: lesson.topic.slug,
        title: lesson.topic.title,
      },
      authorDisplayName: lesson.author.displayName,
      sectionCount: sections.length,
      resourceCount: resources.length,
      publishedAt: lesson.publishedAt ? lesson.publishedAt.toISOString() : null,
      updatedAt: lesson.updatedAt.toISOString(),
      sections,
      resources,
    };
  }

  async createLesson(
    authorUserId: string,
    input: AdminCreateLessonRequest,
  ): Promise<AdminLessonDetailDto> {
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
      const created = await this.prisma.lesson.create({
        data: {
          topicId: input.topicId,
          slug: input.slug,
          title: input.title,
          summary: input.summary,
          learningObjectives: input.learningObjectives,
          estimatedMinutes: input.estimatedMinutes,
          xpReward: input.xpReward,
          status: LessonStatus.DRAFT,
          authorId: authorUserId,
        },
        select: { id: true },
      });
      return this.getLessonDetail(created.id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Slug bài học đã tồn tại.",
        });
      }
      throw error;
    }
  }

  async updateLesson(
    lessonId: string,
    input: AdminUpdateLessonRequest,
  ): Promise<AdminLessonDetailDto> {
    const existing = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học cần cập nhật.",
      });
    }

    if (input.topicId) {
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
    }

    await this.prisma.lesson.update({
      where: { id: lessonId },
      data: {
        ...(input.topicId !== undefined ? { topicId: input.topicId } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.learningObjectives !== undefined
          ? { learningObjectives: input.learningObjectives }
          : {}),
        ...(input.estimatedMinutes !== undefined
          ? { estimatedMinutes: input.estimatedMinutes }
          : {}),
        ...(input.xpReward !== undefined ? { xpReward: input.xpReward } : {}),
      },
    });

    return this.getLessonDetail(lessonId);
  }

  async replaceLessonSections(
    lessonId: string,
    input: AdminReplaceLessonSectionsRequest,
  ): Promise<AdminLessonDetailDto> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: { select: { gradeId: true } },
        sections: { select: { id: true } },
      },
    });
    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học.",
      });
    }

    // Nếu bài đang PUBLISHED, chặn lưu nếu rỗng mục hoặc phương trình mất cân bằng
    if (lesson.status === LessonStatus.PUBLISHED) {
      const details = this.validateSectionsEquations(input.sections);
      if (input.sections.length === 0) {
        details.push({
          field: "sections",
          issue: "Bài học đã xuất bản bắt buộc có ít nhất 1 mục nội dung.",
        });
      }
      if (details.length > 0) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Nội dung bài học đã xuất bản chưa đạt chuẩn kiểm duyệt.",
          details,
        });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const oldSectionIds = lesson.sections.map((s) => s.id);
      if (oldSectionIds.length > 0) {
        await tx.knowledgeChunk.deleteMany({
          where: {
            sourceType: KnowledgeSourceType.LESSON_SECTION,
            sourceId: { in: oldSectionIds },
          },
        });
        await tx.lessonSection.deleteMany({
          where: { lessonId },
        });
      }

      const createdSections: Array<{
        id: string;
        title: string;
        contentMarkdown: string;
        quickTip: string | null;
      }> = [];

      for (const sec of input.sections) {
        const created = await tx.lessonSection.create({
          data: {
            lessonId,
            orderIndex: sec.orderIndex,
            title: sec.title,
            contentMarkdown: sec.contentMarkdown,
            chemicalEquations: sec.chemicalEquations,
            quickTip: sec.quickTip ?? null,
            quickCheckQuestion: sec.quickCheckQuestion
              ? (sec.quickCheckQuestion as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          },
          select: {
            id: true,
            title: true,
            contentMarkdown: true,
            quickTip: true,
          },
        });
        createdSections.push(created);
      }

      if (lesson.status === LessonStatus.PUBLISHED) {
        for (const sec of createdSections) {
          await tx.knowledgeChunk.create({
            data: {
              sourceType: KnowledgeSourceType.LESSON_SECTION,
              sourceId: sec.id,
              gradeId: lesson.topic.gradeId,
              title: `${lesson.title} — ${sec.title}`,
              chunkText: `${sec.contentMarkdown}\n${sec.quickTip ?? ""}`,
              isApproved: true,
            },
          });
        }
      }
    });

    return this.getLessonDetail(lessonId);
  }

  async addLessonResource(
    lessonId: string,
    input: AdminCreateLessonResourceRequest,
  ): Promise<AdminLessonResourceDto> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { id: true },
    });
    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học để đính kèm tài liệu.",
      });
    }

    const normalizedExternalUrl =
      input.resourceType === LessonResourceType.YOUTUBE_VIDEO && input.externalUrl
        ? normalizeYouTubeEmbedUrl(input.externalUrl)
        : input.externalUrl ?? null;

    if (
      input.resourceType === LessonResourceType.YOUTUBE_VIDEO &&
      !normalizedExternalUrl
    ) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Đường dẫn YouTube không hợp lệ.",
      });
    }

    const created = await this.prisma.lessonResource.create({
      data: {
        lessonId,
        resourceType: input.resourceType,
        accessTier: input.accessTier,
        audience: input.audience,
        title: input.title,
        storageKey:
          input.resourceType === LessonResourceType.YOUTUBE_VIDEO ||
          input.resourceType === LessonResourceType.EXTERNAL_LINK
            ? null
            : (input.storageKey ?? null),
        externalUrl: normalizedExternalUrl,
        fileSizeBytes: input.fileSizeBytes ?? null,
        pageCount: input.pageCount ?? null,
        durationSeconds: input.durationSeconds ?? null,
        providerChannel: input.providerChannel ?? null,
        sortOrder: input.sortOrder,
      },
    });

    return {
      id: created.id,
      resourceType: created.resourceType,
      accessTier: created.accessTier,
      audience: created.audience,
      title: created.title,
      storageKey: created.storageKey,
      externalUrl: created.externalUrl,
      fileSizeBytes: created.fileSizeBytes,
      pageCount: created.pageCount,
      durationSeconds: created.durationSeconds,
      providerChannel: created.providerChannel,
      downloadCount: created.downloadCount,
      sortOrder: created.sortOrder,
    };
  }

  async deleteLessonResource(
    lessonId: string,
    resourceId: string,
  ): Promise<{ deleted: true; resourceId: string }> {
    const existing = await this.prisma.lessonResource.findFirst({
      where: { id: resourceId, lessonId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy tài liệu thuộc bài học này.",
      });
    }

    await this.prisma.lessonResource.delete({ where: { id: resourceId } });
    return { deleted: true, resourceId };
  }

  private validateSectionsEquations(
    sections: Array<{
      orderIndex: number;
      title: string;
      chemicalEquations: Array<{ equation: string }>;
    }>,
  ): ApiErrorDetail[] {
    const details: ApiErrorDetail[] = [];
    for (const sec of sections) {
      for (const eq of sec.chemicalEquations) {
        const result = checkChemicalEquation(eq.equation);
        if (!result.balanced) {
          details.push({
            field: `sections[${sec.orderIndex}].chemicalEquations`,
            issue: result.parseError
              ? `Phương trình "${eq.equation}" lỗi cú pháp: ${result.parseError}`
              : `Phương trình "${eq.equation}" chưa cân bằng nguyên tố hoặc điện tích.`,
          });
        }
      }
    }
    return details;
  }

  /**
   * Chuyển trạng thái vòng đời DRAFT -> IN_REVIEW -> PUBLISHED -> ARCHIVED.
   * Chặn Publish khi thiếu mục tiêu, thiếu mục nội dung, phương trình lệch, hoặc video không hợp lệ.
   * Publish / Archive ghi admin_audit_logs và đồng bộ knowledge_chunks trong cùng transaction.
   */
  async updateLessonStatus(
    adminUserId: string,
    lessonId: string,
    input: AdminUpdateLessonStatusRequest,
    ipAddress?: string,
  ): Promise<AdminLessonDetailDto> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: { select: { gradeId: true } },
        sections: { orderBy: { orderIndex: "asc" } },
        resources: true,
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học.",
      });
    }

    if (input.status === LessonStatus.PUBLISHED) {
      const details: ApiErrorDetail[] = [];
      const objectives = parseLearningObjectives(lesson.learningObjectives);
      if (objectives.length === 0) {
        details.push({
          field: "learningObjectives",
          issue: "Bài học bắt buộc có ít nhất 1 mục tiêu học tập trước khi xuất bản.",
        });
      }
      if (lesson.sections.length === 0) {
        details.push({
          field: "sections",
          issue: "Bài học bắt buộc có ít nhất 1 mục nội dung trước khi xuất bản.",
        });
      }

      const eqErrors = this.validateSectionsEquations(
        lesson.sections.map((sec) => ({
          orderIndex: sec.orderIndex,
          title: sec.title,
          chemicalEquations: parseChemicalEquations(sec.chemicalEquations),
        })),
      );
      details.push(...eqErrors);

      for (const res of lesson.resources) {
        if (res.resourceType === LessonResourceType.YOUTUBE_VIDEO) {
          if (!res.externalUrl || !extractYouTubeVideoId(res.externalUrl)) {
            details.push({
              field: "resources",
              issue: `Video "${res.title}" có đường dẫn YouTube không hợp lệ.`,
            });
          }
        }
      }

      if (details.length > 0) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message:
            "Không thể xuất bản bài học vì chưa đạt điều kiện kiểm duyệt Hóa học / nội dung.",
          details,
        });
      }
    }

    const sectionIds = lesson.sections.map((s) => s.id);
    const previousStatus = lesson.status;

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.lesson.update({
        where: { id: lessonId },
        data: {
          status: input.status,
          ...(input.status === LessonStatus.PUBLISHED
            ? { publishedAt: lesson.publishedAt ?? now }
            : {}),
        },
      });

      if (input.status === LessonStatus.PUBLISHED) {
        for (const sec of lesson.sections) {
          await tx.knowledgeChunk.upsert({
            where: {
              sourceType_sourceId: {
                sourceType: KnowledgeSourceType.LESSON_SECTION,
                sourceId: sec.id,
              },
            },
            update: {
              gradeId: lesson.topic.gradeId,
              title: `${lesson.title} — ${sec.title}`,
              chunkText: `${sec.contentMarkdown}\n${sec.quickTip ?? ""}`,
              isApproved: true,
            },
            create: {
              sourceType: KnowledgeSourceType.LESSON_SECTION,
              sourceId: sec.id,
              gradeId: lesson.topic.gradeId,
              title: `${lesson.title} — ${sec.title}`,
              chunkText: `${sec.contentMarkdown}\n${sec.quickTip ?? ""}`,
              isApproved: true,
            },
          });
        }

        await this.auditLogService.record(
          {
            adminUserId,
            actionCode: AdminAuditActionCode.PUBLISH_LESSON,
            entityType: "LESSON",
            entityId: lessonId,
            beforeSnapshot: { status: previousStatus, slug: lesson.slug },
            afterSnapshot: {
              status: input.status,
              slug: lesson.slug,
              syncedChunks: lesson.sections.length,
              reason: input.reason ?? "Xuất bản bài học đã kiểm duyệt",
            },
            ipAddress: ipAddress ?? null,
          },
          tx,
        );
      } else {
        // Khi gỡ bài (ARCHIVED) hoặc trả về DRAFT/IN_REVIEW -> gỡ chunk khỏi RAG
        if (sectionIds.length > 0) {
          await tx.knowledgeChunk.deleteMany({
            where: {
              sourceType: KnowledgeSourceType.LESSON_SECTION,
              sourceId: { in: sectionIds },
            },
          });
        }

        if (
          previousStatus === LessonStatus.PUBLISHED ||
          input.status === LessonStatus.ARCHIVED
        ) {
          await this.auditLogService.record(
            {
              adminUserId,
              actionCode: AdminAuditActionCode.ARCHIVE_LESSON,
              entityType: "LESSON",
              entityId: lessonId,
              beforeSnapshot: { status: previousStatus, slug: lesson.slug },
              afterSnapshot: {
                status: input.status,
                slug: lesson.slug,
                removedChunks: sectionIds.length,
                reason: input.reason ?? "Gỡ xuất bản / lưu trữ bài học",
              },
              ipAddress: ipAddress ?? null,
            },
            tx,
          );
        }
      }
    });

    return this.getLessonDetail(lessonId);
  }
}
