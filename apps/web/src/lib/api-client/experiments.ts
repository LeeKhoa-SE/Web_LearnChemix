import type {
  AdminExperimentDetailDto,
  AdminExperimentListItemDto,
  AdminExperimentMediaDto,
  ExperimentDetailDto,
  ExperimentListItemDto,
  ExperimentStepQuickCheckResultDto,
  ExperimentViewSummaryDto,
} from "@learnchemix/api-contracts";
import type {
  AdminCreateExperimentMediaRequest,
  AdminCreateExperimentRequest,
  AdminExperimentsQuery,
  AdminReplaceExperimentStepsRequest,
  AdminUpdateExperimentRequest,
  AdminUpdateExperimentStatusRequest,
  ExperimentsListQuery,
  RecordExperimentViewRequest,
  SubmitQuickCheckRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchExperiments(
  accessToken: string,
  query: Partial<ExperimentsListQuery> = {},
): Promise<ApiResult<ExperimentListItemDto[]>> {
  return apiRequest<ExperimentListItemDto[]>("/experiments", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      gradeCode: query.gradeCode,
      topicId: query.topicId,
      mode: query.mode,
      search: query.search,
    },
  });
}

export function fetchExperimentDetail(
  accessToken: string,
  slug: string,
): Promise<ApiResult<ExperimentDetailDto>> {
  return apiRequest<ExperimentDetailDto>(
    `/experiments/${encodeURIComponent(slug)}`,
    { accessToken },
  );
}

export function submitExperimentStepQuickCheck(
  accessToken: string,
  slug: string,
  stepId: string,
  body: SubmitQuickCheckRequest,
): Promise<ApiResult<ExperimentStepQuickCheckResultDto>> {
  return apiRequest<ExperimentStepQuickCheckResultDto>(
    `/experiments/${encodeURIComponent(slug)}/steps/${stepId}/quick-check`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function recordExperimentView(
  accessToken: string,
  slug: string,
  body: RecordExperimentViewRequest,
): Promise<ApiResult<ExperimentViewSummaryDto>> {
  return apiRequest<ExperimentViewSummaryDto>(
    `/experiments/${encodeURIComponent(slug)}/view`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

// --- Admin CMS Experiments ---
export function fetchAdminExperiments(
  accessToken: string,
  query: Partial<AdminExperimentsQuery> = {},
): Promise<ApiResult<AdminExperimentListItemDto[]>> {
  return apiRequest<AdminExperimentListItemDto[]>("/admin/content/experiments", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      topicId: query.topicId,
      mode: query.mode,
      status: query.status,
      search: query.search,
    },
  });
}

export function fetchAdminExperimentDetail(
  accessToken: string,
  experimentId: string,
): Promise<ApiResult<AdminExperimentDetailDto>> {
  return apiRequest<AdminExperimentDetailDto>(
    `/admin/content/experiments/${experimentId}`,
    { accessToken },
  );
}

export function createAdminExperiment(
  accessToken: string,
  body: AdminCreateExperimentRequest,
): Promise<ApiResult<AdminExperimentDetailDto>> {
  return apiRequest<AdminExperimentDetailDto>("/admin/content/experiments", {
    method: "POST",
    accessToken,
    body,
  });
}

export function updateAdminExperiment(
  accessToken: string,
  experimentId: string,
  body: AdminUpdateExperimentRequest,
): Promise<ApiResult<AdminExperimentDetailDto>> {
  return apiRequest<AdminExperimentDetailDto>(
    `/admin/content/experiments/${experimentId}`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function replaceAdminExperimentSteps(
  accessToken: string,
  experimentId: string,
  body: AdminReplaceExperimentStepsRequest,
): Promise<ApiResult<AdminExperimentDetailDto>> {
  return apiRequest<AdminExperimentDetailDto>(
    `/admin/content/experiments/${experimentId}/steps`,
    {
      method: "PUT",
      accessToken,
      body,
    },
  );
}

export function addAdminExperimentMedia(
  accessToken: string,
  experimentId: string,
  body: AdminCreateExperimentMediaRequest,
): Promise<ApiResult<AdminExperimentMediaDto>> {
  return apiRequest<AdminExperimentMediaDto>(
    `/admin/content/experiments/${experimentId}/media`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function deleteAdminExperimentMedia(
  accessToken: string,
  experimentId: string,
  mediaId: string,
): Promise<ApiResult<{ deleted: true; mediaId: string }>> {
  return apiRequest<{ deleted: true; mediaId: string }>(
    `/admin/content/experiments/${experimentId}/media/${mediaId}`,
    {
      method: "DELETE",
      accessToken,
    },
  );
}

export function updateAdminExperimentStatus(
  accessToken: string,
  experimentId: string,
  body: AdminUpdateExperimentStatusRequest,
): Promise<ApiResult<AdminExperimentDetailDto>> {
  return apiRequest<AdminExperimentDetailDto>(
    `/admin/content/experiments/${experimentId}/status`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}
