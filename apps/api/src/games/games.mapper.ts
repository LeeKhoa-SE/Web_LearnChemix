import type {
  GameSceneConfigPublicDto,
  GameStepPublicDto,
} from "@learnchemix/api-contracts";
import {
  deterministicShuffleOptions,
  gameSceneConfigSchema,
  type GameSceneConfig,
} from "@learnchemix/shared-validation";
import type { GameStepType } from "@prisma/client";

export interface RawStepForPublicMapping {
  id: string;
  stepOrder: number;
  stepType: GameStepType;
  title: string;
  instruction: string;
  hintText: string | null;
  sceneConfig: unknown;
  stepXp: number;
  question: {
    id: string;
    promptText: string;
    pointsXp: number;
    options: Array<{
      id: string;
      optionKey: string;
      label: string;
      chemicalFormula: string | null;
      sortOrder: number;
    }>;
  } | null;
}

export function parseGameSceneConfig(raw: unknown): GameSceneConfig {
  const parsed = gameSceneConfigSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }
  return { visualStateBefore: "IDLE_BEAKER" };
}

/**
 * Tách tuyệt đối visualStateAfter khỏi sceneConfig gửi xuống client trước khi nộp.
 */
export function toPublicSceneConfig(raw: unknown): GameSceneConfigPublicDto {
  const parsed = parseGameSceneConfig(raw);
  return {
    visualStateBefore: parsed.visualStateBefore,
    ...(parsed.zones ? { zones: parsed.zones } : {}),
    ...(parsed.videoEmbedUrl ? { videoEmbedUrl: parsed.videoEmbedUrl } : {}),
    ...(parsed.videoWatchUrl ? { videoWatchUrl: parsed.videoWatchUrl } : {}),
    ...(parsed.safetyNote ? { safetyNote: parsed.safetyNote } : {}),
  };
}

/**
 * Chuyển bước game sang DTO công khai cho người chơi:
 * - Không bao giờ trả isCorrect, targetZone, feedbackText, explanationAfterAnswer, visualStateAfter.
 * - Xáo trộn xác định danh sách phương án theo (sessionId:stepId).
 */
export function toPublicGameStep(
  step: RawStepForPublicMapping,
  sessionId: string,
): GameStepPublicDto {
  const sortedOptions = step.question
    ? [...step.question.options].sort((a, b) => a.sortOrder - b.sortOrder)
    : [];

  const shuffledOptions = deterministicShuffleOptions(
    sortedOptions,
    `${sessionId}:${step.id}`,
  );

  return {
    id: step.id,
    stepOrder: step.stepOrder,
    stepType: step.stepType,
    title: step.title,
    instruction: step.instruction,
    hasHint: Boolean(step.hintText && step.hintText.trim().length > 0),
    stepXp: step.stepXp,
    sceneConfig: toPublicSceneConfig(step.sceneConfig),
    question: step.question
      ? {
          id: step.question.id,
          promptText: step.question.promptText,
          pointsXp: step.question.pointsXp,
          options: shuffledOptions.map((opt) => ({
            id: opt.id,
            optionKey: opt.optionKey,
            label: opt.label,
            chemicalFormula: opt.chemicalFormula,
          })),
        }
      : null,
  };
}
