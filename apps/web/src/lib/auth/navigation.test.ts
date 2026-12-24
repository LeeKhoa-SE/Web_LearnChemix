import { describe, expect, it } from "vitest";
import {
  resolveAdminHomeHref,
  resolvePostLoginPath,
  sanitizeNextPath,
} from "./navigation";

describe("Auth navigation helpers (sanitizeNextPath & resolvePostLoginPath)", () => {
  it("sanitizeNextPath chặn open-redirect và vòng lặp về /login, /register", () => {
    expect(sanitizeNextPath(null)).toBe("/dashboard");
    expect(sanitizeNextPath("")).toBe("/dashboard");
    expect(sanitizeNextPath("https://evil.example/steal")).toBe("/dashboard");
    expect(sanitizeNextPath("//evil.example/steal")).toBe("/dashboard");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeNextPath("/login")).toBe("/dashboard");
    expect(sanitizeNextPath("/login?next=/lessons")).toBe("/dashboard");
    expect(sanitizeNextPath("/register")).toBe("/dashboard");
    expect(sanitizeNextPath("/forgot-password")).toBe("/dashboard");
  });

  it("sanitizeNextPath giữ nguyên đường dẫn nội bộ hợp lệ", () => {
    expect(sanitizeNextPath("/lessons")).toBe("/lessons");
    expect(sanitizeNextPath("/games?grade=GRADE_8")).toBe(
      "/games?grade=GRADE_8",
    );
    expect(sanitizeNextPath("/account#security-2fa")).toBe(
      "/account#security-2fa",
    );
  });

  it("resolvePostLoginPath ưu tiên ?next= hợp lệ (khác /) khi đi từ trang công khai/cổng học tập", () => {
    expect(
      resolvePostLoginPath(
        { roles: ["STUDENT"], mfaVerified: false, teacherProfile: null },
        "/lessons",
      ),
    ).toBe("/lessons");

    // Nếu ?next=/ (landing) thì vẫn đẩy về /dashboard cho người vừa đăng nhập
    expect(
      resolvePostLoginPath(
        { roles: ["STUDENT"], mfaVerified: false, teacherProfile: null },
        "/",
      ),
    ).toBe("/dashboard");
  });

  it("resolvePostLoginPath định tuyến chính xác theo vai trò RBAC và trạng thái 2FA/xác minh GV", () => {
    // Học sinh -> /dashboard
    expect(
      resolvePostLoginPath({
        roles: ["STUDENT"],
        mfaVerified: false,
        teacherProfile: null,
      }),
    ).toBe("/dashboard");

    // Giáo viên VERIFIED -> /teacher; PENDING -> /dashboard
    expect(
      resolvePostLoginPath({
        roles: ["TEACHER"],
        mfaVerified: false,
        teacherProfile: {
          schoolName: "THPT Chu Văn An",
          province: "Hà Nội",
          teachingGradeIds: [],
          verificationStatus: "VERIFIED",
          verifiedAt: "2026-12-18T00:00:00.000Z",
          bio: null,
          updatedAt: "2026-12-18T00:00:00.000Z",
        },
      }),
    ).toBe("/teacher");

    expect(
      resolvePostLoginPath({
        roles: ["TEACHER"],
        mfaVerified: false,
        teacherProfile: {
          schoolName: "THPT Chu Văn An",
          province: "Hà Nội",
          teachingGradeIds: [],
          verificationStatus: "PENDING",
          verifiedAt: null,
          bio: null,
          updatedAt: "2026-12-18T00:00:00.000Z",
        },
      }),
    ).toBe("/dashboard");

    // Admin thiếu 2FA -> /account#security-2fa
    expect(
      resolvePostLoginPath({
        roles: ["SUPER_ADMIN"],
        mfaVerified: false,
        teacherProfile: null,
      }),
    ).toBe("/account#security-2fa");

    // Admin đủ 2FA -> đúng trang đầu theo vai trò RBAC
    expect(
      resolvePostLoginPath({
        roles: ["SUPER_ADMIN"],
        mfaVerified: true,
        teacherProfile: null,
      }),
    ).toBe("/admin/analytics");
    expect(
      resolvePostLoginPath({
        roles: ["ANALYST"],
        mfaVerified: true,
        teacherProfile: null,
      }),
    ).toBe("/admin/analytics");
    expect(
      resolvePostLoginPath({
        roles: ["CONTENT_EDITOR"],
        mfaVerified: true,
        teacherProfile: null,
      }),
    ).toBe("/admin/content");
    expect(
      resolvePostLoginPath({
        roles: ["SUPPORT_AGENT"],
        mfaVerified: true,
        teacherProfile: null,
      }),
    ).toBe("/admin/reports");
    expect(resolveAdminHomeHref(["STUDENT"])).toBe("/dashboard");
  });
});
