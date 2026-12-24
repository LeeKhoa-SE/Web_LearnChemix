import { describe, expect, it } from "vitest";
import {
  adminAdjustXpSchema,
  decodeLeaderboardXp,
  encodeLeaderboardScore,
  getVietnamDateKey,
  getVietnamIsoWeekInfo,
} from "./leaderboard";

describe("XP & Leaderboard validation + Tie-Break Encoding (Lát 1.5)", () => {
  it("mã hóa tie-break Redis: cùng XP thì người đạt mốc trước có điểm cao hơn và khôi phục đúng số nguyên XP", () => {
    const tEarlier = Date.UTC(2026, 11, 17, 10, 0, 0, 0);
    const tLater = Date.UTC(2026, 11, 17, 10, 0, 1, 0); // sau 1 giây

    const scoreEarlier = encodeLeaderboardScore(250, tEarlier);
    const scoreLater = encodeLeaderboardScore(250, tLater);
    const scoreHigherXp = encodeLeaderboardScore(251, tLater);

    expect(scoreEarlier).toBeGreaterThan(scoreLater);
    expect(scoreHigherXp).toBeGreaterThan(scoreEarlier);
    expect(decodeLeaderboardXp(scoreEarlier)).toBe(250);
    expect(decodeLeaderboardXp(scoreLater)).toBe(250);
    expect(decodeLeaderboardXp(scoreHigherXp)).toBe(251);
  });

  it("tính đúng ngày và tuần ISO theo múi giờ Asia/Ho_Chi_Minh (UTC+7)", () => {
    // 2026-12-17 18:00:00Z = 2026-12-18 01:00:00+07:00
    const dt = new Date("2026-12-17T18:00:00.000Z");
    expect(getVietnamDateKey(dt)).toBe("2026-12-18");

    const week = getVietnamIsoWeekInfo(dt);
    expect(week.periodKey).toBe("2026-W51");
    expect(week.weekStartUtc.toISOString()).toBe("2026-12-13T17:00:00.000Z");
  });

  it("chặn xpDelta = 0 và lý do ngắn khi SUPER_ADMIN điều chỉnh XP", () => {
    expect(
      adminAdjustXpSchema.safeParse({ xpDelta: 0, reason: "Lý do hợp lệ" })
        .success,
    ).toBe(false);
    expect(
      adminAdjustXpSchema.safeParse({ xpDelta: -20, reason: "ngắn" }).success,
    ).toBe(false);
    expect(
      adminAdjustXpSchema.safeParse({
        xpDelta: -20,
        reason: "Điều chỉnh sai sót đối soát điểm kiểm tra",
      }).success,
    ).toBe(true);
  });
});
