import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const paidPlanCodeSchema = z.enum(["STUDENT_PREMIUM", "TEACHER_PRO"]);
export const billingCycleSchema = z.enum(["MONTHLY", "YEARLY"]);
export const paymentProviderSchema = z.enum(["VNPAY", "MOMO", "BANK_QR"]);
export const providerTxnRefParamSchema = z.string().trim().min(6).max(120);

export const createCheckoutSchema = z
  .object({
    planCode: paidPlanCodeSchema,
    billingCycle: billingCycleSchema,
    provider: paymentProviderSchema,
  })
  .strict();

export const paymentWebhookPayloadSchema = z
  .object({
    providerTxnRef: z.string().trim().min(6).max(120),
    amountVnd: z.number().int().positive(),
    status: z.enum(["SUCCEEDED", "FAILED"]),
    providerTransactionNo: z.string().trim().max(120).optional(),
    timestamp: z.union([z.number().int(), z.string()]).optional(),
    signature: z.string().trim().min(16).max(256),
  })
  .strict();

export const adminConfirmBankQrSchema = z
  .object({
    bankReferenceNote: z
      .string()
      .trim()
      .min(5, "Vui lòng nhập mã đối soát ngân hàng (tối thiểu 5 ký tự).")
      .max(300),
  })
  .strict();

export const adminRefundPaymentSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Bắt buộc ghi rõ lý do hoàn tiền (tối thiểu 5 ký tự).")
      .max(500),
  })
  .strict();

export const lessonResourcesCatalogQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    accessTier: z.enum(["FREE", "PREMIUM"]).optional(),
    audience: z.enum(["ALL", "TEACHER_ONLY"]).optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

/**
 * Chuỗi ký chuẩn hóa (canonical signing string) chống giả mạo số tiền / mã giao dịch trên Webhook.
 */
export function buildWebhookCanonicalPayload(params: {
  provider: "VNPAY" | "MOMO" | "BANK_QR";
  providerTxnRef: string;
  amountVnd: number;
  status: "SUCCEEDED" | "FAILED";
}): string {
  return `${params.provider}|${params.providerTxnRef}|${params.amountVnd}|${params.status}`;
}

/**
 * Lọc trường nhạy cảm trước khi lưu `raw_webhook_payload` (lc-monetization).
 */
export function sanitizeWebhookPayloadForStorage(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const sensitiveKeys = new Set([
    "signature",
    "secret",
    "accesskey",
    "cardnumber",
    "cvv",
    "token",
    "authorization",
  ]);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (sensitiveKeys.has(key.toLowerCase())) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

/**
 * Tính mốc hết hạn nối tiếp khi người dùng mua gói khi gói cũ vẫn còn hiệu lực (lc-monetization):
 * - MONTHLY: +30 ngày; YEARLY: +365 ngày.
 * - Nếu gói hiện tại còn hạn (`currentExpiresAt > now`), cộng nối tiếp từ `currentExpiresAt`.
 */
export function computeExtendedSubscriptionWindow(params: {
  now: Date;
  billingCycle: "MONTHLY" | "YEARLY";
  currentExpiresAt: Date | null;
}): { startsAt: Date; expiresAt: Date } {
  const days = params.billingCycle === "YEARLY" ? 365 : 30;
  const durationMs = days * 86_400_000;
  const anchor =
    params.currentExpiresAt &&
    params.currentExpiresAt.getTime() > params.now.getTime()
      ? params.currentExpiresAt
      : params.now;

  return {
    startsAt: params.now,
    expiresAt: new Date(anchor.getTime() + durationMs),
  };
}

export type CreateCheckoutRequest = z.infer<typeof createCheckoutSchema>;
export type PaymentWebhookPayload = z.infer<typeof paymentWebhookPayloadSchema>;
export type AdminConfirmBankQrRequest = z.infer<typeof adminConfirmBankQrSchema>;
export type AdminRefundPaymentRequest = z.infer<typeof adminRefundPaymentSchema>;
export type LessonResourcesCatalogQuery = z.infer<
  typeof lessonResourcesCatalogQuerySchema
>;
