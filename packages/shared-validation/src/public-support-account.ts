import { z } from "zod";

export const SUPPORT_CONTACT_CATEGORIES = [
  "ACCOUNT",
  "LESSON_CONTENT",
  "GAME_XP",
  "SAFETY_REPORT",
  "PRIVACY_DATA",
  "OTHER",
] as const;

export type SupportContactCategory =
  (typeof SUPPORT_CONTACT_CATEGORIES)[number];

export const DELETE_ACCOUNT_CONFIRMATION_PHRASE = "XOA TAI KHOAN";

export const supportContactSchema = z
  .object({
    category: z.enum(SUPPORT_CONTACT_CATEGORIES),
    replyEmail: z
      .string()
      .trim()
      .email("Địa chỉ email nhận phản hồi không hợp lệ")
      .max(255, "Email quá dài"),
    subject: z
      .string()
      .trim()
      .min(4, "Tiêu đề cần ít nhất 4 ký tự")
      .max(120, "Tiêu đề tối đa 120 ký tự")
      .optional(),
    message: z
      .string()
      .trim()
      .min(10, "Mô tả vấn đề cần ít nhất 10 ký tự")
      .max(2000, "Mô tả vấn đề tối đa 2.000 ký tự"),
  })
  .strict();

export type SupportContactRequest = z.infer<typeof supportContactSchema>;

export const deleteAccountRequestSchema = z
  .object({
    confirmationPhrase: z
      .string()
      .trim()
      .refine(
        (val) => val === DELETE_ACCOUNT_CONFIRMATION_PHRASE,
        `Vui lòng nhập chính xác "${DELETE_ACCOUNT_CONFIRMATION_PHRASE}" để xác nhận xóa tài khoản`,
      ),
    reason: z
      .string()
      .trim()
      .max(500, "Lý do tối đa 500 ký tự")
      .optional(),
  })
  .strict();

export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;
