import { describe, expect, it } from "vitest";
import {
  DELETE_ACCOUNT_CONFIRMATION_PHRASE,
  deleteAccountRequestSchema,
  supportContactSchema,
} from "./public-support-account";

describe("shared-validation public-support-account (Lát 1.7)", () => {
  it("chấp nhận yêu cầu hỗ trợ hợp lệ và từ chối trường lạ/email sai", () => {
    const valid = supportContactSchema.parse({
      category: "ACCOUNT",
      replyEmail: "hocsinh@example.edu.vn",
      message: "Em không thể mở lại liên kết xác nhận phụ huynh sau khi hết hạn.",
    });
    expect(valid.category).toBe("ACCOUNT");

    expect(() =>
      supportContactSchema.parse({
        category: "ACCOUNT",
        replyEmail: "not-an-email",
        message: "Tin nhắn đủ dài trên 10 ký tự.",
      }),
    ).toThrow();

    expect(() =>
      supportContactSchema.parse({
        category: "ACCOUNT",
        replyEmail: "hocsinh@example.edu.vn",
        message: "Tin nhắn đủ dài trên 10 ký tự.",
        extraField: "hack",
      }),
    ).toThrow();
  });

  it("chỉ chấp nhận yêu cầu xóa tài khoản khi nhập đúng cụm xác nhận XOA TAI KHOAN", () => {
    const ok = deleteAccountRequestSchema.parse({
      confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE,
      reason: "Không còn nhu cầu sử dụng",
    });
    expect(ok.confirmationPhrase).toBe("XOA TAI KHOAN");

    expect(() =>
      deleteAccountRequestSchema.parse({
        confirmationPhrase: "xoa tai khoan",
      }),
    ).toThrow();

    expect(() =>
      deleteAccountRequestSchema.parse({
        confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE,
        unknownKey: true,
      }),
    ).toThrow();
  });
});
