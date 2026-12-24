import type {
  ExperimentMediaPublicDto,
  ExperimentStepPublicDto,
  ExperimentViewSummaryDto,
} from "@learnchemix/api-contracts";
import {
  extractYouTubeVideoId,
  normalizeYouTubeEmbedUrl,
} from "@learnchemix/shared-validation";
import type {
  ExperimentMedia,
  ExperimentStep,
  UserExperimentView,
} from "@prisma/client";
import { toQuickCheckPublicDto } from "../lessons/lessons.mapper";

export function toExperimentViewSummaryDto(
  view: UserExperimentView | null | undefined,
): ExperimentViewSummaryDto {
  if (!view) {
    return {
      lastStepOrder: 0,
      isCompleted: false,
      watchSeconds: 0,
      lastViewedAt: null,
    };
  }
  return {
    lastStepOrder: view.lastStepOrder,
    isCompleted: view.isCompleted,
    watchSeconds: view.watchSeconds,
    lastViewedAt: view.lastViewedAt.toISOString(),
  };
}

export function toExperimentMediaPublicDto(
  media: ExperimentMedia,
): ExperimentMediaPublicDto {
  let embedUrl: string | null = null;
  let watchUrl: string | null = null;

  if (media.mediaType === "YOUTUBE_EMBED") {
    const videoId = extractYouTubeVideoId(media.url);
    embedUrl = normalizeYouTubeEmbedUrl(media.url);
    watchUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
  }

  return {
    id: media.id,
    mediaType: media.mediaType,
    title: media.title,
    embedUrl,
    watchUrl,
    url: embedUrl ?? media.url,
    channelName: media.channelName,
    durationSeconds: media.durationSeconds,
    sortOrder: media.sortOrder,
  };
}

/**
 * Bước thí nghiệm cho người học: strip tuyệt đối isCorrect & explanation (Bất biến 1).
 */
export function toExperimentStepPublicDto(
  step: ExperimentStep,
): ExperimentStepPublicDto {
  return {
    id: step.id,
    stepOrder: step.stepOrder,
    title: step.title,
    instruction: step.instruction,
    phenomenonNote: step.phenomenonNote,
    visualStateKey: step.visualStateKey,
    quickQuestion: toQuickCheckPublicDto(step.quickQuestionJson),
  };
}
