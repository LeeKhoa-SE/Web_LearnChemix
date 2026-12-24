import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const xpSourceTypeSchema = z.enum([
  "LESSON_COMPLETE",
  "GAME_SESSION",
  "QUIZ_ATTEMPT",
  "GROUP_ROOM",
  "STREAK_BONUS",
  "ADMIN_ADJUST",
]);

export const leaderboardPeriodSchema = z.enum(["weekly", "all"]);

export type LeaderboardPeriod = z.infer<typeof leaderboardPeriodSchema>;

export const globalLeaderboardQuerySchema = paginationQuerySchema
  .extend({
    period: leaderboardPeriodSchema.default("weekly"),
    gradeCode: z
      .enum(["GRADE_8", "GRADE_9", "GRADE_10", "GRADE_11", "GRADE_12"])
      .optional(),
  })
  .strict();

export type GlobalLeaderboardQuery = z.infer<
  typeof globalLeaderboardQuerySchema
>;

export const xpTransactionsQuerySchema = paginationQuerySchema.strict();

export type XpTransactionsQuery = z.infer<typeof xpTransactionsQuerySchema>;

export const adminAdjustXpSchema = z
  .object({
    xpDelta: z.coerce
      .number()
      .int()
      .min(-10000)
      .max(10000)
      .refine((v) => v !== 0, "Số điểm điều chỉnh (xpDelta) phải khác 0"),
    reason: z
      .string()
      .trim()
      .min(5, "Lý do điều chỉnh XP phải dài tối thiểu 5 ký tự")
      .max(500),
  })
  .strict();

export type AdminAdjustXpRequest = z.infer<typeof adminAdjustXpSchema>;

// ============================================================================
// Mã hóa Tie-Break trong Redis Sorted Set (lc-xp-leaderboard)
// - Bằng điểm XP: người đạt mốc trước (achievedAtMs nhỏ hơn) xếp trên.
// - Dùng đơn vị 100ms tính từ 2025-01-01T00:00:00Z trong khoảng 30 năm (~9.5e9 ticks).
// - Math.floor(score) luôn khôi phục chính xác số nguyên XP.
// ============================================================================
const LEADERBOARD_EPOCH_TICKS = Math.floor(Date.UTC(2025, 0, 1) / 100);
const LEADERBOARD_MAX_SPAN_TICKS = 9_500_000_000;
const LEADERBOARD_FRACTION_DIVISOR = 10_000_000_000;

export function encodeLeaderboardScore(
  xp: number,
  achievedAtMs: number,
): number {
  const safeXp = Math.max(0, Math.floor(xp));
  const currentTicks = Math.floor(achievedAtMs / 100);
  const elapsed = Math.min(
    LEADERBOARD_MAX_SPAN_TICKS,
    Math.max(0, currentTicks - LEADERBOARD_EPOCH_TICKS),
  );
  const tieFraction =
    (LEADERBOARD_MAX_SPAN_TICKS - elapsed) / LEADERBOARD_FRACTION_DIVISOR;
  return safeXp + tieFraction;
}

export function decodeLeaderboardXp(score: number): number {
  if (!Number.isFinite(score) || score <= 0) return 0;
  return Math.floor(score);
}

// ============================================================================
// Thời gian chuẩn Asia/Ho_Chi_Minh (UTC+7 cố định, không DST) cho Streak & Tuần ISO
// ============================================================================
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getVietnamDateKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getVietnamYesterdayDateKey(date: Date = new Date()): string {
  return getVietnamDateKey(new Date(date.getTime() - 86_400_000));
}

export function getVietnamIsoWeekInfo(date: Date = new Date()): {
  periodKey: string;
  weekStartUtc: Date;
  weekEndUtc: Date;
} {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();

  // Thứ Hai = 1 .. Chủ Nhật = 7
  const utcDay = shifted.getUTCDay();
  const isoDay = utcDay === 0 ? 7 : utcDay;

  const mondayShiftedMs = Date.UTC(year, month, day - (isoDay - 1), 0, 0, 0, 0);
  const nextMondayShiftedMs = mondayShiftedMs + 7 * 86_400_000;

  // ISO week number dựa trên thứ Năm của tuần đó
  const thursday = new Date(mondayShiftedMs + 3 * 86_400_000);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() === 0 ? 7 : jan4.getUTCDay();
  const week1MondayMs = Date.UTC(isoYear, 0, 4 - (jan4IsoDay - 1));
  const weekNum =
    Math.floor((mondayShiftedMs - week1MondayMs) / (7 * 86_400_000)) + 1;

  return {
    periodKey: `${isoYear}-W${String(weekNum).padStart(2, "0")}`,
    weekStartUtc: new Date(mondayShiftedMs - VN_OFFSET_MS),
    weekEndUtc: new Date(nextMondayShiftedMs - VN_OFFSET_MS),
  };
}

export function getGlobalAllLeaderboardKey(): string {
  return "lb:global:all";
}

export function getGlobalWeeklyLeaderboardKey(periodKey: string): string {
  return `lb:global:weekly:${periodKey}`;
}
