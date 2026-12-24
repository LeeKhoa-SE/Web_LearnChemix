import type {
  AdminUserListItemDto,
  CurrentUserDto,
  GradeDto,
  OwnedUserProfileDto,
  ParentalConsentDto,
  RoleCode,
  TeacherProfileDto,
  UserPreferencesDto,
} from "@learnchemix/api-contracts";
import {
  isUnder16,
  teachingGradeIdsJsonSchema,
} from "@learnchemix/shared-validation";
import type {
  Grade,
  ParentalConsent,
  Role,
  TeacherProfile,
  User,
  UserPreference,
  UserRole,
} from "@prisma/client";

export type UserWithFullRelations = User & {
  grade: Grade | null;
  userRoles: (UserRole & { role: Role })[];
  preferences: UserPreference | null;
  parentalConsent: ParentalConsent | null;
  teacherProfile: TeacherProfile | null;
};

export function formatDateOnly(value: Date | null): string | null {
  if (!value) {
    return null;
  }
  return value.toISOString().slice(0, 10);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) {
    return "***";
  }
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function toGradeDto(grade: Grade | null): GradeDto | null {
  if (!grade) {
    return null;
  }
  return {
    id: grade.id,
    code: grade.code,
    name: grade.name,
    level: grade.level,
    sortOrder: grade.sortOrder,
  };
}

export function toPreferencesDto(
  pref: UserPreference | null,
): UserPreferencesDto | null {
  if (!pref) {
    return null;
  }
  return {
    weeklyGoalMinutes: pref.weeklyGoalMinutes,
    notifyStudyReminder: pref.notifyStudyReminder,
    notifyGroupActivity: pref.notifyGroupActivity,
    showOnGlobalLeaderboard: pref.showOnGlobalLeaderboard,
    updatedAt: pref.updatedAt.toISOString(),
  };
}

export function toParentalConsentDto(
  consent: ParentalConsent | null,
): ParentalConsentDto | null {
  if (!consent) {
    return null;
  }
  // Tuyệt đối không bao giờ trả tokenHash ra ngoài DTO
  return {
    id: consent.id,
    isMinor: consent.isMinor,
    guardianEmailMasked: maskEmail(consent.guardianEmail),
    consentStatus: consent.consentStatus,
    policyVersion: consent.policyVersion,
    verifiedAt: consent.verifiedAt ? consent.verifiedAt.toISOString() : null,
    revokedAt: consent.revokedAt ? consent.revokedAt.toISOString() : null,
    tokenExpiresAt: consent.tokenExpiresAt
      ? consent.tokenExpiresAt.toISOString()
      : null,
    updatedAt: consent.updatedAt.toISOString(),
  };
}

export function parseTeachingGradeIds(raw: unknown): string[] {
  const parsed = teachingGradeIdsJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function toTeacherProfileDto(
  profile: TeacherProfile | null,
): TeacherProfileDto | null {
  if (!profile) {
    return null;
  }
  return {
    schoolName: profile.schoolName,
    province: profile.province,
    teachingGradeIds: parseTeachingGradeIds(profile.teachingGradeIds),
    verificationStatus: profile.verificationStatus,
    verifiedAt: profile.verifiedAt ? profile.verifiedAt.toISOString() : null,
    bio: profile.bio,
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export function extractRoleCodes(
  userRoles: (UserRole & { role: Role })[],
): RoleCode[] {
  return userRoles.map((item) => item.role.code);
}

export function toCurrentUserDto(
  user: UserWithFullRelations,
  mfaVerified: boolean,
): CurrentUserDto {
  const roles = extractRoleCodes(user.userRoles);
  const under16 = isUnder16(user.dateOfBirth);
  const isStudentOnly = roles.includes("STUDENT") && !roles.includes("SUPER_ADMIN");
  const requiresProfileCompletion =
    !user.termsAcceptedAt || (isStudentOnly && !user.dateOfBirth);

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    dateOfBirth: formatDateOnly(user.dateOfBirth),
    isUnder16: under16,
    grade: toGradeDto(user.grade),
    avatarUrl: user.avatarUrl,
    termsVersion: user.termsVersion,
    termsAcceptedAt: user.termsAcceptedAt
      ? user.termsAcceptedAt.toISOString()
      : null,
    status: user.status,
    roles,
    mfaVerified,
    requiresProfileCompletion,
    preferences: toPreferencesDto(user.preferences),
    parentalConsent: toParentalConsentDto(user.parentalConsent),
    teacherProfile: toTeacherProfileDto(user.teacherProfile),
    createdAt: user.createdAt.toISOString(),
  };
}

export function toOwnedUserProfileDto(
  user: UserWithFullRelations,
): OwnedUserProfileDto {
  return {
    id: user.id,
    displayName: user.displayName,
    dateOfBirth: formatDateOnly(user.dateOfBirth),
    isUnder16: isUnder16(user.dateOfBirth),
    grade: toGradeDto(user.grade),
    avatarUrl: user.avatarUrl,
    status: user.status,
    roles: extractRoleCodes(user.userRoles),
    teacherVerificationStatus: user.teacherProfile?.verificationStatus ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toAdminUserListItemDto(
  user: UserWithFullRelations,
  includeFullDetails: boolean,
): AdminUserListItemDto {
  return {
    id: user.id,
    displayName: user.displayName,
    // SUPPORT_AGENT chỉ nhận hồ sơ tối thiểu phục vụ hỗ trợ theo QD-04
    email: includeFullDetails ? user.email : null,
    status: user.status,
    roles: extractRoleCodes(user.userRoles),
    isUnder16: isUnder16(user.dateOfBirth),
    parentalConsentStatus: user.parentalConsent?.consentStatus ?? null,
    teacherProfile: user.teacherProfile
      ? {
          schoolName: user.teacherProfile.schoolName,
          province: user.teacherProfile.province,
          verificationStatus: user.teacherProfile.verificationStatus,
          verifiedAt: user.teacherProfile.verifiedAt
            ? user.teacherProfile.verifiedAt.toISOString()
            : null,
        }
      : null,
    createdAt: user.createdAt.toISOString(),
    lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : null,
  };
}
