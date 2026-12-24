import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const supportTicketCategorySchema = z.enum([
  "ACCOUNT",
  "LEARNING_XP",
  "GROUP",
  "TECHNICAL",
  "PRIVACY",
]);

export const supportTicketPrioritySchema = z.enum([
  "LOW",
  "NORMAL",
  "HIGH",
  "URGENT",
]);

export const supportTicketStatusSchema = z.enum([
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
]);

export const contentReportTargetTypeSchema = z.enum([
  "GROUP_MESSAGE",
  "STUDY_GROUP",
  "LESSON",
  "USER",
]);

export const contentReportReasonCodeSchema = z.enum([
  "INAPPROPRIATE_LANGUAGE",
  "SPAM",
  "CHEATING",
  "WRONG_CONTENT",
  "CHILD_SAFETY",
]);

export const contentReportStatusSchema = z.enum([
  "PENDING",
  "REVIEWING",
  "ACTION_TAKEN",
  "DISMISSED",
]);

const optionalHttpsUrl = z
  .string()
  .trim()
  .url("Đường dẫn đính kèm không hợp lệ.")
  .refine((u) => u.startsWith("https://"), "Chỉ chấp nhận đường dẫn https://.")
  .max(500)
  .optional()
  .nullable();

export const createSupportTicketSchema = z
  .object({
    contactEmail: z
      .string()
      .trim()
      .email("Email liên hệ không hợp lệ.")
      .max(255),
    category: supportTicketCategorySchema,
    subject: z
      .string()
      .trim()
      .min(5, "Tiêu đề tối thiểu 5 ký tự.")
      .max(200),
    body: z
      .string()
      .trim()
      .min(10, "Nội dung mô tả tối thiểu 10 ký tự.")
      .max(3000),
    attachmentUrl: optionalHttpsUrl,
  })
  .strict();

export const replySupportTicketSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(2, "Nội dung phản hồi không được để trống.")
      .max(3000),
    attachmentUrl: optionalHttpsUrl,
  })
  .strict();

export const adminUpdateTicketSchema = z
  .object({
    status: supportTicketStatusSchema.optional(),
    priority: supportTicketPrioritySchema.optional(),
    assignToMe: z.boolean().optional(),
    reason: z.string().trim().min(3).max(400).optional(),
  })
  .strict();

export const adminTicketsQuerySchema = paginationQuerySchema
  .extend({
    status: supportTicketStatusSchema.optional(),
    priority: supportTicketPrioritySchema.optional(),
    category: supportTicketCategorySchema.optional(),
  })
  .strict();

export const createContentReportSchema = z
  .object({
    targetType: contentReportTargetTypeSchema,
    targetId: z.string().uuid("Mã đối tượng báo cáo không hợp lệ."),
    reasonCode: contentReportReasonCodeSchema,
    description: z
      .string()
      .trim()
      .min(5, "Vui lòng mô tả ngắn gọn dấu hiệu vi phạm (tối thiểu 5 ký tự).")
      .max(1500),
  })
  .strict();

export const adminReportsQuerySchema = paginationQuerySchema
  .extend({
    status: contentReportStatusSchema.optional(),
    reasonCode: contentReportReasonCodeSchema.optional(),
    targetType: contentReportTargetTypeSchema.optional(),
  })
  .strict();

export const adminHandleReportSchema = z
  .object({
    status: z.enum(["REVIEWING", "ACTION_TAKEN", "DISMISSED"]),
    resolutionNote: z
      .string()
      .trim()
      .min(5, "Bắt buộc ghi rõ lý do / kết quả xử lý (tối thiểu 5 ký tự).")
      .max(1000),
    action: z
      .enum([
        "NONE",
        "HIDE_MESSAGE",
        "REMOVE_GROUP_MEMBER",
        "LOCK_GROUP",
        "SUSPEND_USER",
      ])
      .default("NONE"),
  })
  .strict();

export type CreateSupportTicketRequest = z.infer<
  typeof createSupportTicketSchema
>;
export type ReplySupportTicketRequest = z.infer<
  typeof replySupportTicketSchema
>;
export type AdminUpdateTicketRequest = z.infer<typeof adminUpdateTicketSchema>;
export type AdminTicketsQuery = z.infer<typeof adminTicketsQuerySchema>;
export type CreateContentReportRequest = z.infer<
  typeof createContentReportSchema
>;
export type AdminReportsQuery = z.infer<typeof adminReportsQuerySchema>;
export type AdminHandleReportRequest = z.infer<typeof adminHandleReportSchema>;
