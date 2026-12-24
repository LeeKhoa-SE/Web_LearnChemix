export type EducationLevel = "THCS" | "THPT";

export type GradeCode =
  | "GRADE_8"
  | "GRADE_9"
  | "GRADE_10"
  | "GRADE_11"
  | "GRADE_12";

export type UserStatus = "ACTIVE" | "SUSPENDED" | "DELETED";

export type RoleCode =
  | "STUDENT"
  | "TEACHER"
  | "CONTENT_EDITOR"
  | "SUPPORT_AGENT"
  | "ANALYST"
  | "SUPER_ADMIN";

export type SelfRegisterRoleCode = "STUDENT" | "TEACHER";

export type AdminRoleCode =
  | "SUPER_ADMIN"
  | "CONTENT_EDITOR"
  | "SUPPORT_AGENT"
  | "ANALYST";

export type ParentalConsentStatus = "PENDING" | "VERIFIED" | "REVOKED";

export type TeacherVerificationStatus = "UNVERIFIED" | "PENDING" | "VERIFIED";

export type AdminAuditActionCode =
  | "UPDATE_ROLE"
  | "UPDATE_USER_STATUS"
  | "VERIFY_TEACHER"
  | "REJECT_TEACHER"
  | "ADJUST_XP"
  | "PUBLISH_LESSON"
  | "ARCHIVE_LESSON"
  | "PUBLISH_EXPERIMENT"
  | "ARCHIVE_EXPERIMENT"
  | "PUBLISH_GAME_LEVEL"
  | "ARCHIVE_GAME_LEVEL"
  | "APPROVE_QUESTION_BANK"
  | "SUPERSEDE_QUESTION_BANK"
  | "DEACTIVATE_QUESTION_BANK"
  | "MODERATE_PUBLIC_QUIZ"
  | "EXPORT_REPORT"
  | "HIDE_MESSAGE"
  | "CONFIRM_BANK_QR_PAYMENT"
  | "REFUND_PAYMENT"
  | "UPDATE_TICKET"
  | "RESOLVE_CONTENT_REPORT"
  | "UPDATE_AD_PLACEMENT"
  | "MANAGE_AD_CAMPAIGN";

export interface GradeDto {
  id: string;
  code: GradeCode;
  name: string;
  level: EducationLevel;
  sortOrder: number;
}

export interface UserPreferencesDto {
  weeklyGoalMinutes: number;
  notifyStudyReminder: boolean;
  notifyGroupActivity: boolean;
  showOnGlobalLeaderboard: boolean;
  updatedAt: string;
}

export interface ParentalConsentDto {
  id: string;
  isMinor: boolean;
  guardianEmailMasked: string;
  consentStatus: ParentalConsentStatus;
  policyVersion: string;
  verifiedAt: string | null;
  revokedAt: string | null;
  tokenExpiresAt: string | null;
  updatedAt: string;
}

export interface TeacherProfileDto {
  schoolName: string;
  province: string;
  teachingGradeIds: string[];
  verificationStatus: TeacherVerificationStatus;
  verifiedAt: string | null;
  bio: string | null;
  updatedAt: string;
}

export interface CurrentUserDto {
  id: string;
  email: string;
  displayName: string;
  dateOfBirth: string | null;
  isUnder16: boolean;
  grade: GradeDto | null;
  avatarUrl: string | null;
  termsVersion: string | null;
  termsAcceptedAt: string | null;
  status: UserStatus;
  roles: RoleCode[];
  mfaVerified: boolean;
  requiresProfileCompletion: boolean;
  preferences: UserPreferencesDto | null;
  parentalConsent: ParentalConsentDto | null;
  teacherProfile: TeacherProfileDto | null;
  createdAt: string;
}

export interface OwnedUserProfileDto {
  id: string;
  displayName: string;
  dateOfBirth: string | null;
  isUnder16: boolean;
  grade: GradeDto | null;
  avatarUrl: string | null;
  status: UserStatus;
  roles: RoleCode[];
  teacherVerificationStatus: TeacherVerificationStatus | null;
  createdAt: string;
}

export interface RegisterResponseDto {
  userId: string;
  displayName: string;
  roles: RoleCode[];
  teacherVerificationStatus: TeacherVerificationStatus | null;
  emailVerificationRequired: boolean;
  message: string;
}

export interface ForgotPasswordResponseDto {
  message: string;
}

export interface ParentalConsentEligibilityDto {
  eligible: boolean;
  isUnder16: boolean;
  consentStatus: ParentalConsentStatus | null;
  reason: string | null;
}

export interface ParentalConsentVerifyResponseDto {
  consentStatus: ParentalConsentStatus;
  policyVersion: string;
  verifiedAt: string;
  message: string;
}

export interface TeacherOverviewDto {
  teacherUserId: string;
  schoolName: string;
  province: string;
  verificationStatus: "VERIFIED";
  verifiedAt: string | null;
  teachingGradeIds: string[];
  classCount: number;
  activeAssignmentsCount: number;
}

export interface AdminUserListItemDto {
  id: string;
  displayName: string;
  email: string | null;
  status: UserStatus;
  roles: RoleCode[];
  isUnder16: boolean;
  parentalConsentStatus: ParentalConsentStatus | null;
  teacherProfile: {
    schoolName: string;
    province: string;
    verificationStatus: TeacherVerificationStatus;
    verifiedAt: string | null;
  } | null;
  createdAt: string;
  lastActiveAt: string | null;
}

export interface RoleDefinitionDto {
  id: string;
  code: RoleCode;
  name: string;
  description: string | null;
  requiresTwoFactor: boolean;
  userCount: number;
}

export interface AdminAuditLogDto {
  id: string;
  adminUserId: string;
  adminDisplayName: string;
  actionCode: AdminAuditActionCode;
  entityType: string;
  entityId: string;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}
