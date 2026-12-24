import type {
  QuestionDifficulty,
  QuizAttemptStatus,
  QuizDifficultyFilter,
  QuizSource,
  QuizStatus,
  QuizVisibility,
} from "@learnchemix/api-contracts";

export const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  RECOGNITION: "Nhận biết",
  UNDERSTANDING: "Thông hiểu",
  APPLICATION: "Vận dụng",
  HIGH_APPLICATION: "Vận dụng cao (Premium)",
};

export const DIFFICULTY_FILTER_LABELS: Record<QuizDifficultyFilter, string> = {
  MIXED: "Trộn nhiều mức độ",
  RECOGNITION: "Nhận biết",
  UNDERSTANDING: "Thông hiểu",
  APPLICATION: "Vận dụng",
  HIGH_APPLICATION: "Vận dụng cao (Premium)",
};

export const QUIZ_SOURCE_LABELS: Record<QuizSource, string> = {
  RANDOM_GENERATED: "Sinh ngẫu nhiên",
  CUSTOM_USER: "Tự soạn",
  TEACHER_CURATED: "Biên soạn chuẩn",
};

export const QUIZ_VISIBILITY_LABELS: Record<QuizVisibility, string> = {
  PRIVATE: "Riêng tư",
  GROUP_ONLY: "Chỉ trong nhóm",
  PUBLIC: "Công khai",
};

export const QUIZ_STATUS_LABELS: Record<QuizStatus, string> = {
  DRAFT: "Bản nháp",
  IN_REVIEW: "Chờ kiểm duyệt",
  PUBLISHED: "Đã xuất bản",
  ARCHIVED: "Đã lưu trữ",
};

export const ATTEMPT_STATUS_LABELS: Record<QuizAttemptStatus, string> = {
  IN_PROGRESS: "Đang làm bài",
  SUBMITTED: "Đã nộp bài",
  TIMED_OUT: "Hết giờ / Kết thúc",
};

export function formatRemainingTime(expiresAtIso: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000),
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
