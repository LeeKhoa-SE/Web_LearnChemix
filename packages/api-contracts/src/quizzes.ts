import type { AccessTier } from "./lessons";

export type QuestionDifficulty =
  | "RECOGNITION"
  | "UNDERSTANDING"
  | "APPLICATION"
  | "HIGH_APPLICATION";

export type QuizOptionKey = "A" | "B" | "C" | "D";

export type QuizSource =
  | "RANDOM_GENERATED"
  | "CUSTOM_USER"
  | "TEACHER_CURATED";

export type QuizDifficultyFilter =
  | "MIXED"
  | "RECOGNITION"
  | "UNDERSTANDING"
  | "APPLICATION"
  | "HIGH_APPLICATION";

export type QuizVisibility = "PRIVATE" | "GROUP_ONLY" | "PUBLIC";

export type QuizStatus = "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED";

export type QuizAttemptStatus = "IN_PROGRESS" | "SUBMITTED" | "TIMED_OUT";

export interface ActiveQuizAttemptSummaryDto {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  totalQuestions: number;
  startedAt: string;
  expiresAt: string;
}

export interface QuizQuotasDto {
  planCode: "FREE" | "STUDENT_PREMIUM" | "TEACHER_PRO";
  weekPeriodKey: string;
  randomQuizzesUsedThisWeek: number;
  maxRandomQuizzesPerWeek: number;
  maxQuestionsPerRandomQuiz: number;
  customQuizzesUsedTotal: number;
  maxCustomQuizzesTotal: number;
  maxQuestionsPerCustomQuiz: number;
  canUseHighDifficultyQuiz: boolean;
  quizXpAwardedToday: number;
  maxQuizXpAttemptsPerDay: number;
}

export interface BankAvailabilityDto {
  availableCount: number;
  freeAvailableCount: number;
  premiumAvailableCount: number;
  byDifficulty: Record<QuestionDifficulty, number>;
}

export interface QuizListItemDto {
  id: string;
  creatorId: string;
  creatorDisplayName: string;
  quizSource: QuizSource;
  title: string;
  description: string | null;
  gradeId: string;
  gradeCode: string;
  gradeName: string;
  topicIds: string[];
  difficultyFilter: QuizDifficultyFilter;
  visibility: QuizVisibility;
  timeLimitMinutes: number | null;
  questionCount: number;
  status: QuizStatus;
  attemptsCount: number;
  isLockedForEdit: boolean;
  isOwner: boolean;
  bestScore10: number | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Phương án trả lời gửi xuống client khi xem trước / đang làm bài (Bất biến 1):
 * TUYỆT ĐỐI KHÔNG chứa `isCorrect` hay lời giải.
 */
export interface QuizPlayOptionDto {
  optionKey: QuizOptionKey;
  contentText: string;
}

export interface QuizPlayQuestionDto {
  id: string;
  orderIndex: number;
  promptMarkdown: string;
  difficulty: QuestionDifficulty;
  points: number;
  options: QuizPlayOptionDto[];
}

/**
 * Chi tiết bộ Quiz cho người học/tác giả (khi chưa có lượt làm & là chủ sở hữu
 * của CUSTOM_USER chưa khóa mới trả `editableQuestions` để sửa trên W33).
 */
export interface QuizEditableOptionDto {
  optionKey: QuizOptionKey;
  contentText: string;
  isCorrect: boolean;
}

export interface QuizEditableQuestionDto {
  id: string;
  orderIndex: number;
  customPrompt: string;
  customExplanation: string | null;
  difficulty: QuestionDifficulty;
  points: number;
  options: QuizEditableOptionDto[];
}

export interface QuizDetailDto extends QuizListItemDto {
  activeAttempt: ActiveQuizAttemptSummaryDto | null;
  editableQuestions: QuizEditableQuestionDto[] | null;
}

export interface QuizAttemptReviewItemDto {
  quizQuestionId: string;
  orderIndex: number;
  promptMarkdown: string;
  difficulty: QuestionDifficulty;
  points: number;
  selectedOptionKey: QuizOptionKey | null;
  correctOptionKey: QuizOptionKey;
  isCorrect: boolean;
  explanationMarkdown: string | null;
  options: Array<{
    optionKey: QuizOptionKey;
    contentText: string;
    isCorrect: boolean;
  }>;
}

/**
 * DTO lượt làm bài:
 * - Khi `status === "IN_PROGRESS"`: chỉ có `questions` (KHÔNG có `isCorrect` / lời giải), `review = null`.
 * - Khi `status === "SUBMITTED"`: có điểm, XP và `review` chữa bài chi tiết.
 */
export interface QuizAttemptDetailDto {
  attemptId: string;
  quizId: string;
  assignmentId?: string | null;
  quizTitle: string;
  quizSource: QuizSource;
  gradeName: string;
  status: QuizAttemptStatus;
  totalQuestions: number;
  correctCount: number;
  score10: number;
  xpAwarded: number;
  xpNote: string | null;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  answersHiddenUntilDueAt?: string | null;
  questions: QuizPlayQuestionDto[] | null;
  review: QuizAttemptReviewItemDto[] | null;
}

export interface QuizAttemptSummaryDto {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  quizSource: QuizSource;
  gradeName: string;
  status: QuizAttemptStatus;
  correctCount: number;
  totalQuestions: number;
  score10: number;
  xpAwarded: number;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
}

export interface QuizSubmitResultDto extends QuizAttemptDetailDto {
  streakBonusAwarded: number;
  totalXpAfter: number;
  xpCappedDaily: boolean;
}

// ============================================================================
// Admin Question Bank & Public Quiz Moderation (W41*)
// ============================================================================

export interface AdminBankOptionDto {
  id: string;
  optionKey: QuizOptionKey;
  contentText: string;
  isCorrect: boolean;
  sortOrder: number;
}

export interface AdminBankQuestionDto {
  id: string;
  gradeId: string;
  gradeCode: string;
  gradeName: string;
  topicId: string;
  topicTitle: string;
  difficulty: QuestionDifficulty;
  accessTier: AccessTier;
  promptMarkdown: string;
  explanationMarkdown: string;
  isApproved: boolean;
  isActive: boolean;
  supersededById: string | null;
  createdBy: string;
  creatorDisplayName: string;
  usedInAttemptsCount: number;
  isImmutableDueToAttempts: boolean;
  createdAt: string;
  options: AdminBankOptionDto[];
}

export interface AdminUpdateBankQuestionResultDto {
  question: AdminBankQuestionDto;
  supersededOldQuestionId: string | null;
}

export interface AdminPendingPublicQuizDto {
  id: string;
  title: string;
  description: string | null;
  gradeName: string;
  creatorId: string;
  creatorDisplayName: string;
  questionCount: number;
  status: QuizStatus;
  visibility: QuizVisibility;
  createdAt: string;
  questions: QuizEditableQuestionDto[];
}
