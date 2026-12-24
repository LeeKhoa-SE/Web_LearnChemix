import type {
  AdminAuditLogDto,
  AdminUserListItemDto,
  CurrentUserDto,
  DeleteAccountResponseDto,
  ForgotPasswordResponseDto,
  GradeDto,
  ParentalConsentDto,
  ParentalConsentEligibilityDto,
  ParentalConsentVerifyResponseDto,
  RegisterResponseDto,
  RoleDefinitionDto,
  TeacherOverviewDto,
  TeacherProfileDto,
  UserDataExportDto,
  UserPreferencesDto,
} from "@learnchemix/api-contracts";
import type {
  AdminAuditLogsQuery,
  AdminTeacherDecisionRequest,
  AdminUpdateUserRolesRequest,
  AdminUpdateUserStatusRequest,
  AdminUsersQuery,
  DeleteAccountRequest,
  ForgotPasswordRequest,
  RegisterRequest,
  RequestParentalConsentRequest,
  UpdateUserPreferencesRequest,
  UpdateUserProfileRequest,
  UpsertTeacherProfileRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchGrades(): Promise<ApiResult<GradeDto[]>> {
  return apiRequest<GradeDto[]>("/curriculum/grades");
}

export function registerAccount(
  body: RegisterRequest,
): Promise<ApiResult<RegisterResponseDto>> {
  return apiRequest<RegisterResponseDto>("/auth/register", {
    method: "POST",
    body,
  });
}

export function requestPasswordReset(
  body: ForgotPasswordRequest,
): Promise<ApiResult<ForgotPasswordResponseDto>> {
  return apiRequest<ForgotPasswordResponseDto>("/auth/forgot-password", {
    method: "POST",
    body,
  });
}

export function fetchCurrentUser(
  accessToken: string,
): Promise<ApiResult<CurrentUserDto>> {
  return apiRequest<CurrentUserDto>("/auth/me", { accessToken });
}

export function updateMyProfile(
  accessToken: string,
  body: UpdateUserProfileRequest,
): Promise<ApiResult<CurrentUserDto>> {
  return apiRequest<CurrentUserDto>("/users/me", {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function updateMyPreferences(
  accessToken: string,
  body: UpdateUserPreferencesRequest,
): Promise<ApiResult<UserPreferencesDto>> {
  return apiRequest<UserPreferencesDto>("/users/me/preferences", {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function requestParentalConsent(
  accessToken: string,
  body: RequestParentalConsentRequest,
): Promise<ApiResult<ParentalConsentDto>> {
  return apiRequest<ParentalConsentDto>("/parental-consent/request", {
    method: "POST",
    accessToken,
    body,
  });
}

export function verifyParentalConsentToken(
  token: string,
): Promise<ApiResult<ParentalConsentVerifyResponseDto>> {
  return apiRequest<ParentalConsentVerifyResponseDto>(
    "/parental-consent/verify",
    {
      method: "POST",
      body: { token },
    },
  );
}

export function revokeParentalConsent(
  accessToken: string,
): Promise<ApiResult<ParentalConsentDto>> {
  return apiRequest<ParentalConsentDto>("/parental-consent/revoke", {
    method: "POST",
    accessToken,
  });
}

export function fetchPaymentEligibility(
  accessToken: string,
): Promise<ApiResult<ParentalConsentEligibilityDto>> {
  return apiRequest<ParentalConsentEligibilityDto>(
    "/parental-consent/payment-eligibility",
    { accessToken },
  );
}

export function upsertMyTeacherProfile(
  accessToken: string,
  body: UpsertTeacherProfileRequest,
): Promise<ApiResult<TeacherProfileDto>> {
  return apiRequest<TeacherProfileDto>("/teachers/profile", {
    method: "PUT",
    accessToken,
    body,
  });
}

export function fetchTeacherOverview(
  accessToken: string,
): Promise<ApiResult<TeacherOverviewDto>> {
  return apiRequest<TeacherOverviewDto>("/teachers/overview", { accessToken });
}

export function fetchAdminUsers(
  accessToken: string,
  query: Partial<AdminUsersQuery>,
): Promise<ApiResult<AdminUserListItemDto[]>> {
  return apiRequest<AdminUserListItemDto[]>("/admin/users", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      search: query.search,
      role: query.role,
      status: query.status,
      teacherVerificationStatus: query.teacherVerificationStatus,
    },
  });
}

export function updateAdminUserStatus(
  accessToken: string,
  userId: string,
  body: AdminUpdateUserStatusRequest,
): Promise<ApiResult<AdminUserListItemDto>> {
  return apiRequest<AdminUserListItemDto>(`/admin/users/${userId}/status`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function verifyAdminTeacher(
  accessToken: string,
  userId: string,
  body: AdminTeacherDecisionRequest,
): Promise<ApiResult<TeacherProfileDto>> {
  return apiRequest<TeacherProfileDto>(`/admin/teachers/${userId}/verify`, {
    method: "POST",
    accessToken,
    body,
  });
}

export function rejectAdminTeacher(
  accessToken: string,
  userId: string,
  body: AdminTeacherDecisionRequest,
): Promise<ApiResult<TeacherProfileDto>> {
  return apiRequest<TeacherProfileDto>(`/admin/teachers/${userId}/reject`, {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchAdminRoles(
  accessToken: string,
): Promise<ApiResult<RoleDefinitionDto[]>> {
  return apiRequest<RoleDefinitionDto[]>("/admin/roles", { accessToken });
}

export function updateAdminUserRoles(
  accessToken: string,
  userId: string,
  body: AdminUpdateUserRolesRequest,
): Promise<ApiResult<AdminUserListItemDto>> {
  return apiRequest<AdminUserListItemDto>(`/admin/users/${userId}/roles`, {
    method: "PUT",
    accessToken,
    body,
  });
}

export function fetchAdminAuditLogs(
  accessToken: string,
  query: Partial<AdminAuditLogsQuery>,
): Promise<ApiResult<AdminAuditLogDto[]>> {
  return apiRequest<AdminAuditLogDto[]>("/admin/audit-logs", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      actionCode: query.actionCode,
      entityType: query.entityType,
      adminUserId: query.adminUserId,
    },
  });
}

export function exportMyUserData(
  accessToken: string,
): Promise<ApiResult<UserDataExportDto>> {
  return apiRequest<UserDataExportDto>("/users/me/export", { accessToken });
}

export function requestMyAccountDeletion(
  accessToken: string,
  body: DeleteAccountRequest,
): Promise<ApiResult<DeleteAccountResponseDto>> {
  return apiRequest<DeleteAccountResponseDto>("/users/me/delete-request", {
    method: "POST",
    accessToken,
    body,
  });
}
