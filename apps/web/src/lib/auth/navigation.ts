import type { CurrentUserDto, RoleCode } from "@learnchemix/api-contracts";

const ADMIN_ROLE_SET = new Set<RoleCode>([
  "SUPER_ADMIN",
  "CONTENT_EDITOR",
  "SUPPORT_AGENT",
  "ANALYST",
]);

const DISALLOWED_NEXT_PREFIXES = ["/login", "/register", "/forgot-password"];

/**
 * Chuẩn hóa tham số ?next= chống open-redirect và chống vòng lặp về trang đăng nhập/đăng ký.
 * Chỉ chấp nhận đường dẫn tương đối bắt đầu bằng "/" (không bắt đầu bằng "//" hoặc "/\\").
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!raw) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }

  const pathOnly = trimmed.split("?")[0]?.split("#")[0] ?? trimmed;
  if (
    DISALLOWED_NEXT_PREFIXES.some(
      (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
    )
  ) {
    return fallback;
  }

  return trimmed;
}

/**
 * Xác định trang chủ quản trị phù hợp nhất theo vai trò RBAC (QD-04).
 */
export function resolveAdminHomeHref(roles: readonly RoleCode[]): string {
  if (roles.includes("SUPER_ADMIN") || roles.includes("ANALYST")) {
    return "/admin/analytics";
  }
  if (roles.includes("CONTENT_EDITOR")) {
    return "/admin/content";
  }
  if (roles.includes("SUPPORT_AGENT")) {
    return "/admin/reports";
  }
  return "/dashboard";
}

/**
 * Xác định đích chuyển trang nhất quán sau khi đăng nhập thành công:
 * - Nếu có ?next= hợp lệ khác "/" (ví dụ khách bấm vào /lessons rồi đăng nhập) -> quay đúng trang đó.
 * - Quản trị viên: thiếu 2FA -> /account#security-2fa; đủ 2FA -> trang Admin đúng vai trò RBAC.
 * - Giáo viên đã VERIFIED -> /teacher.
 * - Mặc định (Học sinh & Giáo viên chờ duyệt) -> /dashboard.
 */
export function resolvePostLoginPath(
  user: Pick<CurrentUserDto, "roles" | "mfaVerified" | "teacherProfile">,
  nextPath?: string | null,
): string {
  const safeNext = sanitizeNextPath(nextPath, "");
  if (safeNext && safeNext !== "/") {
    return safeNext;
  }

  const isAdmin = user.roles.some((role) => ADMIN_ROLE_SET.has(role));
  if (isAdmin) {
    if (!user.mfaVerified) {
      return "/account#security-2fa";
    }
    return resolveAdminHomeHref(user.roles);
  }

  if (
    user.roles.includes("TEACHER") &&
    user.teacherProfile?.verificationStatus === "VERIFIED"
  ) {
    return "/teacher";
  }

  return "/dashboard";
}
