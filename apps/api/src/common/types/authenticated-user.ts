import type {
  RoleCode,
  TeacherVerificationStatus,
  UserStatus,
} from "@learnchemix/api-contracts";

export interface AuthenticatedUser {
  userId: string;
  authUserId: string;
  email: string;
  displayName: string;
  status: UserStatus;
  roles: RoleCode[];
  mfaVerified: boolean;
  aal: "aal1" | "aal2";
  dateOfBirth: Date | null;
  isUnder16: boolean;
  teacherVerificationStatus: TeacherVerificationStatus | null;
}
