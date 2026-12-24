import { describe, expect, it } from "vitest";
import {
  adminCreateBankQuestionSchema,
  calculateQuizRawXp,
  calculateQuizScore10,
  fourQuizOptionsSchema,
  submitQuizAttemptSchema,
} from "./quizzes";

describe("quizzes shared-validation & scoring helpers", () => {
  it("tính điểm thang 10 chính xác và làm tròn 2 chữ số", () => {
    expect(calculateQuizScore10(0, 10)).toBe(0);
    expect(calculateQuizScore10(5, 5)).toBe(10);
    expect(calculateQuizScore10(2, 3)).toBe(6.67);
    expect(calculateQuizScore10(1, 3)).toBe(3.33);
    expect(calculateQuizScore10(7, 8)).toBe(8.75);
    expect(calculateQuizScore10(0, 0)).toBe(0);
  });

  it("tính XP Quiz đúng QD-19: CUSTOM_USER luôn 0 XP, tối đa 35 XP", () => {
    expect(
      calculateQuizRawXp({
        quizSource: "CUSTOM_USER",
        score10: 10,
        correctCount: 10,
      }),
    ).toBe(0);

    expect(
      calculateQuizRawXp({
        quizSource: "RANDOM_GENERATED",
        score10: 10,
        correctCount: 5,
      }),
    ).toBe(35);

    expect(
      calculateQuizRawXp({
        quizSource: "TEACHER_CURATED",
        score10: 8,
        correctCount: 4,
      }),
    ).toBe(28);

    expect(
      calculateQuizRawXp({
        quizSource: "RANDOM_GENERATED",
        score10: 1,
        correctCount: 1,
      }),
    ).toBe(5);

    expect(
      calculateQuizRawXp({
        quizSource: "RANDOM_GENERATED",
        score10: 0,
        correctCount: 0,
      }),
    ).toBe(0);
  });

  it("chỉ chấp nhận đúng 4 đáp án A/B/C/D và đúng 1 đáp án đúng", () => {
    const valid = fourQuizOptionsSchema.safeParse([
      { optionKey: "A", contentText: "24,79 L", isCorrect: true },
      { optionKey: "B", contentText: "22,40 L", isCorrect: false },
      { optionKey: "C", contentText: "24,00 L", isCorrect: false },
      { optionKey: "D", contentText: "12,395 L", isCorrect: false },
    ]);
    expect(valid.success).toBe(true);

    const twoCorrect = fourQuizOptionsSchema.safeParse([
      { optionKey: "A", contentText: "1", isCorrect: true },
      { optionKey: "B", contentText: "2", isCorrect: true },
      { optionKey: "C", contentText: "3", isCorrect: false },
      { optionKey: "D", contentText: "4", isCorrect: false },
    ]);
    expect(twoCorrect.success).toBe(false);

    const dupKey = fourQuizOptionsSchema.safeParse([
      { optionKey: "A", contentText: "1", isCorrect: true },
      { optionKey: "A", contentText: "2", isCorrect: false },
      { optionKey: "C", contentText: "3", isCorrect: false },
      { optionKey: "D", contentText: "4", isCorrect: false },
    ]);
    expect(dupKey.success).toBe(false);
  });

  it("từ chối trường lạ trên create bank question và từ chối nộp trùng quizQuestionId", () => {
    const extraField = adminCreateBankQuestionSchema.safeParse({
      gradeId: "00000000-0000-4000-8000-000000000001",
      topicId: "00000000-0000-4000-8000-000000000002",
      difficulty: "RECOGNITION",
      accessTier: "FREE",
      promptMarkdown: "Câu hỏi hợp lệ trên 10 ký tự",
      explanationMarkdown: "Giải thích hợp lệ",
      options: [
        { optionKey: "A", contentText: "1", isCorrect: true },
        { optionKey: "B", contentText: "2", isCorrect: false },
        { optionKey: "C", contentText: "3", isCorrect: false },
        { optionKey: "D", contentText: "4", isCorrect: false },
      ],
      isApproved: true, // trường lạ bị cấm
    });
    expect(extraField.success).toBe(false);

    const dupSubmit = submitQuizAttemptSchema.safeParse({
      answers: [
        {
          quizQuestionId: "00000000-0000-4000-8000-000000000010",
          selectedOptionKey: "A",
        },
        {
          quizQuestionId: "00000000-0000-4000-8000-000000000010",
          selectedOptionKey: "B",
        },
      ],
    });
    expect(dupSubmit.success).toBe(false);
  });
});
