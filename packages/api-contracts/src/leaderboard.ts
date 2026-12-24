import type { ActiveGameSessionSummaryDto } from "./games";
import type { StudentAssignmentItemDto } from "./groups-teachers";
import type { ActiveQuizAttemptSummaryDto } from "./quizzes";

export type XpSourceType =
  | "LESSON_COMPLETE"
  | "GAME_SESSION"
  | "QUIZ_ATTEMPT"
  | "GROUP_ROOM"
  | "STREAK_BONUS"
  | "ADMIN_ADJUST";

export type LeaderboardPeriod = "weekly" | "all";

export interface UserStreakDto {
  totalXp: number;
  currentStreakDays: number;
  longestStreakDays: number;
  lastStudyDate: string | null;
  weeklyStudyMinutes: number;
  studiedToday: boolean;
  updatedAt: string;
}

export interface XpTransactionDto {
  id: string;
  sourceType: XpSourceType;
  sourceId: string;
  xpDelta: number;
  note: string | null;
  createdAt: string;
}

/**
 * Mục trên Bảng xếp hạng toàn server (W21):
 * TUYỆT ĐỐI không chứa email, authUserId hay tên lớp cụ thể (01-bao-mat-va-tre-em.md, QD-24).
 */
export interface LeaderboardEntryDto {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  gradeName: string | null;
  currentStreakDays: number;
  xp: number;
}

export interface LeaderboardSelfRankDto {
  rank: number | null;
  xp: number;
  isListed: boolean;
  reasonIfUnlisted: string | null;
}

export interface GlobalLeaderboardResponseDto {
  period: LeaderboardPeriod;
  periodKey: string;
  entries: LeaderboardEntryDto[];
  me: LeaderboardSelfRankDto;
}

export interface StudentDashboardDto {
  streak: UserStreakDto;
  weeklyGoalMinutes: number;
  showOnGlobalLeaderboard: boolean;
  globalRankAll: number | null;
  globalRankWeekly: number | null;
  weeklyXp: number;
  completedLessonsCount: number;
  totalPublishedLessonsCount: number;
  completedExperimentsCount: number;
  completedGameLevelsCount: number;
  totalPublishedGameLevelsCount: number;
  activeGameSession: ActiveGameSessionSummaryDto | null;
  activeQuizAttempt: ActiveQuizAttemptSummaryDto | null;
  dueAssignments?: StudentAssignmentItemDto[];
  recentXpTransactions: XpTransactionDto[];
  recommendedLesson: {
    slug: string;
    title: string;
    gradeName: string;
    xpReward: number;
  } | null;
  recommendedGame: {
    id: string;
    title: string;
    gradeName: string;
    baseXp: number;
  } | null;
}

export interface AdminAdjustXpResultDto {
  userId: string;
  transactionId: string;
  xpDelta: number;
  newTotalXp: number;
  reason: string;
}

export interface RebuildLeaderboardResultDto {
  allTimeUsersIndexed: number;
  weeklyUsersIndexed: number;
  periodKey: string;
}
