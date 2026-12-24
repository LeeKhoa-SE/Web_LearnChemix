import type { GradeDto } from "./auth";

export type GameDifficulty = "EASY" | "MEDIUM" | "HARD";

export type GameLevelStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type GameStepType =
  | "VIDEO_INTRO"
  | "DRAG_DROP_REAGENT"
  | "DRAG_DROP_APPARATUS"
  | "MULTIPLE_CHOICE"
  | "PREDICT_PHENOMENON";

export type GameSessionMode = "SOLO" | "GROUP";

export type GameSessionStatus =
  | "IN_PROGRESS"
  | "COMPLETED"
  | "ABANDONED"
  | "EXPIRED";

export interface GameDropZoneDto {
  id: string;
  label: string;
}

/**
 * Cấu hình cảnh gửi xuống client: ĐÃ TÁCH HOÀN TOÀN visualStateAfter
 * (hiện tượng đúng chỉ gửi sau khi server xác nhận đáp án đúng).
 */
export interface GameSceneConfigPublicDto {
  visualStateBefore: string;
  zones?: GameDropZoneDto[];
  videoEmbedUrl?: string;
  videoWatchUrl?: string;
  safetyNote?: string;
}

/**
 * Phương án gửi xuống client: TUYỆT ĐỐI không có isCorrect, targetZone, feedbackText.
 */
export interface GameQuestionOptionPublicDto {
  id: string;
  optionKey: string;
  label: string;
  chemicalFormula: string | null;
}

export interface GameQuestionPublicDto {
  id: string;
  promptText: string;
  pointsXp: number;
  options: GameQuestionOptionPublicDto[];
}

export interface GameStepPublicDto {
  id: string;
  stepOrder: number;
  stepType: GameStepType;
  title: string;
  instruction: string;
  hasHint: boolean;
  stepXp: number;
  sceneConfig: GameSceneConfigPublicDto;
  question: GameQuestionPublicDto | null;
}

export interface GameLevelListItemDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  difficulty: GameDifficulty;
  unlockOrder: number;
  prerequisiteLevelId: string | null;
  prerequisiteTitle: string | null;
  baseXp: number;
  maxStepXp: number;
  timeLimitSeconds: number | null;
  stepCount: number;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
  };
  experimentSlug: string | null;
  safetyWarning: string | null;
  isUnlocked: boolean;
  bestStars: number;
  bestXp: number;
  bestTimeSeconds: number | null;
  attemptsCount: number;
  activeSessionId: string | null;
}

export interface ActiveGameSessionSummaryDto {
  sessionId: string;
  gameLevelId: string;
  levelSlug: string;
  levelTitle: string;
  currentStepOrder: number;
  totalSteps: number;
  expiresAt: string;
}

export interface GameSessionDetailDto {
  id: string;
  gameLevelId: string;
  levelSlug: string;
  levelTitle: string;
  difficulty: GameDifficulty;
  chemicalEquation: string | null;
  safetyWarning: string | null;
  status: GameSessionStatus;
  currentStepOrder: number;
  totalSteps: number;
  hintsUsed: number;
  wrongAttemptsCount: number;
  correctCount: number;
  earnedXp: number;
  totalXpAwarded: number;
  starsEarned: number;
  startedAt: string;
  expiresAt: string;
  completedAt: string | null;
  aiLockedDuringPlay: true;
  currentStep: GameStepPublicDto | null;
  stepsSummary: Array<{
    stepOrder: number;
    title: string;
    stepType: GameStepType;
    completed: boolean;
  }>;
}

export interface GameAnswerSubmissionResultDto {
  sessionId: string;
  stepId: string;
  stepOrder: number;
  isCorrect: boolean;
  attemptNumber: number;
  xpAwardedForStep: number;
  feedbackText: string;
  explanationAfterAnswer: string | null;
  visualStateAfter: string | null;
  sessionStatus: GameSessionStatus;
  nextStepOrder: number;
  isDuplicateRequest: boolean;
  completionSummary: {
    starsEarned: number;
    earnedXp: number;
    xpDeltaAwarded: number;
    previousBestXp: number;
    newBestXp: number;
    unlockedNextLevels: Array<{
      id: string;
      slug: string;
      title: string;
    }>;
  } | null;
}

export interface GameHintResponseDto {
  sessionId: string;
  stepOrder: number;
  hintText: string;
  hintsUsed: number;
}

export interface GameSessionResultReviewStepDto {
  stepOrder: number;
  stepType: GameStepType;
  title: string;
  promptText: string | null;
  explanationAfterAnswer: string | null;
  attempts: number;
  solved: boolean;
  xpEarned: number;
}

export interface GameSessionResultDto {
  sessionId: string;
  gameLevelId: string;
  levelSlug: string;
  levelTitle: string;
  difficulty: GameDifficulty;
  status: GameSessionStatus;
  starsEarned: number;
  earnedXp: number;
  xpDeltaAwarded: number;
  bestXp: number;
  bestStars: number;
  hintsUsed: number;
  wrongAttemptsCount: number;
  correctCount: number;
  totalSteps: number;
  durationSeconds: number;
  startedAt: string;
  completedAt: string | null;
  unlockedNextLevels: Array<{
    id: string;
    slug: string;
    title: string;
  }>;
  reviewSteps: GameSessionResultReviewStepDto[];
}

// --- Admin CMS Games DTOs (W30) ---

export interface AdminGameOptionDto {
  id: string;
  optionKey: string;
  label: string;
  chemicalFormula: string | null;
  targetZone: string | null;
  isCorrect: boolean;
  feedbackText: string | null;
  sortOrder: number;
}

export interface AdminGameQuestionDto {
  id: string;
  promptText: string;
  explanationAfterAnswer: string;
  pointsXp: number;
  options: AdminGameOptionDto[];
}

export interface AdminGameStepDto {
  id: string;
  stepOrder: number;
  stepType: GameStepType;
  title: string;
  instruction: string;
  hintText: string | null;
  sceneConfig: Record<string, unknown>;
  stepXp: number;
  question: AdminGameQuestionDto | null;
}

export interface AdminGameLevelListItemDto {
  id: string;
  slug: string;
  title: string;
  difficulty: GameDifficulty;
  unlockOrder: number;
  baseXp: number;
  timeLimitSeconds: number | null;
  status: GameLevelStatus;
  aiLockEnforced: true;
  grade: GradeDto;
  topic: {
    id: string;
    slug: string;
    title: string;
  };
  authorDisplayName: string;
  stepCount: number;
  updatedAt: string;
}

export interface AdminGameLevelDetailDto extends AdminGameLevelListItemDto {
  description: string;
  experimentId: string | null;
  prerequisiteLevelId: string | null;
  steps: AdminGameStepDto[];
}
