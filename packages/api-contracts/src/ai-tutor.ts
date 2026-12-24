import type { ActiveGameSessionSummaryDto } from "./games";
import type { ActiveQuizAttemptSummaryDto } from "./quizzes";

export type AiMessageSenderRole = "USER" | "ASSISTANT" | "SYSTEM";

export type AiBlockReason =
  | "ACTIVE_GAME_SESSION"
  | "ACTIVE_QUIZ_ATTEMPT"
  | "SAFETY_FILTER"
  | "SELF_HARM_SUPPORT"
  | "OUT_OF_SCOPE";

export interface AiCitationDto {
  chunkId: string;
  sourceType: "LESSON_SECTION" | "EXPERIMENT";
  sourceId: string;
  title: string;
  snippet: string;
  href: string | null;
}

export interface AiUsageQuotaDto {
  usageDate: string;
  requestCount: number;
  dailyLimit: number;
  remainingRequests: number;
  tokenCount: number;
  dailyTokenLimit: number;
}

export interface AiTutorStatusDto {
  lockedByActiveGame: boolean;
  lockedByActiveQuiz: boolean;
  activeGameSession: ActiveGameSessionSummaryDto | null;
  activeQuizAttempt: ActiveQuizAttemptSummaryDto | null;
  quota: AiUsageQuotaDto;
  providerConfigured: boolean;
  modelName: string;
}

export interface AiConversationSummaryDto {
  id: string;
  title: string;
  lessonId: string | null;
  topicId: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessageDto {
  id: string;
  conversationId: string;
  senderRole: AiMessageSenderRole;
  content: string;
  citations: AiCitationDto[];
  modelName: string | null;
  tokensIn: number;
  tokensOut: number;
  wasBlocked: boolean;
  blockReason: AiBlockReason | null;
  createdAt: string;
}

export interface AiConversationMessagesDto {
  conversation: AiConversationSummaryDto;
  messages: AiMessageDto[];
}

export interface AiChatResponseDto {
  conversation: AiConversationSummaryDto;
  userMessage: AiMessageDto;
  assistantMessage: AiMessageDto;
  quota: AiUsageQuotaDto;
  hasInternalSources: boolean;
}
