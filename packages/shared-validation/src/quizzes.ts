import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const questionDifficultySchema = z.enum([
  "RECOGNITION",
  "UNDERSTANDING",
  "APPLICATION",
  "HIGH_APPLICATION",
]);

export const quizOptionKeySchema = z.enum(["A", "B", "C", "D"]);

export const quizSourceSchema = z.enum([
  "RANDOM_GENERATED",
  "CUSTOM_USER",
  "TEACHER_CURATED",
]);

export const quizDifficultyFilterSchema = z.enum([
  "MIXED",
  "RECOGNITION",
  "UNDERSTANDING",
  "APPLICATION",
  "HIGH_APPLICATION",
]);

export const quizVisibilitySchema = z.enum(["PRIVATE", "GROUP_ONLY", "PUBLIC"]);

export const quizStatusSchema = z.enum([
  "DRAFT",
  "IN_REVIEW",
  "PUBLISHED",
  "ARCHIVED",
]);

export const quizAccessTierSchema = z.enum(["FREE", "PREMIUM"]);

/**
 * Hạn mức mặc định gói FREE theo QD-21 (sẽ đọc từ bảng `subscription_plans` ở Lát 2.3).
 */
export const DEFAULT_FREE_QUIZ_LIMITS = {
  planCode: "FREE" as const,
  maxRandomQuizzesPerWeek: 3,
  maxQuestionsPerRandomQuiz: 20,
  maxCustomQuizzesTotal: 5,
  maxQuestionsPerCustomQuiz: 20,
  canUseHighDifficultyQuiz: false,
} as const;

/**
 * Giới hạn chống cày XP cho QUIZ_ATTEMPT (QD-19): tối đa 3 lượt nhận XP/ngày theo Asia/Ho_Chi_Minh.
 */
export const MAX_QUIZ_XP_ATTEMPTS_PER_DAY = 3;

/**
 * Thời hạn tối đa của một phiên Quiz nếu không đặt giới hạn thời gian (120 phút = 2 giờ — QD-06).
 */
export const DEFAULT_MAX_QUIZ_ATTEMPT_MINUTES = 120;

/**
 * Zod schema cho cột JSONB `quizzes.topic_ids` (30-database-prisma.md, lc-database-migration).
 */
export const quizTopicIdsJsonSchema = z.array(z.string().uuid()).max(20);

const quizOptionInputSchema = z
  .object({
    optionKey: quizOptionKeySchema,
    contentText: z
      .string()
      .trim()
      .min(1, "Nội dung đáp án không được để trống.")
      .max(500, "Nội dung đáp án tối đa 500 ký tự."),
    isCorrect: z.boolean(),
  })
  .strict();

export const fourQuizOptionsSchema = z
  .array(quizOptionInputSchema)
  .length(4, "Mỗi câu trắc nghiệm bắt buộc có đúng 4 phương án A, B, C, D.")
  .superRefine((options, ctx) => {
    const keys = new Set(options.map((o) => o.optionKey));
    if (keys.size !== 4) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Bốn phương án phải có đủ và không trùng các khóa A, B, C, D.",
      });
    }
    const correctCount = options.filter((o) => o.isCorrect).length;
    if (correctCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Mỗi câu trắc nghiệm phải có đúng 1 đáp án đúng.",
      });
    }
  });

// ============================================================================
// Admin Question Bank Schemas (W41*)
// ============================================================================

export const adminQuestionBankQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    difficulty: questionDifficultySchema.optional(),
    accessTier: quizAccessTierSchema.optional(),
    isApproved: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    isActive: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const adminCreateBankQuestionSchema = z
  .object({
    gradeId: z.string().uuid("Khối lớp không hợp lệ."),
    topicId: z.string().uuid("Chuyên đề không hợp lệ."),
    difficulty: questionDifficultySchema,
    accessTier: quizAccessTierSchema.default("FREE"),
    promptMarkdown: z
      .string()
      .trim()
      .min(10, "Nội dung câu hỏi tối thiểu 10 ký tự.")
      .max(2000, "Nội dung câu hỏi tối đa 2000 ký tự."),
    explanationMarkdown: z
      .string()
      .trim()
      .min(5, "Lời giải thích tối thiểu 5 ký tự.")
      .max(2000, "Lời giải thích tối đa 2000 ký tự."),
    options: fourQuizOptionsSchema,
  })
  .strict();

export const adminUpdateBankQuestionSchema = z
  .object({
    gradeId: z.string().uuid("Khối lớp không hợp lệ.").optional(),
    topicId: z.string().uuid("Chuyên đề không hợp lệ.").optional(),
    difficulty: questionDifficultySchema.optional(),
    accessTier: quizAccessTierSchema.optional(),
    promptMarkdown: z
      .string()
      .trim()
      .min(10, "Nội dung câu hỏi tối thiểu 10 ký tự.")
      .max(2000, "Nội dung câu hỏi tối đa 2000 ký tự.")
      .optional(),
    explanationMarkdown: z
      .string()
      .trim()
      .min(5, "Lời giải thích tối thiểu 5 ký tự.")
      .max(2000, "Lời giải thích tối đa 2000 ký tự.")
      .optional(),
    options: fourQuizOptionsSchema.optional(),
    autoApproveSuperseded: z.boolean().optional(),
  })
  .strict();

export const adminApproveBankQuestionSchema = z
  .object({
    isApproved: z.boolean(),
  })
  .strict();

export const adminModeratePublicQuizSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

// ============================================================================
// User Quiz Schemas (W31, W32, W33, W40*)
// ============================================================================

export const quizzesListQuerySchema = paginationQuerySchema
  .extend({
    scope: z.enum(["mine", "public"]).default("mine"),
    gradeId: z.string().uuid().optional(),
    quizSource: quizSourceSchema.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const bankAvailabilityQuerySchema = z
  .object({
    gradeId: z.string().uuid("Khối lớp không hợp lệ."),
    topicIds: z
      .union([z.string().uuid(), z.array(z.string().uuid())])
      .optional()
      .transform((val) => {
        if (!val) return [] as string[];
        return Array.isArray(val) ? val : [val];
      }),
    difficultyFilter: quizDifficultyFilterSchema.default("MIXED"),
  })
  .strict();

export const generateRandomQuizSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Tên bộ Quiz tối thiểu 3 ký tự.")
      .max(200, "Tên bộ Quiz tối đa 200 ký tự.")
      .optional(),
    gradeId: z.string().uuid("Khối lớp không hợp lệ."),
    topicIds: z.array(z.string().uuid()).max(20).default([]),
    difficultyFilter: quizDifficultyFilterSchema.default("MIXED"),
    questionCount: z
      .number()
      .int("Số câu phải là số nguyên.")
      .min(1, "Cần tối thiểu 1 câu hỏi.")
      .max(50, "Tối đa 50 câu mỗi bộ Quiz."),
    timeLimitMinutes: z
      .number()
      .int()
      .min(1, "Thời gian làm bài tối thiểu 1 phút.")
      .max(120, "Thời gian làm bài tối đa 120 phút.")
      .nullable()
      .optional(),
  })
  .strict();

export const customQuizQuestionInputSchema = z
  .object({
    customPrompt: z
      .string()
      .trim()
      .min(5, "Nội dung câu hỏi tối thiểu 5 ký tự.")
      .max(2000, "Nội dung câu hỏi tối đa 2000 ký tự."),
    customExplanation: z
      .string()
      .trim()
      .max(2000, "Lời giải thích tối đa 2000 ký tự.")
      .nullable()
      .optional(),
    difficulty: questionDifficultySchema.default("UNDERSTANDING"),
    points: z.number().int().min(1).max(10).default(1),
    options: fourQuizOptionsSchema,
  })
  .strict();

export const createCustomQuizSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Tên bộ Quiz tối thiểu 3 ký tự.")
      .max(200, "Tên bộ Quiz tối đa 200 ký tự."),
    description: z.string().trim().max(1000).nullable().optional(),
    gradeId: z.string().uuid("Khối lớp không hợp lệ."),
    topicIds: z.array(z.string().uuid()).max(20).default([]),
    visibility: quizVisibilitySchema.default("PRIVATE"),
    timeLimitMinutes: z
      .number()
      .int()
      .min(1, "Thời gian làm bài tối thiểu 1 phút.")
      .max(120, "Thời gian làm bài tối đa 120 phút.")
      .nullable()
      .optional(),
    questions: z
      .array(customQuizQuestionInputSchema)
      .min(1, "Bộ Quiz phải có ít nhất 1 câu hỏi.")
      .max(50, "Tối đa 50 câu mỗi bộ Quiz."),
  })
  .strict();

export const updateCustomQuizSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Tên bộ Quiz tối thiểu 3 ký tự.")
      .max(200, "Tên bộ Quiz tối đa 200 ký tự.")
      .optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    gradeId: z.string().uuid("Khối lớp không hợp lệ.").optional(),
    topicIds: z.array(z.string().uuid()).max(20).optional(),
    visibility: quizVisibilitySchema.optional(),
    timeLimitMinutes: z
      .number()
      .int()
      .min(1)
      .max(120)
      .nullable()
      .optional(),
    questions: z
      .array(customQuizQuestionInputSchema)
      .min(1, "Bộ Quiz phải có ít nhất 1 câu hỏi.")
      .max(50, "Tối đa 50 câu mỗi bộ Quiz.")
      .optional(),
  })
  .strict();

export const submitQuizAttemptSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            quizQuestionId: z.string().uuid("ID câu hỏi không hợp lệ."),
            selectedOptionKey: quizOptionKeySchema,
          })
          .strict(),
      )
      .max(100),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const ans of data.answers) {
      if (seen.has(ans.quizQuestionId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Không được gửi trùng nhiều đáp án cho cùng một câu hỏi.",
        });
        return;
      }
      seen.add(ans.quizQuestionId);
    }
  });

export const myQuizAttemptsQuerySchema = paginationQuerySchema.strict();

// ============================================================================
// Pure Scoring & XP Helpers (100% deterministic, unit-tested)
// ============================================================================

/**
 * Tính điểm thang 10 theo lc-quiz-teacher:
 * `score_10 = correct_points / total_points * 10`, làm tròn 2 chữ số thập phân.
 */
export function calculateQuizScore10(
  correctPoints: number,
  totalPoints: number,
): number {
  if (totalPoints <= 0 || correctPoints <= 0) {
    return 0;
  }
  const clampedCorrect = Math.min(correctPoints, totalPoints);
  return Math.round((clampedCorrect / totalPoints) * 1000) / 100;
}

/**
 * Tính XP thô cho lượt làm bài Quiz (QD-19):
 * - `CUSTOM_USER`: luôn 0 XP (chống tự tạo đề dễ cày điểm).
 * - `RANDOM_GENERATED` / `TEACHER_CURATED`:
 *   - `correctCount <= 0` hoặc `score10 <= 0` => 0 XP.
 *   - Ngược lại: `Math.max(5, Math.round(score10 * 3.5))` (tối đa 35 XP ở 10.00/10, khớp W32).
 */
export function calculateQuizRawXp(params: {
  quizSource: "RANDOM_GENERATED" | "CUSTOM_USER" | "TEACHER_CURATED";
  score10: number;
  correctCount: number;
}): number {
  if (params.quizSource === "CUSTOM_USER") {
    return 0;
  }
  if (params.correctCount <= 0 || params.score10 <= 0) {
    return 0;
  }
  return Math.min(35, Math.max(5, Math.round(params.score10 * 3.5)));
}

export type AdminQuestionBankQuery = z.infer<
  typeof adminQuestionBankQuerySchema
>;
export type AdminCreateBankQuestionRequest = z.infer<
  typeof adminCreateBankQuestionSchema
>;
export type AdminUpdateBankQuestionRequest = z.infer<
  typeof adminUpdateBankQuestionSchema
>;
export type AdminApproveBankQuestionRequest = z.infer<
  typeof adminApproveBankQuestionSchema
>;
export type AdminModeratePublicQuizRequest = z.infer<
  typeof adminModeratePublicQuizSchema
>;
export type QuizzesListQuery = z.infer<typeof quizzesListQuerySchema>;
export type BankAvailabilityQuery = z.infer<typeof bankAvailabilityQuerySchema>;
export type GenerateRandomQuizRequest = z.infer<
  typeof generateRandomQuizSchema
>;
export type CreateCustomQuizRequest = z.infer<typeof createCustomQuizSchema>;
export type UpdateCustomQuizRequest = z.infer<typeof updateCustomQuizSchema>;
export type SubmitQuizAttemptRequest = z.infer<typeof submitQuizAttemptSchema>;
export type MyQuizAttemptsQuery = z.infer<typeof myQuizAttemptsQuerySchema>;
