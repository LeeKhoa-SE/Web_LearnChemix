import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  LessonDetailDto,
  LessonListItemDto,
  LessonProgressSummaryDto,
  LessonReaderDto,
  LessonResourceCatalogItemDto,
  QuickCheckSubmitResultDto,
  SignedDownloadUrlDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  getVietnamIsoWeekInfo,
  type LessonResourcesCatalogQuery,
  type LessonsListQuery,
  type SubmitQuickCheckRequest,
  type UpdateLessonProgressRequest,
} from "@learnchemix/shared-validation";
import {
  AccessTier,
  LessonProgressStatus,
  LessonStatus,
  Prisma,
  QuotaFeatureCode,
  ResourceAudience,
  SubscriptionPlanCode,
  XpSourceType,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import { MonetizationService } from "../monetization/monetization.service";
import { QuotasService } from "../monetization/quotas.service";
import { StorageService } from "../storage/storage.module";
import { TeacherAssignmentsService } from "../teachers/teacher-assignments.service";
import { XpService } from "../xp/xp.service";
import { toGradeDto } from "../users/users.mapper";
import {
  parseCompletedSectionIds,
  parseLearningObjectives,
  parseQuickCheckQuestion,
  toLessonProgressSummaryDto,
  toLessonResourcePublicDto,
  toLessonSectionPublicDto,
} from "./lessons.mapper";

const SIGNED_URL_TTL_SECONDS = 300; // 5 phút (<= 5 phút theo lc-lessons-experiments)

@Injectable()
export class LessonsService {
  private readonly logger = new Logger(LessonsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly xpService: XpService,
    private readonly leaderboardService: LeaderboardService,
    private readonly monetizationService: MonetizationService,
    private readonly quotasService: QuotasService,
    private readonly assignments: TeacherAssignmentsService,
  ) {}

  async listPublishedLessons(
    user: AuthenticatedUser,
    query: LessonsListQuery,
  ): Promise<ApiSuccessResponse<LessonListItemDto[]>> {
    let matchedIds: string[] | undefined;

    if (query.search && query.search.trim().length > 0) {
      const pattern = `%${query.search.trim()}%`;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM lessons
        WHERE status = 'PUBLISHED'
          AND unaccent(lower(title || ' ' || summary)) LIKE unaccent(lower(${pattern}))
      `;
      matchedIds = rows.map((row) => row.id);
      if (matchedIds.length === 0) {
        return {
          data: [],
          meta: {
            page: query.page,
            limit: query.limit,
            total: 0,
            totalPages: 1,
          },
        };
      }
    }

    const where: Prisma.LessonWhereInput = {
      status: LessonStatus.PUBLISHED,
      ...(matchedIds ? { id: { in: matchedIds } } : {}),
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.gradeId || query.gradeCode
        ? {
            topic: {
              ...(query.gradeId ? { gradeId: query.gradeId } : {}),
              ...(query.gradeCode ? { grade: { code: query.gradeCode } } : {}),
            },
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, lessons] = await Promise.all([
      this.prisma.lesson.count({ where }),
      this.prisma.lesson.findMany({
        where,
        include: {
          topic: {
            include: { grade: true },
          },
          _count: {
            select: {
              sections: true,
              resources: true,
            },
          },
          progress: {
            where: { userId: user.userId },
            take: 1,
          },
        },
        orderBy: [
          { topic: { grade: { sortOrder: "asc" } } },
          { topic: { sortOrder: "asc" } },
          { publishedAt: "desc" },
        ],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: lessons.map((lesson) => ({
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        summary: lesson.summary,
        estimatedMinutes: lesson.estimatedMinutes,
        xpReward: lesson.xpReward,
        publishedAt: lesson.publishedAt
          ? lesson.publishedAt.toISOString()
          : null,
        grade: toGradeDto(lesson.topic.grade)!,
        topic: {
          id: lesson.topic.id,
          slug: lesson.topic.slug,
          title: lesson.topic.title,
          moleculeIconCode: lesson.topic.moleculeIconCode,
        },
        sectionCount: lesson._count.sections,
        resourceCount: lesson._count.resources,
        progress: lesson.progress[0]
          ? toLessonProgressSummaryDto(lesson.progress[0])
          : null,
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getPublishedLessonDetail(
    user: AuthenticatedUser,
    slug: string,
  ): Promise<LessonDetailDto> {
    const lesson = await this.prisma.lesson.findFirst({
      where: {
        slug,
        status: LessonStatus.PUBLISHED,
      },
      include: {
        topic: { include: { grade: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            orderIndex: true,
            title: true,
            quickCheckQuestion: true,
          },
        },
        resources: {
          orderBy: { sortOrder: "asc" },
        },
        progress: {
          where: { userId: user.userId },
          take: 1,
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học hoặc bài học chưa được xuất bản.",
      });
    }

    const { plan } = await this.monetizationService.getEffectivePlanForUser(
      user.userId,
    );
    const entitlement = {
      canDownloadAdvancedDocs: plan.canDownloadAdvancedDocs,
      isTeacherPro: plan.code === SubscriptionPlanCode.TEACHER_PRO,
    };

    return {
      id: lesson.id,
      slug: lesson.slug,
      title: lesson.title,
      summary: lesson.summary,
      learningObjectives: parseLearningObjectives(lesson.learningObjectives),
      estimatedMinutes: lesson.estimatedMinutes,
      xpReward: lesson.xpReward,
      publishedAt: lesson.publishedAt ? lesson.publishedAt.toISOString() : null,
      grade: toGradeDto(lesson.topic.grade)!,
      topic: {
        id: lesson.topic.id,
        slug: lesson.topic.slug,
        title: lesson.topic.title,
        moleculeIconCode: lesson.topic.moleculeIconCode,
      },
      sections: lesson.sections.map((sec) => ({
        id: sec.id,
        orderIndex: sec.orderIndex,
        title: sec.title,
        hasQuickCheck: sec.quickCheckQuestion !== null,
      })),
      resources: lesson.resources.map((res) =>
        toLessonResourcePublicDto(res, user, entitlement),
      ),
      progress: lesson.progress[0]
        ? toLessonProgressSummaryDto(lesson.progress[0])
        : null,
    };
  }

  async getPublishedLessonReader(
    user: AuthenticatedUser,
    slug: string,
  ): Promise<LessonReaderDto> {
    const lesson = await this.prisma.lesson.findFirst({
      where: {
        slug,
        status: LessonStatus.PUBLISHED,
      },
      include: {
        topic: { include: { grade: true } },
        sections: { orderBy: { orderIndex: "asc" } },
        resources: { orderBy: { sortOrder: "asc" } },
        progress: {
          where: { userId: user.userId },
          take: 1,
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học hoặc bài học chưa được xuất bản.",
      });
    }

    const { plan } = await this.monetizationService.getEffectivePlanForUser(
      user.userId,
    );
    const entitlement = {
      canDownloadAdvancedDocs: plan.canDownloadAdvancedDocs,
      isTeacherPro: plan.code === SubscriptionPlanCode.TEACHER_PRO,
    };

    return {
      lesson: {
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        summary: lesson.summary,
        learningObjectives: parseLearningObjectives(lesson.learningObjectives),
        estimatedMinutes: lesson.estimatedMinutes,
        xpReward: lesson.xpReward,
        grade: toGradeDto(lesson.topic.grade)!,
        topic: {
          id: lesson.topic.id,
          slug: lesson.topic.slug,
          title: lesson.topic.title,
        },
      },
      sections: lesson.sections.map(toLessonSectionPublicDto),
      resources: lesson.resources.map((res) =>
        toLessonResourcePublicDto(res, user, entitlement),
      ),
      progress: toLessonProgressSummaryDto(lesson.progress[0]),
    };
  }

  private async upsertComputedProgress(
    userId: string,
    lesson: {
      id: string;
      slug: string;
      xpReward: number;
      estimatedMinutes: number;
    },
    validSectionIds: Set<string>,
    requestedCompletedIds: string[],
    lastSectionId: string | null,
  ): Promise<LessonProgressSummaryDto> {
    if (lastSectionId && !validSectionIds.has(lastSectionId)) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Mục đang đọc (lastSectionId) không thuộc bài học này.",
      });
    }

    const sanitizedCompleted = Array.from(
      new Set(requestedCompletedIds.filter((id) => validSectionIds.has(id))),
    );
    const totalSections = validSectionIds.size;
    const progressPercent =
      totalSections > 0
        ? Math.min(
            100,
            Math.round((sanitizedCompleted.length / totalSections) * 100),
          )
        : 0;

    const status: LessonProgressStatus =
      progressPercent >= 100
        ? LessonProgressStatus.COMPLETED
        : sanitizedCompleted.length > 0 || lastSectionId !== null
          ? LessonProgressStatus.IN_PROGRESS
          : LessonProgressStatus.NOT_STARTED;

    const { saved, xpAwarded } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.userLessonProgress.findUnique({
        where: { userId_lessonId: { userId, lessonId: lesson.id } },
        select: { completedAt: true },
      });

      const completedAt =
        status === LessonProgressStatus.COMPLETED
          ? (existing?.completedAt ?? new Date())
          : (existing?.completedAt ?? null);

      const savedRow = await tx.userLessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId: lesson.id } },
        update: {
          lastSectionId,
          completedSectionIds: sanitizedCompleted,
          progressPercent,
          status,
          completedAt,
        },
        create: {
          userId,
          lessonId: lesson.id,
          lastSectionId,
          completedSectionIds: sanitizedCompleted,
          progressPercent,
          status,
          completedAt,
        },
      });

      // Hoàn thành 100% bài học -> cấp XP LESSON_COMPLETE tối đa 1 lần/bài qua sổ cái xp_transactions (QD-05)
      let appliedXp = false;
      if (status === LessonProgressStatus.COMPLETED && lesson.xpReward > 0) {
        const xpRes = await this.xpService.awardXpTx(tx, {
          userId,
          sourceType: XpSourceType.LESSON_COMPLETE,
          sourceId: lesson.id,
          xpDelta: lesson.xpReward,
          note: `Hoàn thành bài học ${lesson.slug}`,
          studyMinutesDelta: lesson.estimatedMinutes,
        });
        appliedXp = xpRes.applied;
      }

      if (savedRow.status === LessonProgressStatus.COMPLETED && savedRow.completedAt) {
        await this.assignments.recordLessonCompletionTx(tx, savedRow);
      }

      return { saved: savedRow, xpAwarded: appliedXp };
    });

    // Đồng bộ Redis sau khi transaction commit; lỗi Redis không làm hủy tiến độ bài học
    if (xpAwarded) {
      await this.leaderboardService.syncUserScoresSafe(userId);
    }

    return toLessonProgressSummaryDto(saved);
  }

  async updateProgress(
    user: AuthenticatedUser,
    slug: string,
    input: UpdateLessonProgressRequest,
  ): Promise<LessonProgressSummaryDto> {
    const lesson = await this.prisma.lesson.findFirst({
      where: { slug, status: LessonStatus.PUBLISHED },
      include: {
        sections: { select: { id: true } },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học đã xuất bản.",
      });
    }

    const validSectionIds = new Set(lesson.sections.map((s) => s.id));
    for (const id of input.completedSectionIds) {
      if (!validSectionIds.has(id)) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Danh sách mục hoàn thành chứa mã không thuộc bài học này.",
        });
      }
    }

    return this.upsertComputedProgress(
      user.userId,
      {
        id: lesson.id,
        slug: lesson.slug,
        xpReward: lesson.xpReward,
        estimatedMinutes: lesson.estimatedMinutes,
      },
      validSectionIds,
      input.completedSectionIds,
      input.lastSectionId ?? null,
    );
  }

  /**
   * Server chấm câu Thử nhớ nhanh (W19):
   * Không cộng XP riêng theo QD-19; nếu trả lời đúng sẽ ghi nhận hoàn thành mục vào tiến độ học.
   */
  async submitQuickCheck(
    user: AuthenticatedUser,
    slug: string,
    sectionId: string,
    input: SubmitQuickCheckRequest,
  ): Promise<QuickCheckSubmitResultDto> {
    const lesson = await this.prisma.lesson.findFirst({
      where: { slug, status: LessonStatus.PUBLISHED },
      include: {
        sections: {
          select: {
            id: true,
            quickCheckQuestion: true,
          },
        },
        progress: {
          where: { userId: user.userId },
          take: 1,
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy bài học đã xuất bản.",
      });
    }

    const targetSection = lesson.sections.find((s) => s.id === sectionId);
    if (!targetSection) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy mục nội dung trong bài học này.",
      });
    }

    const question = parseQuickCheckQuestion(targetSection.quickCheckQuestion);
    if (!question) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Mục này không có câu hỏi Thử nhớ nhanh.",
      });
    }

    const chosen = question.options.find(
      (opt) => opt.key === input.selectedOptionKey,
    );
    if (!chosen) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Phương án đã chọn không tồn tại trong câu hỏi.",
      });
    }

    const existingCompleted = parseCompletedSectionIds(
      lesson.progress[0]?.completedSectionIds,
    );
    const nextCompleted = chosen.isCorrect
      ? Array.from(new Set([...existingCompleted, sectionId]))
      : existingCompleted;

    const progress = await this.upsertComputedProgress(
      user.userId,
      {
        id: lesson.id,
        slug: lesson.slug,
        xpReward: lesson.xpReward,
        estimatedMinutes: lesson.estimatedMinutes,
      },
      new Set(lesson.sections.map((s) => s.id)),
      nextCompleted,
      sectionId,
    );

    return {
      sectionId,
      selectedOptionKey: input.selectedOptionKey,
      isCorrect: chosen.isCorrect,
      explanation: question.explanation,
      progress,
    };
  }

  /**
   * Kho tài liệu tổng hợp (W36 /lessons/resources & W39 tài nguyên Giáo viên).
   * Tự động ẩn tài liệu TEACHER_ONLY với tài khoản không phải Giáo viên VERIFIED / Admin.
   */
  async listLessonResourcesCatalog(
    user: AuthenticatedUser,
    query: LessonResourcesCatalogQuery,
  ): Promise<ApiSuccessResponse<LessonResourceCatalogItemDto[]>> {
    const isVerifiedTeacher =
      user.roles.includes("TEACHER") &&
      user.teacherVerificationStatus === "VERIFIED";
    const isAdminStaff = user.roles.some(
      (r) => r === "SUPER_ADMIN" || r === "CONTENT_EDITOR",
    );
    const canSeeTeacherOnly = isVerifiedTeacher || isAdminStaff;

    if (query.audience === "TEACHER_ONLY" && !canSeeTeacherOnly) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message:
          "Kho tài nguyên giáo án chỉ dành cho Giáo viên đã được xác minh (VERIFIED) theo QD-20.",
      });
    }

    const { plan } = await this.monetizationService.getEffectivePlanForUser(
      user.userId,
    );
    const canDownloadAdvancedDocs =
      isAdminStaff || plan.canDownloadAdvancedDocs;
    const isTeacherPro =
      isAdminStaff || plan.code === SubscriptionPlanCode.TEACHER_PRO;

    const where: Prisma.LessonResourceWhereInput = {
      lesson: {
        status: LessonStatus.PUBLISHED,
        ...(query.gradeId ? { topic: { gradeId: query.gradeId } } : {}),
      },
      ...(query.accessTier ? { accessTier: query.accessTier as AccessTier } : {}),
      ...(query.audience
        ? { audience: query.audience as ResourceAudience }
        : !canSeeTeacherOnly
          ? { audience: ResourceAudience.ALL }
          : {}),
      ...(query.search && query.search.trim().length > 0
        ? { title: { contains: query.search.trim(), mode: "insensitive" } }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.lessonResource.count({ where }),
      this.prisma.lessonResource.findMany({
        where,
        include: {
          lesson: {
            select: {
              id: true,
              slug: true,
              title: true,
              topic: {
                select: {
                  grade: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: [{ accessTier: "asc" }, { sortOrder: "asc" }, { title: "asc" }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((res) => {
        const isLockedByPremium =
          res.accessTier === AccessTier.PREMIUM &&
          (res.audience === ResourceAudience.TEACHER_ONLY
            ? !isTeacherPro
            : !canDownloadAdvancedDocs);
        return {
          id: res.id,
          lessonId: res.lesson.id,
          lessonSlug: res.lesson.slug,
          lessonTitle: res.lesson.title,
          gradeName: res.lesson.topic.grade.name,
          resourceType: res.resourceType,
          accessTier: res.accessTier,
          audience: res.audience,
          title: res.title,
          fileSizeBytes: res.fileSizeBytes,
          pageCount: res.pageCount,
          downloadCount: res.downloadCount,
          isLockedByPremium,
          hasDownloadableFile: Boolean(res.storageKey),
          externalUrl: res.externalUrl,
        };
      }),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  /**
   * Cấp Signed URL ngắn hạn (<= 5 phút) tải tài liệu từ bucket riêng tư (QD-20, QD-21).
   * Ghi log tải vào `resource_download_logs` và thống kê `feature_usage_quotas`.
   */
  async issueResourceSignedUrl(
    user: AuthenticatedUser,
    resourceId: string,
    ipAddress?: string,
  ): Promise<SignedDownloadUrlDto> {
    const resource = await this.prisma.lessonResource.findUnique({
      where: { id: resourceId },
      include: {
        lesson: {
          select: { id: true, status: true },
        },
      },
    });

    if (!resource || resource.lesson.status !== LessonStatus.PUBLISHED) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy tài liệu hoặc bài học chưa được xuất bản.",
      });
    }

    const isVerifiedTeacher =
      user.roles.includes("TEACHER") &&
      user.teacherVerificationStatus === "VERIFIED";
    const isAdminStaff = user.roles.some(
      (r) => r === "SUPER_ADMIN" || r === "CONTENT_EDITOR",
    );

    if (resource.audience === ResourceAudience.TEACHER_ONLY) {
      if (!isVerifiedTeacher && !isAdminStaff) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message:
            "Tài nguyên này chỉ dành cho Giáo viên đã được xác minh (VERIFIED) theo QD-20.",
        });
      }
    }

    const { plan } = await this.monetizationService.getEffectivePlanForUser(
      user.userId,
    );

    if (resource.accessTier === AccessTier.PREMIUM && !isAdminStaff) {
      if (resource.audience === ResourceAudience.TEACHER_ONLY) {
        if (plan.code !== SubscriptionPlanCode.TEACHER_PRO) {
          throw new ForbiddenException({
            code: API_ERROR_CODES.PREMIUM_REQUIRED,
            message:
              "Tài nguyên giáo án nâng cao yêu cầu gói Giáo viên Pro còn hiệu lực (QD-20).",
          });
        }
      } else if (!plan.canDownloadAdvancedDocs) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.PREMIUM_REQUIRED,
          message:
            "Tài liệu nâng cao yêu cầu gói Học sinh Premium hoặc Giáo viên Pro còn hiệu lực.",
        });
      }
    }

    if (!resource.storageKey) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Tài nguyên này không phải tệp tải xuống từ kho lưu trữ.",
      });
    }

    let existsInStorage: boolean;
    try {
      existsInStorage = await this.storage.objectExists(resource.storageKey);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Không thể kiểm tra tệp tài liệu resourceId=${resource.id}: ${errorMessage}`,
      );
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message:
          "Kho lưu trữ tài liệu tạm thời không khả dụng. Vui lòng thử lại sau.",
      });
    }

    if (!existsInStorage) {
      this.logger.warn(
        `Tệp tài liệu chưa có trên kho lưu trữ cho resourceId=${resource.id}`,
      );
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message:
          "Tệp tài liệu hiện chưa có trên kho lưu trữ. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.",
      });
    }

    let signed: Awaited<ReturnType<StorageService["getSignedDownloadUrl"]>>;
    try {
      signed = await this.storage.getSignedDownloadUrl(
        resource.storageKey,
        SIGNED_URL_TTL_SECONDS,
      );
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Không thể tạo liên kết tải tạm cho resourceId=${resource.id}: ${errorMessage}`,
      );
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message:
          "Không thể tạo liên kết tải tài liệu. Vui lòng thử lại sau.",
      });
    }

    const { periodKey } = getVietnamIsoWeekInfo(new Date());
    await this.prisma.$transaction(async (tx) => {
      await tx.lessonResource.update({
        where: { id: resource.id },
        data: { downloadCount: { increment: 1 } },
      });

      await tx.resourceDownloadLog.create({
        data: {
          userId: user.userId,
          resourceId: resource.id,
          accessTierAtDownload: resource.accessTier,
          ipAddress: ipAddress ? ipAddress.slice(0, 64) : null,
        },
      });

      if (resource.accessTier === AccessTier.PREMIUM) {
        await this.quotasService.consumeQuotaTx(tx, {
          userId: user.userId,
          featureCode: QuotaFeatureCode.ADVANCED_DOC_DOWNLOAD,
          periodKey,
          limit: -1,
          exceededMessage: "Không đủ quyền tải tài liệu nâng cao.",
        });
      }
    });

    return {
      resourceId: resource.id,
      title: resource.title,
      url: signed.url,
      expiresInSeconds: signed.expiresInSeconds,
      expiresAt: signed.expiresAt.toISOString(),
    };
  }
}
