import { z } from "zod";

export const adSlotCodeSchema = z.enum([
  "LESSON_LIBRARY_BOTTOM",
  "EXPERIMENT_LIBRARY_BOTTOM",
  "GAME_HUB_BOTTOM",
]);

export const adRevenueTypeSchema = z.enum([
  "DISPLAY_AD",
  "CONTENT_SPONSORSHIP",
  "OTHER",
]);

export const adCampaignStatusSchema = z.enum([
  "DRAFT",
  "ACTIVE",
  "PAUSED",
  "ENDED",
]);

export const recordAdEventSchema = z
  .object({
    campaignId: z.string().uuid(),
    slotCode: adSlotCodeSchema,
    eventType: z.enum(["IMPRESSION", "CLICK"]),
  })
  .strict();

export const adminUpdateAdPlacementSchema = z
  .object({
    isEnabled: z.boolean(),
    reason: z.string().trim().min(3).max(400),
  })
  .strict();

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phải đúng định dạng YYYY-MM-DD.");

const optionalSafeHttpsUrl = z
  .string()
  .trim()
  .url("Đường dẫn đích không hợp lệ.")
  .refine(
    (u) => u.startsWith("https://"),
    "Link nhà tài trợ bắt buộc dùng giao thức https://.",
  )
  .max(500)
  .optional()
  .nullable();

export const adminCreateAdCampaignSchema = z
  .object({
    placementId: z.string().uuid(),
    sponsorName: z.string().trim().min(2).max(150),
    revenueType: adRevenueTypeSchema.default("CONTENT_SPONSORSHIP"),
    bannerTitle: z.string().trim().min(5).max(200),
    bannerSubtitle: z.string().trim().max(300).optional().nullable(),
    targetUrl: optionalSafeHttpsUrl,
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    cpmVnd: z.number().int().min(0).max(500_000).default(15_000),
    status: adCampaignStatusSchema.default("DRAFT"),
  })
  .strict()
  .refine((v) => v.endDate >= v.startDate, {
    path: ["endDate"],
    message: "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.",
  });

export const adminUpdateAdCampaignSchema = z
  .object({
    sponsorName: z.string().trim().min(2).max(150).optional(),
    bannerTitle: z.string().trim().min(5).max(200).optional(),
    bannerSubtitle: z.string().trim().max(300).optional().nullable(),
    targetUrl: optionalSafeHttpsUrl,
    startDate: dateOnlySchema.optional(),
    endDate: dateOnlySchema.optional(),
    cpmVnd: z.number().int().min(0).max(500_000).optional(),
    status: adCampaignStatusSchema.optional(),
    reason: z.string().trim().min(3).max(400),
  })
  .strict();

export const adminDaysWindowQuerySchema = z
  .object({
    days: z.coerce.number().int().min(7).max(90).default(30),
  })
  .strict();

export type RecordAdEventRequest = z.infer<typeof recordAdEventSchema>;
export type AdminUpdateAdPlacementRequest = z.infer<
  typeof adminUpdateAdPlacementSchema
>;
export type AdminCreateAdCampaignRequest = z.infer<
  typeof adminCreateAdCampaignSchema
>;
export type AdminUpdateAdCampaignRequest = z.infer<
  typeof adminUpdateAdCampaignSchema
>;
export type AdminDaysWindowQuery = z.infer<typeof adminDaysWindowQuerySchema>;
