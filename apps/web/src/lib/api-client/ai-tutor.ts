import type {
  AiChatResponseDto,
  AiConversationMessagesDto,
  AiConversationSummaryDto,
  AiTutorStatusDto,
} from "@learnchemix/api-contracts";
import type {
  AiChatRequest,
  AiConversationsQuery,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchAiTutorStatus(
  accessToken: string,
): Promise<ApiResult<AiTutorStatusDto>> {
  return apiRequest<AiTutorStatusDto>("/ai-tutor/status", { accessToken });
}

export function fetchAiConversations(
  accessToken: string,
  query: Partial<AiConversationsQuery> = {},
): Promise<ApiResult<AiConversationSummaryDto[]>> {
  return apiRequest<AiConversationSummaryDto[]>("/ai-tutor/conversations", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
    },
  });
}

export function fetchAiConversationMessages(
  accessToken: string,
  conversationId: string,
): Promise<ApiResult<AiConversationMessagesDto>> {
  return apiRequest<AiConversationMessagesDto>(
    `/ai-tutor/conversations/${encodeURIComponent(conversationId)}/messages`,
    { accessToken },
  );
}

export function deleteAiConversation(
  accessToken: string,
  conversationId: string,
): Promise<ApiResult<{ deleted: true; conversationId: string }>> {
  return apiRequest<{ deleted: true; conversationId: string }>(
    `/ai-tutor/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
      accessToken,
    },
  );
}

export function sendAiChatMessage(
  accessToken: string,
  body: AiChatRequest,
): Promise<ApiResult<AiChatResponseDto>> {
  return apiRequest<AiChatResponseDto>("/ai-tutor/chat", {
    method: "POST",
    accessToken,
    body,
  });
}
