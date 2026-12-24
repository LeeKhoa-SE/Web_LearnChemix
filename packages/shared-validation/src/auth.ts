import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const CURRENT_TERMS_VERSION = "2026-01";
export const CURRENT_PARENTAL_POLICY_VERSION = "2026-01";

export const ADMIN_ROLE_CODES = [
  "SUPER_ADMIN",
  "CONTENT_EDITOR",
  "SUPPORT_AGENT",
  "ANALYST",
] as const;

export const roleCodeSchema = z.enum([
  "STUDENT",
  "TEACHER",
  "CONTENT_EDITOR",
  "SUPPORT_AGENT",
  "ANALYST",
  "SUPER_ADMIN",
]);

export const selfRegisterRoleSchema = z.enum(["STUDENT", "TEACHER"]);

export const adminRoleCodeSchema = z.enum(ADMIN_ROLE_CODES);

export const userStatusSchema = z.enum(["ACTIVE", "SUSPENDED", "DELETED"]);

export const parentalConsentStatusSchema = z.enum([
  "PENDING",
  "VERIFIED",
  "REVOKED",
]);

export const teacherVerificationStatusSchema = z.enum([
  "UNVERIFIED",
  "PENDING",
  "VERIFIED",
]);

export const adminAuditActionCodeSchema = z.enum([
  "UPDATE_ROLE",
  "UPDATE_USER_STATUS",
  "VERIFY_TEACHER",
  "REJECT_TEACHER",
  "ADJUST_XP",
  "PUBLISH_LESSON",
  "ARCHIVE_LESSON",
  "PUBLISH_EXPERIMENT",
  "ARCHIVE_EXPERIMENT",
  "EXPORT_REPORT",
  "HIDE_MESSAGE",
  "REFUND_PAYMENT",
]);

export const uuidParamSchema = z.string().uuid("Mã định danh phải là UUID hợp lệ");

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!isoDateRegex.test(dateStr)) {
    return false;
  }
  const parts = dateStr.split("-").map(Number);
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 0;
  const day = parts[2] ?? 0;
  if (year < 1920 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Lấy ngày hiện tại (YYYY, M, D) theo múi giờ chuẩn Việt Nam Asia/Ho_Chi_Minh.
 */
export function getHoChiMinhDateParts(referenceDate: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const formatted = formatter.format(referenceDate);
  const [y, m, d] = formatted.split("-").map(Number);
  return {
    year: y ?? referenceDate.getUTCFullYear(),
    month: m ?? referenceDate.getUTCMonth() + 1,
    day: d ?? referenceDate.getUTCDate(),
  };
}

/**
 * Kiểm tra người dùng có dưới 16 tuổi hay không theo chuẩn Việt Nam (QD-08).
 */
export function isUnder16(
  dateOfBirth: Date | string | null | undefined,
  referenceDate: Date = new Date(),
): boolean {
  if (!dateOfBirth) {
    return false;
  }

  let birthYear: number;
  let birthMonth: number;
  let birthDay: number;

  if (typeof dateOfBirth === "string") {
    const [y, m, d] = dateOfBirth.slice(0, 10).split("-").map(Number);
    if (!y || !m || !d) {
      return false;
    }
    birthYear = y;
    birthMonth = m;
    birthDay = d;
  } else {
    birthYear = dateOfBirth.getUTCFullYear();
    birthMonth = dateOfBirth.getUTCMonth() + 1;
    birthDay = dateOfBirth.getUTCDate();
  }

  const today = getHoChiMinhDateParts(referenceDate);
  let age = today.year - birthYear;
  if (
    today.month < birthMonth ||
    (today.month === birthMonth && today.day < birthDay)
  ) {
    age -= 1;
  }
  return age < 16;
}

export const dateOfBirthSchema = z
  .string()
  .refine(isValidCalendarDate, "Ngày sinh không hợp lệ (định dạng YYYY-MM-DD)")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number);
    const today = getHoChiMinhDateParts();
    if (!y || !m || !d) {
      return false;
    }
    if (y > today.year) {
      return false;
    }
    if (y === today.year && m > today.month) {
      return false;
    }
    if (y === today.year && m === today.month && d > today.day) {
      return false;
    }
    return true;
  }, "Ngày sinh không thể ở tương lai");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email không hợp lệ")
  .max(255, "Email tối đa 255 ký tự");

export const passwordSchema = z
  .string()
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự")
  .max(128, "Mật khẩu tối đa 128 ký tự")
  .refine(
    (val) => /[A-Za-z]/.test(val) && /\d/.test(val),
    "Mật khẩu phải gồm cả chữ cái và chữ số",
  );

export const safeHttpsUrlSchema = z
  .string()
  .trim()
  .max(500, "Đường dẫn tối đa 500 ký tự")
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Chỉ chấp nhận đường dẫn https:// hợp lệ");

// --- JSONB schemas (bắt buộc theo lc-database-migration) ---
export const teachingGradeIdsJsonSchema = z
  .array(z.string().uuid("Mã khối lớp phải là UUID hợp lệ"))
  .max(5, "Tối đa 5 khối lớp giảng dạy");

export const auditSnapshotJsonSchema = z.record(z.string(), z.unknown());

// --- Auth schemas ---
export const registerRequestSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    displayName: z
      .string()
      .trim()
      .min(2, "Tên hiển thị tối thiểu 2 ký tự")
      .max(100, "Tên hiển thị tối đa 100 ký tự"),
    role: selfRegisterRoleSchema,
    dateOfBirth: dateOfBirthSchema.optional(),
    gradeId: z.string().uuid("Khối lớp không hợp lệ").optional(),
    termsAccepted: z.literal(true, {
      error: "Bạn cần đồng ý Điều khoản sử dụng và Chính sách bảo vệ học sinh",
    }),
    termsVersion: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .default(CURRENT_TERMS_VERSION),
    schoolName: z
      .string()
      .trim()
      .min(2, "Tên trường tối thiểu 2 ký tự")
      .max(200, "Tên trường tối đa 200 ký tự")
      .optional(),
    province: z
      .string()
      .trim()
      .min(2, "Tỉnh/Thành phố tối thiểu 2 ký tự")
      .max(100, "Tỉnh/Thành phố tối đa 100 ký tự")
      .optional(),
    teachingGradeIds: teachingGradeIdsJsonSchema.optional(),
    bio: z.string().trim().max(1000, "Giới thiệu tối đa 1000 ký tự").optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === "STUDENT" && !data.dateOfBirth) {
      ctx.addIssue({
        code: "custom",
        path: ["dateOfBirth"],
        message: "Học sinh cần nhập ngày sinh để áp dụng chính sách an toàn lứa tuổi (QD-08)",
      });
    }
    if (data.role === "TEACHER") {
      if (!data.schoolName) {
        ctx.addIssue({
          code: "custom",
          path: ["schoolName"],
          message: "Giáo viên cần nhập tên trường đang công tác để chờ xác minh (QD-14)",
        });
      }
      if (!data.province) {
        ctx.addIssue({
          code: "custom",
          path: ["province"],
          message: "Giáo viên cần nhập Tỉnh/Thành phố để chờ xác minh (QD-14)",
        });
      }
      if (!data.teachingGradeIds || data.teachingGradeIds.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["teachingGradeIds"],
          message: "Giáo viên cần chọn ít nhất 1 khối lớp giảng dạy",
        });
      }
    }
  });

export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginFormSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, "Vui lòng nhập mật khẩu"),
  })
  .strict();

export type LoginFormValues = z.infer<typeof loginFormSchema>;

export const forgotPasswordRequestSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordFormSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Vui lòng xác nhận mật khẩu"),
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu xác nhận không khớp",
  });

export const syncProfileRequestSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100).optional(),
    dateOfBirth: dateOfBirthSchema.optional(),
    gradeId: z.string().uuid().nullable().optional(),
    termsAccepted: z.boolean().optional(),
    termsVersion: z.string().trim().min(1).max(32).optional(),
  })
  .strict();

export type SyncProfileRequest = z.infer<typeof syncProfileRequestSchema>;

// --- User & Preferences schemas ---
export const updateUserProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100).optional(),
    dateOfBirth: dateOfBirthSchema.optional(),
    gradeId: z.string().uuid().nullable().optional(),
    avatarUrl: safeHttpsUrlSchema.nullable().optional(),
    termsAccepted: z.literal(true).optional(),
    termsVersion: z.string().trim().min(1).max(32).optional(),
  })
  .strict();

export type UpdateUserProfileRequest = z.infer<typeof updateUserProfileSchema>;

export const updateUserPreferencesSchema = z
  .object({
    weeklyGoalMinutes: z.coerce.number().int().min(15).max(2400).optional(),
    notifyStudyReminder: z.boolean().optional(),
    notifyGroupActivity: z.boolean().optional(),
    showOnGlobalLeaderboard: z.boolean().optional(),
  })
  .strict();

export type UpdateUserPreferencesRequest = z.infer<
  typeof updateUserPreferencesSchema
>;

// --- Parental Consent schemas (QD-08) ---
export const requestParentalConsentSchema = z
  .object({
    guardianEmail: emailSchema,
    policyVersion: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .default(CURRENT_PARENTAL_POLICY_VERSION),
  })
  .strict();

export type RequestParentalConsentRequest = z.infer<
  typeof requestParentalConsentSchema
>;

export const verifyParentalConsentSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(32, "Mã xác nhận không hợp lệ")
      .max(256, "Mã xác nhận không hợp lệ"),
  })
  .strict();

export type VerifyParentalConsentRequest = z.infer<
  typeof verifyParentalConsentSchema
>;

// --- Teacher Profile schemas (QD-14) ---
export const upsertTeacherProfileSchema = z
  .object({
    schoolName: z
      .string()
      .trim()
      .min(2, "Tên trường tối thiểu 2 ký tự")
      .max(200, "Tên trường tối đa 200 ký tự"),
    province: z
      .string()
      .trim()
      .min(2, "Tỉnh/Thành phố tối thiểu 2 ký tự")
      .max(100, "Tỉnh/Thành phố tối đa 100 ký tự"),
    teachingGradeIds: teachingGradeIdsJsonSchema.min(
      1,
      "Chọn ít nhất 1 khối lớp giảng dạy",
    ),
    bio: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export type UpsertTeacherProfileRequest = z.infer<
  typeof upsertTeacherProfileSchema
>;

// --- Admin Users, Roles & Audit Logs schemas (QD-04) ---
export const adminUsersQuerySchema = paginationQuerySchema
  .extend({
    search: z.string().trim().max(100).optional(),
    role: roleCodeSchema.optional(),
    status: userStatusSchema.optional(),
    teacherVerificationStatus: teacherVerificationStatusSchema.optional(),
  })
  .strict();

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

export const adminUpdateUserStatusSchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED"]),
    reason: z
      .string()
      .trim()
      .min(5, "Lý do tối thiểu 5 ký tự")
      .max(500, "Lý do tối đa 500 ký tự"),
  })
  .strict();

export type AdminUpdateUserStatusRequest = z.infer<
  typeof adminUpdateUserStatusSchema
>;

export const adminUpdateUserRolesSchema = z
  .object({
    roleCodes: z
      .array(roleCodeSchema)
      .min(1, "Người dùng phải có ít nhất 1 vai trò")
      .max(6, "Tối đa 6 vai trò")
      .refine(
        (codes) => new Set(codes).size === codes.length,
        "Danh sách vai trò không được trùng lặp",
      ),
    reason: z
      .string()
      .trim()
      .min(5, "Lý do thay đổi quyền tối thiểu 5 ký tự")
      .max(500, "Lý do tối đa 500 ký tự"),
  })
  .strict();

export type AdminUpdateUserRolesRequest = z.infer<
  typeof adminUpdateUserRolesSchema
>;

export const adminTeacherDecisionSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Ghi chú xét duyệt tối thiểu 5 ký tự")
      .max(500, "Ghi chú tối đa 500 ký tự"),
  })
  .strict();

export type AdminTeacherDecisionRequest = z.infer<
  typeof adminTeacherDecisionSchema
>;

export const adminAuditLogsQuerySchema = paginationQuerySchema
  .extend({
    actionCode: adminAuditActionCodeSchema.optional(),
    entityType: z.string().trim().max(64).optional(),
    adminUserId: z.string().uuid().optional(),
  })
  .strict();

export type AdminAuditLogsQuery = z.infer<typeof adminAuditLogsQuerySchema>;
