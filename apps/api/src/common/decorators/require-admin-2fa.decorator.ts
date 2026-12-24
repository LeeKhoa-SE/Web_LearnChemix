import { SetMetadata } from "@nestjs/common";

export const REQUIRE_ADMIN_2FA_KEY = "learnchemix:requireAdmin2fa";

/**
 * Bắt buộc xác thực 2 yếu tố (JWT aal === 'aal2') cho các endpoint quản trị (QD-04).
 */
export const RequireAdmin2fa = () => SetMetadata(REQUIRE_ADMIN_2FA_KEY, true);
