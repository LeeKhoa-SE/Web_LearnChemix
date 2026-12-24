import type { GradeCode, GradeDto } from "./auth";

export type LessonStatus = "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED";

export type LessonResourceType =
  | "YOUTUBE_VIDEO"
  | "PDF_DOCUMENT"
  | "DOCX_WORKSHEET"
  | "SLIDE"
  | "LESSON_PLAN"
  | "TEACHER_ANSWER_KEY"
  | "EXTERNAL_LINK";

export type AccessTier = "FREE" | "PREMIUM";

export type ResourceAudience = "ALL" | "TEACHER_ONLY";

export type LessonProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export type QuickCheckOptionKey = "A" | "B" | "C" | "D";

export interface ChemicalEquationDto {
  equation: string;
  latex?: string;
  condition?: string;
  note?: string;
}

export interface TopicDto {
  id: string;
  gradeId: string;
  gradeCode: GradeCode;
  gradeName: string;
  slug: string;
  title: string;
  description: string | null;
  moleculeIconCode: string | null;
  sortOrder: number;
  isActive: boolean;
  publishedLessonCount: number;
}

export interface LessonProgressSummaryDto {
  progressPercent: number;
  status: LessonProgressStatus;
  lastSectionId: string | null;
  completedSectionIds: string[];
  completedAt: string | null;
}

export interface LessonListItemDto {
  id: string;
  slug: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  xpReward: number;
  publishedAt: string | null;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
    moleculeIconCode: string | null;
  };
  sectionCount: number;
  resourceCount: number;
  progress: LessonProgressSummaryDto | null;
}

/**
 * DTO tài liệu công khai cho người học:
 * TUYỆT ĐỐI KHÔNG chứa storageKey gốc của bucket riêng tư.
 */
export interface LessonResourcePublicDto {
  id: string;
  resourceType: LessonResourceType;
  accessTier: AccessTier;
  audience: ResourceAudience;
  title: string;
  youtubeEmbedUrl: string | null;
  youtubeWatchUrl: string | null;
  externalUrl: string | null;
  hasDownloadFile: boolean;
  fileSizeBytes: number | null;
  pageCount: number | null;
  durationSeconds: number | null;
  providerChannel: string | null;
  downloadCount: number;
  sortOrder: number;
  isLocked: boolean;
  lockReason: string | null;
}

/**
 * Câu Thử nhớ nhanh gửi xuống client đọc bài (W19):
 * TUYỆT ĐỐI KHÔNG chứa isCorrect và explanation trước khi nộp (Bất biến 1).
 */
export interface QuickCheckQuestionPublicDto {
  prompt: string;
  options: Array<{
    key: QuickCheckOptionKey;
    text: string;
  }>;
}

export interface LessonSectionPublicDto {
  id: string;
  orderIndex: number;
  title: string;
  contentMarkdown: string;
  chemicalEquations: ChemicalEquationDto[];
  quickTip: string | null;
  quickCheckQuestion: QuickCheckQuestionPublicDto | null;
}

export interface LessonDetailDto {
  id: string;
  slug: string;
  title: string;
  summary: string;
  learningObjectives: string[];
  estimatedMinutes: number;
  xpReward: number;
  publishedAt: string | null;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
    moleculeIconCode: string | null;
  };
  sections: Array<{
    id: string;
    orderIndex: number;
    title: string;
    hasQuickCheck: boolean;
  }>;
  resources: LessonResourcePublicDto[];
  progress: LessonProgressSummaryDto | null;
}

export interface LessonReaderDto {
  lesson: {
    id: string;
    slug: string;
    title: string;
    summary: string;
    learningObjectives: string[];
    estimatedMinutes: number;
    xpReward: number;
    grade: GradeDto;
    topic: {
      id: string;
      slug: string;
      title: string;
    };
  };
  sections: LessonSectionPublicDto[];
  resources: LessonResourcePublicDto[];
  progress: LessonProgressSummaryDto;
}

export interface QuickCheckSubmitResultDto {
  sectionId: string;
  selectedOptionKey: QuickCheckOptionKey;
  isCorrect: boolean;
  explanation: string;
  progress: LessonProgressSummaryDto;
}

export interface SignedDownloadUrlDto {
  resourceId: string;
  title: string;
  url: string;
  expiresInSeconds: number;
  expiresAt: string;
}

// --- Admin CMS DTOs ---
export interface AdminQuickCheckQuestionDto {
  prompt: string;
  options: Array<{
    key: QuickCheckOptionKey;
    text: string;
    isCorrect: boolean;
  }>;
  explanation: string;
}

export interface AdminLessonSectionDto {
  id: string;
  orderIndex: number;
  title: string;
  contentMarkdown: string;
  chemicalEquations: ChemicalEquationDto[];
  quickTip: string | null;
  quickCheckQuestion: AdminQuickCheckQuestionDto | null;
}

export interface AdminLessonResourceDto {
  id: string;
  resourceType: LessonResourceType;
  accessTier: AccessTier;
  audience: ResourceAudience;
  title: string;
  storageKey: string | null;
  externalUrl: string | null;
  fileSizeBytes: number | null;
  pageCount: number | null;
  durationSeconds: number | null;
  providerChannel: string | null;
  downloadCount: number;
  sortOrder: number;
}

export interface AdminLessonListItemDto {
  id: string;
  slug: string;
  title: string;
  status: LessonStatus;
  estimatedMinutes: number;
  xpReward: number;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
  };
  authorDisplayName: string;
  sectionCount: number;
  resourceCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdminLessonDetailDto extends AdminLessonListItemDto {
  summary: string;
  learningObjectives: string[];
  sections: AdminLessonSectionDto[];
  resources: AdminLessonResourceDto[];
}
