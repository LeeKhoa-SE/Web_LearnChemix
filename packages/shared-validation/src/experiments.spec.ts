import { describe, expect, it } from "vitest";
import {
  adminCreateExperimentMediaSchema,
  adminReplaceExperimentStepsSchema,
  resolveVisualState,
  VISUAL_STATE_KEYS,
} from "./index";

describe("experiment visual_state_key registry & validation (Lát 1.3)", () => {
  it("mọi visual_state_key trong registry đều giải mã được kèm mô tả hiện tượng bằng chữ", () => {
    expect(VISUAL_STATE_KEYS.length).toBeGreaterThanOrEqual(16);
    for (const key of VISUAL_STATE_KEYS) {
      const def = resolveVisualState(key);
      expect(def).not.toBeNull();
      expect(def!.textDescription.length).toBeGreaterThan(10);
      expect(def!.badgeText.length).toBeGreaterThan(2);
    }
  });

  it("từ chối visual_state_key lạ (không im lặng bỏ qua)", () => {
    expect(resolveVisualState("UNKNOWN_MAGIC_STATE")).toBeNull();
    expect(
      adminReplaceExperimentStepsSchema.safeParse({
        steps: [
          {
            stepOrder: 1,
            title: "Bước 1",
            instruction: "Thả chất vào bình",
            phenomenonNote: "Hiện tượng lạ",
            visualStateKey: "UNKNOWN_MAGIC_STATE",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("chặn URL YouTube không hợp lệ khi gắn media YOUTUBE_EMBED", () => {
    expect(
      adminCreateExperimentMediaSchema.safeParse({
        mediaType: "YOUTUBE_EMBED",
        title: "Video giả",
        url: "https://evil.example/watch?v=M7lc1UVf-VE",
      }).success,
    ).toBe(false);
  });
});
