import type {
  AssignmentStatus,
  AssignmentSubmissionStatus,
  GradebookExportJobDto,
  GroupAssignmentItemDto,
  GroupMembershipStatus,
  StudentAssignmentItemDto,
  StudyGroupDetailDto,
  StudyGroupSummaryDto,
  TeacherAssignableTargetsDto,
  TeacherClassGradebookDto,
} from "@learnchemix/api-contracts";
import type {
  CreateStudyGroupRequest,
  CreateTeacherAssignmentRequest,
  DecideGroupMemberRequest,
  GroupsListQuery,
  JoinGroupByCodeRequest,
  StudentAssignmentsQuery,
  UpdateAssignmentStatusRequest,
  UpdateGroupSettingsRequest,
  UpdateSubmissionFeedbackRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

// ============================================================================
// Study Groups APIs (W07, W22)
// ============================================================================

export function fetchMyGroups(
  accessToken: string,
  query: Partial<GroupsListQuery> = {},
): Promise<ApiResult<StudyGroupSummaryDto[]>> {
  return apiRequest<StudyGroupSummaryDto[]>("/groups", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      search: query.search,
    },
  });
}

export function createStudyGroup(
  accessToken: string,
  body: CreateStudyGroupRequest,
): Promise<ApiResult<StudyGroupSummaryDto>> {
  return apiRequest<StudyGroupSummaryDto>("/groups", {
    method: "POST",
    accessToken,
    body,
  });
}

export function joinGroupByCode(
  accessToken: string,
  body: JoinGroupByCodeRequest,
): Promise<
  ApiResult<{
    group: StudyGroupSummaryDto;
    membershipStatus: GroupMembershipStatus;
  }>
> {
  return apiRequest<{
    group: StudyGroupSummaryDto;
    membershipStatus: GroupMembershipStatus;
  }>("/groups/join", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchGroupDetail(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<StudyGroupDetailDto>> {
  return apiRequest<StudyGroupDetailDto>(
    `/groups/${encodeURIComponent(groupId)}`,
    { accessToken },
  );
}

export function updateGroupSettings(
  accessToken: string,
  groupId: string,
  body: UpdateGroupSettingsRequest,
): Promise<ApiResult<StudyGroupSummaryDto>> {
  return apiRequest<StudyGroupSummaryDto>(
    `/groups/${encodeURIComponent(groupId)}/settings`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function rotateGroupInviteCode(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<{ groupId: string; inviteCode: string }>> {
  return apiRequest<{ groupId: string; inviteCode: string }>(
    `/groups/${encodeURIComponent(groupId)}/invite-code/rotate`,
    {
      method: "POST",
      accessToken,
    },
  );
}

export function decideGroupMember(
  accessToken: string,
  groupId: string,
  memberId: string,
  body: DecideGroupMemberRequest,
): Promise<
  ApiResult<{ memberId: string; membershipStatus: GroupMembershipStatus }>
> {
  return apiRequest<{
    memberId: string;
    membershipStatus: GroupMembershipStatus;
  }>(
    `/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function leaveStudyGroup(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<{ left: true; groupId: string }>> {
  return apiRequest<{ left: true; groupId: string }>(
    `/groups/${encodeURIComponent(groupId)}/leave`,
    {
      method: "POST",
      accessToken,
    },
  );
}

// ============================================================================
// Student Assignments APIs (W01, W07)
// ============================================================================

export function fetchStudentAssignments(
  accessToken: string,
  query: Partial<StudentAssignmentsQuery> = {},
): Promise<ApiResult<StudentAssignmentItemDto[]>> {
  return apiRequest<StudentAssignmentItemDto[]>("/assignments/me", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      onlyOpen:
        query.onlyOpen !== undefined ? String(query.onlyOpen) : undefined,
    },
  });
}

export function syncStudentAssignmentSubmission(
  accessToken: string,
  assignmentId: string,
): Promise<
  ApiResult<{
    assignmentId: string;
    status: AssignmentSubmissionStatus;
    score10: number | null;
  }>
> {
  return apiRequest<{
    assignmentId: string;
    status: AssignmentSubmissionStatus;
    score10: number | null;
  }>(`/assignments/${encodeURIComponent(assignmentId)}/sync-submission`, {
    method: "POST",
    accessToken,
  });
}

// ============================================================================
// Verified Teacher Space APIs (W34, W37, W38)
// ============================================================================

export function fetchTeacherClasses(
  accessToken: string,
  query: Partial<GroupsListQuery> = {},
): Promise<ApiResult<StudyGroupSummaryDto[]>> {
  return apiRequest<StudyGroupSummaryDto[]>("/teachers/classes", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      search: query.search,
    },
  });
}

export function createTeacherClass(
  accessToken: string,
  body: CreateStudyGroupRequest,
): Promise<ApiResult<StudyGroupSummaryDto>> {
  return apiRequest<StudyGroupSummaryDto>("/teachers/classes", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchTeacherAssignableTargets(
  accessToken: string,
): Promise<ApiResult<TeacherAssignableTargetsDto>> {
  return apiRequest<TeacherAssignableTargetsDto>(
    "/teachers/assignable-targets",
    { accessToken },
  );
}

export function createTeacherAssignment(
  accessToken: string,
  body: CreateTeacherAssignmentRequest,
): Promise<ApiResult<GroupAssignmentItemDto>> {
  return apiRequest<GroupAssignmentItemDto>("/teachers/assignments", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchTeacherClassGradebook(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<TeacherClassGradebookDto>> {
  return apiRequest<TeacherClassGradebookDto>(
    `/teachers/classes/${encodeURIComponent(groupId)}/gradebook`,
    { accessToken },
  );
}

export function updateTeacherAssignmentStatus(
  accessToken: string,
  assignmentId: string,
  body: UpdateAssignmentStatusRequest,
): Promise<ApiResult<{ assignmentId: string; status: AssignmentStatus }>> {
  return apiRequest<{ assignmentId: string; status: AssignmentStatus }>(
    `/teachers/assignments/${encodeURIComponent(assignmentId)}/status`,
    {
      method: "PATCH",
      accessToken,
      body,
    },
  );
}

export function updateTeacherSubmissionFeedback(
  accessToken: string,
  submissionId: string,
  body: UpdateSubmissionFeedbackRequest,
): Promise<ApiResult<{ submissionId: string; teacherFeedback: string | null }>> {
  return apiRequest<{
    submissionId: string;
    teacherFeedback: string | null;
  }>(`/teachers/submissions/${encodeURIComponent(submissionId)}/feedback`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function requestTeacherGradebookExport(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<GradebookExportJobDto>> {
  return apiRequest<GradebookExportJobDto>(
    `/teachers/classes/${encodeURIComponent(groupId)}/export`,
    {
      method: "POST",
      accessToken,
    },
  );
}

export function fetchTeacherExportStatus(
  accessToken: string,
  jobId: string,
): Promise<ApiResult<GradebookExportJobDto>> {
  return apiRequest<GradebookExportJobDto>(
    `/teachers/exports/${encodeURIComponent(jobId)}`,
    { accessToken },
  );
}
