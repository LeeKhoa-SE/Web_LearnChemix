import type {
  AdminLessonDetailDto,
  AdminLessonListItemDto,
  AdminLessonResourceDto,
  LessonDetailDto,
  LessonListItemDto,
  LessonProgressSummaryDto,
  LessonReaderDto,
  QuickCheckSubmitResultDto,
  SignedDownloadUrlDto,
  TopicDto,
} from "@learnchemix/api-contracts";
import type {
  AdminCreateLessonRequest,
  AdminCreateLessonResourceRequest,
  AdminCreateTopicRequest,
  AdminLessonsQuery,
  AdminReplaceLessonSectionsRequest,
  AdminUpdateLessonRequest,
  AdminUpdateLessonStatusRequest,
  LessonsListQuery,
  SubmitQuickCheckRequest,
  TopicsQuery,
  UpdateLessonProgressRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchTopics(
  query: Partial<TopicsQuery> = {},
): Promise<ApiResult<TopicDto[]>> {
  return apiRequest<TopicDto[]>("/curriculum/topics", {
    query: {
      gradeId: query.gradeId,
      gradeCode: query.gradeCode,
    },
  });
}

export function fetchLessons(
  accessToken: string,
  query: Partial<LessonsListQuery> = {},
): Promise<ApiResult<LessonListItemDto[]>> {
  return apiRequest<LessonListItemDto[]>("/lessons", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      gradeCode: query.gradeCode,
      topicId: query.topicId,
      search: query.search,
    },
  });
}

export function fetchLessonDetail(
  accessToken: string,
  slug: string,
): Promise<ApiResult<LessonDetailDto>> {
  return apiRequest<LessonDetailDto>(`/lessons/${encodeURIComponent(slug)}`, {
    accessToken,
  });
}

export function fetchLessonReader(
  accessToken: string,
  slug: string,
): Promise<ApiResult<LessonReaderDto>> {
  return apiRequest<LessonReaderDto>(
    `/lessons/${encodeURIComponent(slug)}/sections`,
    { accessToken },
  );
}

export function submitLessonQuickCheck(
  accessToken: string,
  slug: string,
  sectionId: string,
  body: SubmitQuickCheckRequest,
): Promise<ApiResult<QuickCheckSubmitResultDto>> {
  return apiRequest<QuickCheckSubmitResultDto>(
    `/lessons/${encodeURIComponent(slug)}/sections/${sectionId}/quick-check`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function updateLessonProgress(
  accessToken: string,
  slug: string,
  body: UpdateLessonProgressRequest,
): Promise<ApiResult<LessonProgressSummaryDto>> {
  return apiRequest<LessonProgressSummaryDto>(
    `/lessons/${encodeURIComponent(slug)}/progress`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function requestResourceSignedUrl(
  accessToken: string,
  resourceId: string,
): Promise<ApiResult<SignedDownloadUrlDto>> {
  return apiRequest<SignedDownloadUrlDto>(
    `/lessons/resources/${resourceId}/signed-url`,
    {
      method: "POST",
      accessToken,
    },
  );
}

// --- Admin CMS ---
export function fetchAdminTopics(
  accessToken: string,
): Promise<ApiResult<TopicDto[]>> {
  return apiRequest<TopicDto[]>("/admin/content/topics", { accessToken });
}

export function createAdminTopic(
  accessToken: string,
  body: AdminCreateTopicRequest,
): Promise<ApiResult<TopicDto>> {
  return apiRequest<TopicDto>("/admin/content/topics", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchAdminLessons(
  accessToken: string,
  query: Partial<AdminLessonsQuery> = {},
): Promise<ApiResult<AdminLessonListItemDto[]>> {
  return apiRequest<AdminLessonListItemDto[]>("/admin/content/lessons", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      topicId: query.topicId,
      status: query.status,
      search: query.search,
    },
  });
}

export function fetchAdminLessonDetail(
  accessToken: string,
  lessonId: string,
): Promise<ApiResult<AdminLessonDetailDto>> {
  return apiRequest<AdminLessonDetailDto>(`/admin/content/lessons/${lessonId}`, {
    accessToken,
  });
}

export function createAdminLesson(
  accessToken: string,
  body: AdminCreateLessonRequest,
): Promise<ApiResult<AdminLessonDetailDto>> {
  return apiRequest<AdminLessonDetailDto>("/admin/content/lessons", {
    method: "POST",
    accessToken,
    body,
  });
}

export function updateAdminLesson(
  accessToken: string,
  lessonId: string,
  body: AdminUpdateLessonRequest,
): Promise<ApiResult<AdminLessonDetailDto>> {
  return apiRequest<AdminLessonDetailDto>(`/admin/content/lessons/${lessonId}`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function replaceAdminLessonSections(
  accessToken: string,
  lessonId: string,
  body: AdminReplaceLessonSectionsRequest,
): Promise<ApiResult<AdminLessonDetailDto>> {
  return apiRequest<AdminLessonDetailDto>(
    `/admin/content/lessons/${lessonId}/sections`,
    {
      method: "PUT",
      accessToken,
      body,
    },
  );
}

export function addAdminLessonResource(
  accessToken: string,
  lessonId: string,
  body: AdminCreateLessonResourceRequest,
): Promise<ApiResult<AdminLessonResourceDto>> {
  return apiRequest<AdminLessonResourceDto>(
    `/admin/content/lessons/${lessonId}/resources`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function deleteAdminLessonResource(
  accessToken: string,
  lessonId: string,
  resourceId: string,
): Promise<ApiResult<{ deleted: true; resourceId: string }>> {
  return apiRequest<{ deleted: true; resourceId: string }>(
    `/admin/content/lessons/${lessonId}/resources/${resourceId}`,
    {
      method: "DELETE",
      accessToken,
    },
  );
}

export function updateAdminLessonStatus(
  accessToken: string,
  lessonId: string,
  body: AdminUpdateLessonStatusRequest,
): Promise<ApiResult<AdminLessonDetailDto>> {
  return apiRequest<AdminLessonDetailDto>(
    `/admin/content/lessons/${lessonId}/status`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}
