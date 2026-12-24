import { z } from "zod";
import { safeHttpsUrlSchema } from "./auth";
import { visualStateKeySchema } from "./experiments";
import { slugSchema } from "./lessons";
import { paginationQuerySchema } from "./pagination";

export const gameDifficultySchema = z.enum(["EASY", "MEDIUM", "HARD"]);

export const gameLevelStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);

export const gameStepTypeSchema = z.enum([
  "VIDEO_INTRO",
  "DRAG_DROP_REAGENT",
  "DRAG_DROP_APPARATUS",
  "MULTIPLE_CHOICE",
  "PREDICT_PHENOMENON",
]);

export const gameSessionStatusSchema = z.enum([
  "IN_PROGRESS",
  "COMPLETED",
  "ABANDONED",
  "EXPIRED",
]);

export const gameDropZoneSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9_]+$/, "Mã vùng thả chỉ gồm chữ thường, số và dấu _"),
    label: z.string().trim().min(2).max(120),
  })
  .strict();

export type GameDropZoneConfig = z.infer<typeof gameDropZoneSchema>;

/**
 * Cấu hình cảnh 2D của từng bước game (JSONB).
 * Dùng .strict() để chặn tuyệt đối mọi trường lạ hoặc trường suy ra đáp án.
 * Lưu ý: visualStateAfter bị tách ra ở mapper, chỉ trả về sau khi server xác nhận đúng.
 */
export const gameSceneConfigSchema = z
  .object({
    visualStateBefore: visualStateKeySchema.default("IDLE_BEAKER"),
    visualStateAfter: visualStateKeySchema.optional(),
    zones: z.array(gameDropZoneSchema).max(6).optional(),
    videoEmbedUrl: safeHttpsUrlSchema.optional(),
    videoWatchUrl: safeHttpsUrlSchema.optional(),
    safetyNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export type GameSceneConfig = z.infer<typeof gameSceneConfigSchema>;

// --- Pure Scoring & Shuffling Rules (QD-16, lc-game-engine) ---

/**
 * Luật XP từng bước theo QD-16:
 * - Đúng lần 1: 100% stepXp
 * - Đúng lần 2: 50% stepXp (làm tròn xuống)
 * - Từ lần 3 trở đi: 0 XP (vẫn làm tới khi đúng để qua bước)
 */
export function calculateStepXp(stepXp: number, attemptNumber: number): number {
  if (stepXp <= 0) return 0;
  if (attemptNumber <= 1) return stepXp;
  if (attemptNumber === 2) return Math.floor(stepXp / 2);
  return 0;
}

/**
 * Luật tính số sao 1–3 theo QD-16 (KHÔNG áp dụng thưởng tốc độ):
 * - 3 sao: 0 lần sai và 0 lần dùng gợi ý
 * - 2 sao: tổng số lần sai + số lần dùng gợi ý <= 1
 * - 1 sao: hoàn thành màn
 */
export function calculateGameStars(
  wrongAttemptsCount: number,
  hintsUsed: number,
): 1 | 2 | 3 {
  const penalties = Math.max(0, wrongAttemptsCount) + Math.max(0, hintsUsed);
  if (penalties === 0) return 3;
  if (penalties === 1) return 2;
  return 1;
}

/**
 * Xáo trộn xác định (deterministic Fisher-Yates) theo seed (sessionId:stepId)
 * để mỗi phiên chơi có thứ tự phương án khác sort_order gốc nhưng giữ nguyên khi tải lại trang.
 */
export function deterministicShuffleOptions<T>(
  items: readonly T[],
  seed: string,
): T[] {
  const result = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  let state = hash >>> 0 || 1;
  const nextRand = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return result;
}

// --- Learner API Schemas ---

export const gameLevelsListQuerySchema = paginationQuerySchema
  .extend({
    gradeCode: z
      .enum(["GRADE_8", "GRADE_9", "GRADE_10", "GRADE_11", "GRADE_12"])
      .optional(),
    topicId: z.string().uuid().optional(),
    difficulty: gameDifficultySchema.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type GameLevelsListQuery = z.infer<typeof gameLevelsListQuerySchema>;

export const videoIntroAnswerPayloadSchema = z
  .object({
    acknowledged: z.literal(true),
  })
  .strict();

export const dragDropPlacementSchema = z
  .object({
    optionId: z.string().uuid(),
    zone: z.string().trim().min(1).max(64),
  })
  .strict();

export const dragDropAnswerPayloadSchema = z
  .object({
    placements: z.array(dragDropPlacementSchema).min(1).max(12),
  })
  .strict();

export const singleChoiceAnswerPayloadSchema = z
  .object({
    optionId: z.string().uuid(),
  })
  .strict();

export const gameAnswerPayloadSchema = z.union([
  videoIntroAnswerPayloadSchema,
  dragDropAnswerPayloadSchema,
  singleChoiceAnswerPayloadSchema,
]);

export type GameAnswerPayload = z.infer<typeof gameAnswerPayloadSchema>;

export const submitGameAnswerSchema = z
  .object({
    stepId: z.string().uuid(),
    requestId: z
      .string()
      .trim()
      .min(8)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, "requestId chỉ gồm chữ, số, - và _"),
    payload: gameAnswerPayloadSchema,
    responseTimeMs: z.coerce.number().int().min(0).max(7_200_000).optional(),
  })
  .strict();

export type SubmitGameAnswerRequest = z.infer<typeof submitGameAnswerSchema>;

// --- Admin CMS Games Schemas (W30) ---

export const adminGameLevelsQuerySchema = paginationQuerySchema
  .extend({
    topicId: z.string().uuid().optional(),
    difficulty: gameDifficultySchema.optional(),
    status: gameLevelStatusSchema.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type AdminGameLevelsQuery = z.infer<typeof adminGameLevelsQuerySchema>;

export const adminCreateGameLevelSchema = z
  .object({
    topicId: z.string().uuid(),
    experimentId: z.string().uuid().nullable().optional(),
    slug: slugSchema,
    title: z.string().trim().min(3).max(250),
    description: z.string().trim().min(10).max(2000),
    difficulty: gameDifficultySchema.default("EASY"),
    unlockOrder: z.coerce.number().int().min(1).max(999),
    prerequisiteLevelId: z.string().uuid().nullable().optional(),
    baseXp: z.coerce.number().int().min(0).max(500).default(20),
    timeLimitSeconds: z.coerce.number().int().min(30).max(7200).nullable().optional(),
  })
  .strict();

export type AdminCreateGameLevelRequest = z.infer<
  typeof adminCreateGameLevelSchema
>;

export const adminUpdateGameLevelSchema = z
  .object({
    topicId: z.string().uuid().optional(),
    experimentId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(3).max(250).optional(),
    description: z.string().trim().min(10).max(2000).optional(),
    difficulty: gameDifficultySchema.optional(),
    unlockOrder: z.coerce.number().int().min(1).max(999).optional(),
    prerequisiteLevelId: z.string().uuid().nullable().optional(),
    baseXp: z.coerce.number().int().min(0).max(500).optional(),
    timeLimitSeconds: z.coerce.number().int().min(30).max(7200).nullable().optional(),
  })
  .strict();

export type AdminUpdateGameLevelRequest = z.infer<
  typeof adminUpdateGameLevelSchema
>;

export const adminGameOptionInputSchema = z
  .object({
    optionKey: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(/^[A-Za-z0-9_]+$/, "optionKey chỉ gồm chữ, số và _"),
    label: z.string().trim().min(1).max(250),
    chemicalFormula: z.string().trim().max(120).nullable().optional(),
    targetZone: z.string().trim().max(64).nullable().optional(),
    isCorrect: z.boolean(),
    feedbackText: z.string().trim().max(500).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).max(99).default(0),
  })
  .strict();

export const adminGameQuestionInputSchema = z
  .object({
    promptText: z.string().trim().min(5).max(1000),
    explanationAfterAnswer: z.string().trim().min(5).max(1500),
    pointsXp: z.coerce.number().int().min(0).max(200).default(20),
    options: z.array(adminGameOptionInputSchema).min(2).max(10),
  })
  .strict();

export const adminGameStepInputSchema = z
  .object({
    stepOrder: z.coerce.number().int().min(1).max(50),
    stepType: gameStepTypeSchema,
    title: z.string().trim().min(2).max(200),
    instruction: z.string().trim().min(5).max(1500),
    hintText: z.string().trim().max(800).nullable().optional(),
    sceneConfig: gameSceneConfigSchema,
    stepXp: z.coerce.number().int().min(0).max(200).default(20),
    question: adminGameQuestionInputSchema.nullable().optional(),
  })
  .strict();

export const adminReplaceGameStepsSchema = z
  .object({
    steps: z
      .array(adminGameStepInputSchema)
      .max(30)
      .refine(
        (items) =>
          new Set(items.map((item) => item.stepOrder)).size === items.length,
        "Thứ tự stepOrder không được trùng lặp",
      ),
  })
  .strict();

export type AdminReplaceGameStepsRequest = z.infer<
  typeof adminReplaceGameStepsSchema
>;

export const adminUpdateGameLevelStatusSchema = z
  .object({
    status: gameLevelStatusSchema,
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export type AdminUpdateGameLevelStatusRequest = z.infer<
  typeof adminUpdateGameLevelStatusSchema
>;
