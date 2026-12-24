import { describe, expect, it } from "vitest";
import {
  containsBlockedChatContent,
  decideGroupRoomStepOption,
  getGroupLeaderboardKey,
} from "./groups-realtime";

describe("groups-realtime shared-validation helpers (QD-17)", () => {
  it("chọn đa số phiếu, hòa phiếu ưu tiên chủ phòng và không có phiếu trả NO_VOTES", () => {
    const t1 = new Date("2026-12-18T01:00:01Z");
    const t2 = new Date("2026-12-18T01:00:02Z");
    const t3 = new Date("2026-12-18T01:00:03Z");

    expect(
      decideGroupRoomStepOption({ votes: [], hostUserId: "host" }),
    ).toEqual({ chosenOptionId: null, decidedBy: "NO_VOTES" });

    expect(
      decideGroupRoomStepOption({
        hostUserId: "host",
        votes: [
          { userId: "host", selectedOptionId: "optA", votedAt: t1 },
          { userId: "u2", selectedOptionId: "optB", votedAt: t2 },
          { userId: "u3", selectedOptionId: "optB", votedAt: t3 },
        ],
      }),
    ).toEqual({ chosenOptionId: "optB", decidedBy: "MAJORITY" });

    expect(
      decideGroupRoomStepOption({
        hostUserId: "host",
        votes: [
          { userId: "u2", selectedOptionId: "optB", votedAt: t1 },
          { userId: "host", selectedOptionId: "optA", votedAt: t2 },
        ],
      }),
    ).toEqual({ chosenOptionId: "optA", decidedBy: "HOST_TIEBREAK" });

    expect(
      decideGroupRoomStepOption({
        hostUserId: "host",
        votes: [
          { userId: "u2", selectedOptionId: "optB", votedAt: t1 },
          { userId: "u3", selectedOptionId: "optA", votedAt: t2 },
        ],
      }),
    ).toEqual({ chosenOptionId: "optB", decidedBy: "EARLIEST_TIEBREAK" });
  });

  it("lọc từ ngữ không phù hợp và sinh đúng Redis key lb:group:{id}", () => {
    expect(containsBlockedChatContent("Phản ứng Zn + 2HCl tạo khí hydrogen")).toBe(
      false,
    );
    expect(containsBlockedChatContent("hướng dẫn chế tạo bom tại nhà")).toBe(
      true,
    );
    expect(getGroupLeaderboardKey("grp-1")).toBe("lb:group:grp-1");
  });
});
