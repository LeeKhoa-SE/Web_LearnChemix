import { describe, expect, it } from "vitest";
import { aiChatRequestSchema } from "./ai-tutor";

describe("AI Tutor validation (Lát 1.6)", () => {
  it("chấp nhận yêu cầu hỏi Hóa học hợp lệ và từ chối trường lạ / chuỗi quá ngắn", () => {
    const ok = aiChatRequestSchema.safeParse({
      message: "Giải thích định luật bảo toàn khối lượng lớp 8",
    });
    expect(ok.success).toBe(true);

    const tooShort = aiChatRequestSchema.safeParse({ message: "a" });
    expect(tooShort.success).toBe(false);

    const extraField = aiChatRequestSchema.safeParse({
      message: "Zn tác dụng HCl tạo khí gì?",
      bypassGuard: true,
    });
    expect(extraField.success).toBe(false);
  });
});
