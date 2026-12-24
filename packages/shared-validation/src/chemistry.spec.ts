import { describe, expect, it } from "vitest";
import {
  adminCreateLessonResourceSchema,
  checkChemicalEquation,
  extractYouTubeVideoId,
  normalizeYouTubeEmbedUrl,
  quickCheckQuestionJsonSchema,
} from "./index";

describe("chemistry equation balancer, YouTube validator & lesson JSONB schemas", () => {
  it("kiểm tra đúng phương trình cân bằng (phân tử, ion, ngậm nước, chỉ số dưới)", () => {
    expect(checkChemicalEquation("2H2 + O2 -> 2H2O").balanced).toBe(true);
    expect(checkChemicalEquation("2KMnO4 -> K2MnO4 + MnO2 + O2").balanced).toBe(true);
    expect(checkChemicalEquation("Fe^3+ + 3OH^- -> Fe(OH)3↓").balanced).toBe(true);
    expect(checkChemicalEquation("CuSO4.5H2O -> CuSO4 + 5H2O").balanced).toBe(true);
    expect(checkChemicalEquation("2H₂ + O₂ → 2H₂O").balanced).toBe(true);
  });

  it("phát hiện đúng phương trình lệch nguyên tố, lệch điện tích hoặc sai cú pháp", () => {
    const unbalanced = checkChemicalEquation("H2 + O2 -> H2O");
    expect(unbalanced.balanced).toBe(false);
    expect(unbalanced.imbalancedElements?.["O"]).toEqual({ left: 2, right: 1 });

    const badCharge = checkChemicalEquation("Fe^2+ + 3OH^- -> Fe(OH)3");
    expect(badCharge.balanced).toBe(false);
    expect(badCharge.chargeLeft).toBe(-1);
    expect(badCharge.chargeRight).toBe(0);

    const badElement = checkChemicalEquation("2Xx + O2 -> 2XxO");
    expect(badElement.balanced).toBe(false);
    expect(badElement.parseError).toContain("Nguyên tố không tồn tại");
  });

  it("chỉ chấp nhận link YouTube hợp lệ và chuẩn hóa sang youtube-nocookie.com", () => {
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=M7lc1UVf-VE")).toBe("M7lc1UVf-VE");
    expect(extractYouTubeVideoId("https://youtu.be/M7lc1UVf-VE?t=10")).toBe("M7lc1UVf-VE");
    expect(normalizeYouTubeEmbedUrl("https://youtu.be/M7lc1UVf-VE")).toBe(
      "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
    );

    expect(extractYouTubeVideoId("http://youtube.com/watch?v=M7lc1UVf-VE")).toBeNull();
    expect(extractYouTubeVideoId("https://evil-youtube.com/watch?v=M7lc1UVf-VE")).toBeNull();
    expect(extractYouTubeVideoId("https://youtu.be/short")).toBeNull();
  });

  it("chặn câu Thử nhớ nhanh có 0 hoặc 2 đáp án đúng và chặn storageKey path traversal", () => {
    expect(
      quickCheckQuestionJsonSchema.safeParse({
        prompt: "Khí nào làm đục nước vôi trong?",
        options: [
          { key: "A", text: "CO2", isCorrect: true },
          { key: "B", text: "O2", isCorrect: true },
        ],
        explanation: "Sai vì có 2 đáp án đúng.",
      }).success,
    ).toBe(false);

    expect(
      adminCreateLessonResourceSchema.safeParse({
        resourceType: "PDF_DOCUMENT",
        title: "Tài liệu xấu",
        storageKey: "../secret/file.pdf",
      }).success,
    ).toBe(false);
  });
});
