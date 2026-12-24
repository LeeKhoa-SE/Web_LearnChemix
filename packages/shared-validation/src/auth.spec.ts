import { describe, expect, it } from "vitest";
import {
  adminUpdateUserRolesSchema,
  isUnder16,
  registerRequestSchema,
  teachingGradeIdsJsonSchema,
} from "./index";

describe("shared-validation auth & child safety (QD-08, QD-14)", () => {
  it("tính đúng mốc dưới 16 tuổi theo múi giờ Asia/Ho_Chi_Minh", () => {
    const ref = new Date("2026-12-17T03:00:00.000Z"); // 2026-12-17 10:00 VN
    expect(isUnder16("2011-01-01", ref)).toBe(true);
    expect(isUnder16("2010-12-18", ref)).toBe(true);
    expect(isUnder16("2010-12-17", ref)).toBe(false);
    expect(isUnder16("2009-05-10", ref)).toBe(false);
  });

  it("từ chối tự đăng ký vai trò quản trị (chống leo thang đặc quyền)", () => {
    const res = registerRequestSchema.safeParse({
      email: "attacker@example.com",
      password: "Password123",
      displayName: "Admin Fake",
      role: "SUPER_ADMIN",
      dateOfBirth: "2000-01-01",
      termsAccepted: true,
    });
    expect(res.success).toBe(false);
  });

  it("bắt buộc ngày sinh cho STUDENT và thông tin trường/tỉnh/khối cho TEACHER", () => {
    const studentMissingDob = registerRequestSchema.safeParse({
      email: "hs@example.com",
      password: "Password123",
      displayName: "Minh Anh",
      role: "STUDENT",
      termsAccepted: true,
    });
    expect(studentMissingDob.success).toBe(false);

    const teacherMissingSchool = registerRequestSchema.safeParse({
      email: "gv@example.com",
      password: "Password123",
      displayName: "Cô Lan",
      role: "TEACHER",
      termsAccepted: true,
    });
    expect(teacherMissingSchool.success).toBe(false);

    const teacherValid = registerRequestSchema.safeParse({
      email: "gv@example.com",
      password: "Password123",
      displayName: "Cô Lan",
      role: "TEACHER",
      schoolName: "THPT Chu Văn An",
      province: "Hà Nội",
      teachingGradeIds: ["00000000-0000-4000-8000-000000000010"],
      termsAccepted: true,
    });
    expect(teacherValid.success).toBe(true);
  });

  it("từ chối trường lạ trên body và kiểm tra JSONB teaching_grade_ids", () => {
    const unknownField = registerRequestSchema.safeParse({
      email: "hs@example.com",
      password: "Password123",
      displayName: "Minh Anh",
      role: "STUDENT",
      dateOfBirth: "2012-06-15",
      termsAccepted: true,
      isAdmin: true,
    });
    expect(unknownField.success).toBe(false);

    expect(
      teachingGradeIdsJsonSchema.safeParse(["not-a-uuid"]).success,
    ).toBe(false);
    expect(
      adminUpdateUserRolesSchema.safeParse({
        roleCodes: ["STUDENT", "STUDENT"],
        reason: "Cập nhật vai trò kiểm thử",
      }).success,
    ).toBe(false);
  });
});
