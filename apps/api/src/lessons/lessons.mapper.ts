import type {
  ChemicalEquationDto,
  LessonProgressSummaryDto,
  LessonResourcePublicDto,
  LessonSectionPublicDto,
  QuickCheckQuestionPublicDto,
} from "@learnchemix/api-contracts";
import {
  chemicalEquationsJsonSchema,
  completedSectionIdsJsonSchema,
  extractYouTubeVideoId,
  learningObjectivesJsonSchema,
  normalizeYouTubeEmbedUrl,
  quickCheckQuestionJsonSchema,
  type QuickCheckQuestionJson,
} from "@learnchemix/shared-validation";
import type {
  LessonResource,
  LessonSection,
  UserLessonProgress,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";

export function parseLearningObjectives(raw: unknown): string[] {
  const parsed = learningObjectivesJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function parseChemicalEquations(raw: unknown): ChemicalEquationDto[] {
  const parsed = chemicalEquationsJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function parseQuickCheckQuestion(
  raw: unknown,
): QuickCheckQuestionJson | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = quickCheckQuestionJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseCompletedSectionIds(raw: unknown): string[] {
  const parsed = completedSectionIdsJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/**
 * Strip tuyệt đối isCorrect và explanation trước khi trả xuống client đọc bài (Bất biến 1).
 */
export function toQuickCheckPublicDto(
  raw: unknown,
): QuickCheckQuestionPublicDto | null {
  const parsed = parseQuickCheckQuestion(raw);
  if (!parsed) {
    return null;
  }
  return {
    prompt: parsed.prompt,
    options: parsed.options.map((opt) => ({
      key: opt.key,
      text: opt.text,
    })),
  };
}

export function toLessonSectionPublicDto(
  section: LessonSection,
): LessonSectionPublicDto {
  return {
    id: section.id,
    orderIndex: section.orderIndex,
    title: section.title,
    contentMarkdown: section.contentMarkdown,
    chemicalEquations: parseChemicalEquations(section.chemicalEquations),
    quickTip: section.quickTip,
    quickCheckQuestion: toQuickCheckPublicDto(section.quickCheckQuestion),
  };
}

export function toLessonProgressSummaryDto(
  progress: UserLessonProgress | null | undefined,
): LessonProgressSummaryDto {
  if (!progress) {
    return {
      progressPercent: 0,
      status: "NOT_STARTED",
      lastSectionId: null,
      completedSectionIds: [],
      completedAt: null,
    };
  }
  return {
    progressPercent: progress.progressPercent,
    status: progress.status,
    lastSectionId: progress.lastSectionId,
    completedSectionIds: parseCompletedSectionIds(progress.completedSectionIds),
    completedAt: progress.completedAt
      ? progress.completedAt.toISOString()
      : null,
  };
}

/**
 * DTO tài liệu cho người học: KHÔNG BAO GIỜ trả storageKey gốc.
 * Đánh dấu khóa cho tài liệu TEACHER_ONLY (QD-20) hoặc PREMIUM dựa trên gói thực tế.
 */
export function toLessonResourcePublicDto(
  resource: LessonResource,
  user: AuthenticatedUser,
  entitlement?: {
    canDownloadAdvancedDocs: boolean;
    isTeacherPro: boolean;
  },
): LessonResourcePublicDto {
  const isVerifiedTeacher =
    user.roles.includes("TEACHER") &&
    user.teacherVerificationStatus === "VERIFIED";
  const canDownloadAdvancedDocs = entitlement?.canDownloadAdvancedDocs ?? false;
  const isTeacherPro = entitlement?.isTeacherPro ?? false;

  let isLocked = false;
  let lockReason: string | null = null;

  if (resource.audience === "TEACHER_ONLY") {
    if (!isVerifiedTeacher) {
      isLocked = true;
      lockReason =
        "Tài nguyên dành riêng cho Giáo viên đã được xác minh (VERIFIED) theo QD-20.";
    } else if (resource.accessTier === "PREMIUM" && !isTeacherPro) {
      isLocked = true;
      lockReason =
        "Tài nguyên giáo án nâng cao yêu cầu gói Giáo viên Pro còn hiệu lực (QD-20).";
    }
  } else if (resource.accessTier === "PREMIUM" && !canDownloadAdvancedDocs) {
    isLocked = true;
    lockReason = "Tài liệu nâng cao thuộc gói Học sinh Premium hoặc Giáo viên Pro.";
  }

  let youtubeEmbedUrl: string | null = null;
  let youtubeWatchUrl: string | null = null;
  let externalUrl: string | null = null;

  if (resource.resourceType === "YOUTUBE_VIDEO" && resource.externalUrl) {
    const videoId = extractYouTubeVideoId(resource.externalUrl);
    youtubeEmbedUrl = normalizeYouTubeEmbedUrl(resource.externalUrl);
    youtubeWatchUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
  } else if (resource.resourceType === "EXTERNAL_LINK" && resource.externalUrl) {
    externalUrl = resource.externalUrl;
  }

  return {
    id: resource.id,
    resourceType: resource.resourceType,
    accessTier: resource.accessTier,
    audience: resource.audience,
    title: resource.title,
    youtubeEmbedUrl,
    youtubeWatchUrl,
    externalUrl,
    hasDownloadFile: Boolean(resource.storageKey),
    fileSizeBytes: resource.fileSizeBytes,
    pageCount: resource.pageCount,
    durationSeconds: resource.durationSeconds,
    providerChannel: resource.providerChannel,
    downloadCount: resource.downloadCount,
    sortOrder: resource.sortOrder,
    isLocked,
    lockReason,
  };
}
