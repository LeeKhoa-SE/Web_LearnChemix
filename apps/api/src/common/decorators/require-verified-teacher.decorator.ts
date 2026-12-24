import { SetMetadata } from "@nestjs/common";

export const REQUIRE_VERIFIED_TEACHER_KEY = "learnchemix:requireVerifiedTeacher";

/**
 * Bắt buộc vai trò TEACHER có teacher_profiles.verification_status === 'VERIFIED' (QD-14).
 */
export const RequireVerifiedTeacher = () =>
  SetMetadata(REQUIRE_VERIFIED_TEACHER_KEY, true);
