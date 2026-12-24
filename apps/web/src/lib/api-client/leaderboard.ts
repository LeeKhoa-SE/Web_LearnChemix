import type {
  AdminAdjustXpResultDto,
  GlobalLeaderboardResponseDto,
  RebuildLeaderboardResultDto,
  StudentDashboardDto,
  UserStreakDto,
  XpTransactionDto,
} from "@learnchemix/api-contracts";
import type {
  AdminAdjustXpRequest,
  GlobalLeaderboardQuery,
  XpTransactionsQuery,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchStudentDashboard(
  accessToken: string,
): Promise<ApiResult<StudentDashboardDto>> {
  return apiRequest<StudentDashboardDto>("/users/me/dashboard", {
    accessToken,
  });
}

export function fetchMyStreak(
  accessToken: string,
): Promise<ApiResult<UserStreakDto>> {
  return apiRequest<UserStreakDto>("/streaks/me", { accessToken });
}

export function fetchMyXpTransactions(
  accessToken: string,
  query: Partial<XpTransactionsQuery> = {},
): Promise<ApiResult<XpTransactionDto[]>> {
  return apiRequest<XpTransactionDto[]>("/xp/me/transactions", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
    },
  });
}

export function fetchGlobalLeaderboard(
  accessToken: string,
  query: Partial<GlobalLeaderboardQuery> = {},
): Promise<ApiResult<GlobalLeaderboardResponseDto>> {
  return apiRequest<GlobalLeaderboardResponseDto>("/leaderboard/global", {
    accessToken,
    query: {
      period: query.period,
      gradeCode: query.gradeCode,
      page: query.page,
      limit: query.limit,
    },
  });
}

export function adminAdjustUserXp(
  accessToken: string,
  userId: string,
  body: AdminAdjustXpRequest,
): Promise<ApiResult<AdminAdjustXpResultDto>> {
  return apiRequest<AdminAdjustXpResultDto>(
    `/admin/users/${encodeURIComponent(userId)}/xp-adjust`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function adminRebuildLeaderboard(
  accessToken: string,
): Promise<ApiResult<RebuildLeaderboardResultDto>> {
  return apiRequest<RebuildLeaderboardResultDto>("/admin/leaderboard/rebuild", {
    method: "POST",
    accessToken,
  });
}
