import type {
  ActiveQuizAttemptSummaryDto,
  AdminBankQuestionDto,
  AdminPendingPublicQuizDto,
  AdminUpdateBankQuestionResultDto,
  BankAvailabilityDto,
  QuizAttemptDetailDto,
  QuizAttemptSummaryDto,
  QuizDetailDto,
  QuizListItemDto,
  QuizQuotasDto,
  QuizStatus,
  QuizSubmitResultDto,
  QuizVisibility,
} from "@learnchemix/api-contracts";
import type {
  AdminApproveBankQuestionRequest,
  AdminCreateBankQuestionRequest,
  AdminModeratePublicQuizRequest,
  AdminQuestionBankQuery,
  AdminUpdateBankQuestionRequest,
  CreateCustomQuizRequest,
  GenerateRandomQuizRequest,
  QuizzesListQuery,
  SubmitQuizAttemptRequest,
  UpdateCustomQuizRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

// ============================================================================
// Learner & Teacher Quiz APIs (W31, W32, W33, W40*)
// ============================================================================

export function fetchQuizQuotas(
  accessToken: string,
): Promise<ApiResult<QuizQuotasDto>> {
  return apiRequest<QuizQuotasDto>("/quizzes/quotas", { accessToken });
}

export function fetchBankAvailability(
  accessToken: string,
  params: {
    gradeId: string;
    topicIds?: string[];
    difficultyFilter?: string;
  },
): Promise<ApiResult<BankAvailabilityDto>> {
  const qs = new URLSearchParams();
  qs.set("gradeId", params.gradeId);
  if (params.difficultyFilter) {
    qs.set("difficultyFilter", params.difficultyFilter);
  }
  for (const tid of params.topicIds ?? []) {
    qs.append("topicIds", tid);
  }
  return apiRequest<BankAvailabilityDto>(
    `/quizzes/bank-availability?${qs.toString()}`,
    { accessToken },
  );
}

export function fetchQuizzes(
  accessToken: string,
  query: Partial<QuizzesListQuery> = {},
): Promise<ApiResult<QuizListItemDto[]>> {
  return apiRequest<QuizListItemDto[]>("/quizzes", {
    accessToken,
    query: {
      scope: query.scope ?? "mine",
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      quizSource: query.quizSource,
      search: query.search,
    },
  });
}

export function fetchQuizDetail(
  accessToken: string,
  quizId: string,
): Promise<ApiResult<QuizDetailDto>> {
  return apiRequest<QuizDetailDto>(`/quizzes/${encodeURIComponent(quizId)}`, {
    accessToken,
  });
}

export function generateRandomQuiz(
  accessToken: string,
  body: GenerateRandomQuizRequest,
): Promise<ApiResult<QuizDetailDto>> {
  return apiRequest<QuizDetailDto>("/quizzes/generate", {
    method: "POST",
    accessToken,
    body,
  });
}

export function createCustomQuiz(
  accessToken: string,
  body: CreateCustomQuizRequest,
): Promise<ApiResult<QuizDetailDto>> {
  return apiRequest<QuizDetailDto>("/quizzes/custom", {
    method: "POST",
    accessToken,
    body,
  });
}

export function updateCustomQuiz(
  accessToken: string,
  quizId: string,
  body: UpdateCustomQuizRequest,
): Promise<ApiResult<QuizDetailDto>> {
  return apiRequest<QuizDetailDto>(`/quizzes/${encodeURIComponent(quizId)}`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function cloneQuiz(
  accessToken: string,
  quizId: string,
): Promise<ApiResult<QuizDetailDto>> {
  return apiRequest<QuizDetailDto>(
    `/quizzes/${encodeURIComponent(quizId)}/clone`,
    {
      method: "POST",
      accessToken,
    },
  );
}

export function archiveQuiz(
  accessToken: string,
  quizId: string,
): Promise<ApiResult<{ archived: true; quizId: string }>> {
  return apiRequest<{ archived: true; quizId: string }>(
    `/quizzes/${encodeURIComponent(quizId)}`,
    {
      method: "DELETE",
      accessToken,
    },
  );
}

export function fetchActiveQuizAttempt(
  accessToken: string,
): Promise<ApiResult<ActiveQuizAttemptSummaryDto | null>> {
  return apiRequest<ActiveQuizAttemptSummaryDto | null>(
    "/quiz-attempts/active",
    { accessToken },
  );
}

export function fetchMyQuizAttempts(
  accessToken: string,
  page = 1,
  limit = 15,
): Promise<ApiResult<QuizAttemptSummaryDto[]>> {
  return apiRequest<QuizAttemptSummaryDto[]>("/quiz-attempts/me", {
    accessToken,
    query: { page, limit },
  });
}

export function startOrResumeQuizAttempt(
  accessToken: string,
  quizId: string,
  assignmentId?: string,
): Promise<ApiResult<QuizAttemptDetailDto>> {
  return apiRequest<QuizAttemptDetailDto>(
    `/quizzes/${encodeURIComponent(quizId)}/attempts`,
    {
      method: "POST",
      accessToken,
      body: assignmentId ? { assignmentId } : undefined,
    },
  );
}

export function fetchQuizAttemptDetail(
  accessToken: string,
  attemptId: string,
): Promise<ApiResult<QuizAttemptDetailDto>> {
  return apiRequest<QuizAttemptDetailDto>(
    `/quiz-attempts/${encodeURIComponent(attemptId)}`,
    { accessToken },
  );
}

export function submitQuizAttempt(
  accessToken: string,
  attemptId: string,
  body: SubmitQuizAttemptRequest,
): Promise<ApiResult<QuizSubmitResultDto>> {
  return apiRequest<QuizSubmitResultDto>(
    `/quiz-attempts/${encodeURIComponent(attemptId)}/submit`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function abandonQuizAttempt(
  accessToken: string,
  attemptId: string,
): Promise<ApiResult<{ abandoned: true; attemptId: string }>> {
  return apiRequest<{ abandoned: true; attemptId: string }>(
    `/quiz-attempts/${encodeURIComponent(attemptId)}/abandon`,
    {
      method: "POST",
      accessToken,
    },
  );
}

// ============================================================================
// Admin Question Bank & Public Quiz Moderation APIs (W41*)
// ============================================================================

export function fetchAdminQuestionBank(
  accessToken: string,
  query: Partial<AdminQuestionBankQuery> = {},
): Promise<ApiResult<AdminBankQuestionDto[]>> {
  return apiRequest<AdminBankQuestionDto[]>("/admin/question-bank", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      topicId: query.topicId,
      difficulty: query.difficulty,
      accessTier: query.accessTier,
      isApproved:
        query.isApproved !== undefined ? String(query.isApproved) : undefined,
      isActive:
        query.isActive !== undefined ? String(query.isActive) : undefined,
      search: query.search,
    },
  });
}

export function createAdminBankQuestion(
  accessToken: string,
  body: AdminCreateBankQuestionRequest,
): Promise<ApiResult<AdminBankQuestionDto>> {
  return apiRequest<AdminBankQuestionDto>("/admin/question-bank", {
    method: "POST",
    accessToken,
    body,
  });
}

export function updateAdminBankQuestion(
  accessToken: string,
  id: string,
  body: AdminUpdateBankQuestionRequest,
): Promise<ApiResult<AdminUpdateBankQuestionResultDto>> {
  return apiRequest<AdminUpdateBankQuestionResultDto>(
    `/admin/question-bank/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function approveAdminBankQuestion(
  accessToken: string,
  id: string,
  body: AdminApproveBankQuestionRequest,
): Promise<ApiResult<AdminBankQuestionDto>> {
  return apiRequest<AdminBankQuestionDto>(
    `/admin/question-bank/${encodeURIComponent(id)}/approve`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function deactivateAdminBankQuestion(
  accessToken: string,
  id: string,
): Promise<ApiResult<AdminBankQuestionDto>> {
  return apiRequest<AdminBankQuestionDto>(
    `/admin/question-bank/${encodeURIComponent(id)}/deactivate`,
    {
      method: "PATCH",
      accessToken,
    },
  );
}

export function fetchAdminPendingPublicQuizzes(
  accessToken: string,
  page = 1,
  limit = 20,
): Promise<ApiResult<AdminPendingPublicQuizDto[]>> {
  return apiRequest<AdminPendingPublicQuizDto[]>("/admin/quizzes/pending", {
    accessToken,
    query: { page, limit },
  });
}

export function moderateAdminPublicQuiz(
  accessToken: string,
  quizId: string,
  body: AdminModeratePublicQuizRequest,
): Promise<
  ApiResult<{ quizId: string; status: QuizStatus; visibility: QuizVisibility }>
> {
  return apiRequest<{
    quizId: string;
    status: QuizStatus;
    visibility: QuizVisibility;
  }>(`/admin/quizzes/${encodeURIComponent(quizId)}/moderate`, {
    method: "PATCH",
    accessToken,
    body,
  });
}
