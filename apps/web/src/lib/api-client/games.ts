import type {
  ActiveGameSessionSummaryDto,
  AdminGameLevelDetailDto,
  AdminGameLevelListItemDto,
  GameAnswerSubmissionResultDto,
  GameHintResponseDto,
  GameLevelListItemDto,
  GameSessionDetailDto,
  GameSessionResultDto,
} from "@learnchemix/api-contracts";
import type {
  AdminCreateGameLevelRequest,
  AdminGameLevelsQuery,
  AdminReplaceGameStepsRequest,
  AdminUpdateGameLevelRequest,
  AdminUpdateGameLevelStatusRequest,
  GameLevelsListQuery,
  SubmitGameAnswerRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

// --- Learner Game Engine APIs ---

export function fetchGameLevels(
  accessToken: string,
  query: Partial<GameLevelsListQuery> = {},
): Promise<ApiResult<GameLevelListItemDto[]>> {
  return apiRequest<GameLevelListItemDto[]>("/games/levels", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeCode: query.gradeCode,
      topicId: query.topicId,
      difficulty: query.difficulty,
      search: query.search,
    },
  });
}

export function fetchActiveGameSession(
  accessToken: string,
): Promise<ApiResult<ActiveGameSessionSummaryDto | null>> {
  return apiRequest<ActiveGameSessionSummaryDto | null>(
    "/games/sessions/active",
    { accessToken },
  );
}

export function startOrResumeGameSession(
  accessToken: string,
  levelId: string,
): Promise<ApiResult<GameSessionDetailDto>> {
  return apiRequest<GameSessionDetailDto>(
    `/games/levels/${encodeURIComponent(levelId)}/sessions`,
    {
      method: "POST",
      accessToken,
    },
  );
}

export function fetchGameSessionDetail(
  accessToken: string,
  sessionId: string,
): Promise<ApiResult<GameSessionDetailDto>> {
  return apiRequest<GameSessionDetailDto>(
    `/games/sessions/${encodeURIComponent(sessionId)}`,
    { accessToken },
  );
}

export function submitGameAnswer(
  accessToken: string,
  sessionId: string,
  body: SubmitGameAnswerRequest,
): Promise<ApiResult<GameAnswerSubmissionResultDto>> {
  return apiRequest<GameAnswerSubmissionResultDto>(
    `/games/sessions/${encodeURIComponent(sessionId)}/answers`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function requestGameHint(
  accessToken: string,
  sessionId: string,
): Promise<ApiResult<GameHintResponseDto>> {
  return apiRequest<GameHintResponseDto>(
    `/games/sessions/${encodeURIComponent(sessionId)}/hints`,
    {
      method: "POST",
      accessToken,
    },
  );
}

export function abandonGameSession(
  accessToken: string,
  sessionId: string,
): Promise<ApiResult<{ sessionId: string; status: string }>> {
  return apiRequest<{ sessionId: string; status: string }>(
    `/games/sessions/${encodeURIComponent(sessionId)}/abandon`,
    {
      method: "POST",
      accessToken,
    },
  );
}

export function fetchGameSessionResult(
  accessToken: string,
  sessionId: string,
): Promise<ApiResult<GameSessionResultDto>> {
  return apiRequest<GameSessionResultDto>(
    `/games/sessions/${encodeURIComponent(sessionId)}/result`,
    { accessToken },
  );
}

// --- Admin CMS Games APIs (W30) ---

export function fetchAdminGameLevels(
  accessToken: string,
  query: Partial<AdminGameLevelsQuery> = {},
): Promise<ApiResult<AdminGameLevelListItemDto[]>> {
  return apiRequest<AdminGameLevelListItemDto[]>("/admin/games/levels", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      topicId: query.topicId,
      difficulty: query.difficulty,
      status: query.status,
      search: query.search,
    },
  });
}

export function fetchAdminGameLevelDetail(
  accessToken: string,
  levelId: string,
): Promise<ApiResult<AdminGameLevelDetailDto>> {
  return apiRequest<AdminGameLevelDetailDto>(
    `/admin/games/levels/${encodeURIComponent(levelId)}`,
    { accessToken },
  );
}

export function createAdminGameLevel(
  accessToken: string,
  body: AdminCreateGameLevelRequest,
): Promise<ApiResult<AdminGameLevelDetailDto>> {
  return apiRequest<AdminGameLevelDetailDto>("/admin/games/levels", {
    method: "POST",
    accessToken,
    body,
  });
}

export function updateAdminGameLevel(
  accessToken: string,
  levelId: string,
  body: AdminUpdateGameLevelRequest,
): Promise<ApiResult<AdminGameLevelDetailDto>> {
  return apiRequest<AdminGameLevelDetailDto>(
    `/admin/games/levels/${encodeURIComponent(levelId)}`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function replaceAdminGameSteps(
  accessToken: string,
  levelId: string,
  body: AdminReplaceGameStepsRequest,
): Promise<ApiResult<AdminGameLevelDetailDto>> {
  return apiRequest<AdminGameLevelDetailDto>(
    `/admin/games/levels/${encodeURIComponent(levelId)}/steps`,
    {
      method: "PUT",
      accessToken,
      body,
    },
  );
}

export function updateAdminGameLevelStatus(
  accessToken: string,
  levelId: string,
  body: AdminUpdateGameLevelStatusRequest,
): Promise<ApiResult<AdminGameLevelDetailDto>> {
  return apiRequest<AdminGameLevelDetailDto>(
    `/admin/games/levels/${encodeURIComponent(levelId)}/status`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}
