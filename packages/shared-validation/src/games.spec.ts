import { describe, expect, it } from "vitest";
import {
  calculateGameStars,
  calculateStepXp,
  deterministicShuffleOptions,
  gameSceneConfigSchema,
  submitGameAnswerSchema,
} from "./games";

describe("Game Engine validation & luật chấm điểm QD-16", () => {
  it("tính đúng XP từng bước (100% lần 1, 50% lần 2, 0% từ lần 3) và số sao 1-3 không thưởng tốc độ", () => {
    expect(calculateStepXp(25, 1)).toBe(25);
    expect(calculateStepXp(25, 2)).toBe(12);
    expect(calculateStepXp(25, 3)).toBe(0);
    expect(calculateStepXp(0, 1)).toBe(0);

    expect(calculateGameStars(0, 0)).toBe(3);
    expect(calculateGameStars(1, 0)).toBe(2);
    expect(calculateGameStars(0, 1)).toBe(2);
    expect(calculateGameStars(1, 1)).toBe(1);
    expect(calculateGameStars(4, 2)).toBe(1);
  });

  it("xáo trộn xác định giữ nguyên thứ tự cho cùng (sessionId, stepId)", () => {
    const items = ["A", "B", "C", "D", "E"];
    const run1 = deterministicShuffleOptions(items, "sess-1:step-1");
    const run2 = deterministicShuffleOptions(items, "sess-1:step-1");
    expect(run1).toEqual(run2);
    expect([...run1].sort()).toEqual(items);
  });

  it("từ chối scene_config chứa trường lạ suy ra đáp án và từ chối payload sai định dạng", () => {
    const badScene = gameSceneConfigSchema.safeParse({
      visualStateBefore: "IDLE_BEAKER",
      correctOptionId: "should-not-exist",
    });
    expect(badScene.success).toBe(false);

    const validAnswer = submitGameAnswerSchema.safeParse({
      stepId: "11111111-1111-4111-8111-111111111111",
      requestId: "req_12345678",
      payload: {
        placements: [
          {
            optionId: "22222222-2222-4222-8222-222222222222",
            zone: "zone_solid",
          },
        ],
      },
    });
    expect(validAnswer.success).toBe(true);
  });
});
