import type { GradeDto } from "./auth";
import type {
  AdminQuickCheckQuestionDto,
  QuickCheckOptionKey,
  QuickCheckQuestionPublicDto,
} from "./lessons";

export type ExperimentMode = "SIMULATION_2D" | "YOUTUBE_REAL" | "HYBRID";

export type ExperimentStatus = "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED";

export type ExperimentMediaType =
  | "YOUTUBE_EMBED"
  | "ANIMATION_2D_JSON"
  | "THUMBNAIL";

export interface ExperimentViewSummaryDto {
  lastStepOrder: number;
  isCompleted: boolean;
  watchSeconds: number;
  lastViewedAt: string | null;
}

export interface ExperimentListItemDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  chemicalEquation: string;
  mode: ExperimentMode;
  safetyWarning: string | null;
  durationSeconds: number;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
    moleculeIconCode: string | null;
  };
  stepCount: number;
  hasYouTubeVideo: boolean;
  view: ExperimentViewSummaryDto | null;
}

export interface ExperimentMediaPublicDto {
  id: string;
  mediaType: ExperimentMediaType;
  title: string;
  embedUrl: string | null;
  watchUrl: string | null;
  url: string;
  channelName: string | null;
  durationSeconds: number | null;
  sortOrder: number;
}

/**
 * Bước thí nghiệm gửi xuống người học:
 * quickQuestion đã tách hoàn toàn isCorrect & explanation (Bất biến 1).
 */
export interface ExperimentStepPublicDto {
  id: string;
  stepOrder: number;
  title: string;
  instruction: string;
  phenomenonNote: string;
  visualStateKey: string;
  quickQuestion: QuickCheckQuestionPublicDto | null;
}

export interface ExperimentDetailDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  chemicalEquation: string;
  mode: ExperimentMode;
  safetyWarning: string | null;
  durationSeconds: number;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
  };
  steps: ExperimentStepPublicDto[];
  media: ExperimentMediaPublicDto[];
  view: ExperimentViewSummaryDto;
}

export interface ExperimentStepQuickCheckResultDto {
  stepId: string;
  selectedOptionKey: QuickCheckOptionKey;
  isCorrect: boolean;
  explanation: string;
}

// --- Admin CMS Experiment DTOs ---
export interface AdminExperimentStepDto {
  id: string;
  stepOrder: number;
  title: string;
  instruction: string;
  phenomenonNote: string;
  visualStateKey: string;
  quickQuestionJson: AdminQuickCheckQuestionDto | null;
}

export interface AdminExperimentMediaDto {
  id: string;
  mediaType: ExperimentMediaType;
  title: string;
  url: string;
  channelName: string | null;
  durationSeconds: number | null;
  sortOrder: number;
}

export interface AdminExperimentListItemDto {
  id: string;
  slug: string;
  title: string;
  chemicalEquation: string;
  mode: ExperimentMode;
  status: ExperimentStatus;
  hasSafetyWarning: boolean;
  durationSeconds: number;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
  };
  authorDisplayName: string;
  stepCount: number;
  mediaCount: number;
  updatedAt: string;
}

export interface AdminExperimentDetailDto extends AdminExperimentListItemDto {
  description: string;
  safetyWarning: string | null;
  steps: AdminExperimentStepDto[];
  media: AdminExperimentMediaDto[];
}
