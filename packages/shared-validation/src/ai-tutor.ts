import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const aiMessageSenderRoleSchema = z.enum(["USER", "ASSISTANT", "SYSTEM"]);

export const aiBlockReasonSchema = z.enum([
  "ACTIVE_GAME_SESSION",
  "SAFETY_FILTER",
  "SELF_HARM_SUPPORT",
  "OUT_OF_SCOPE",
]);

export const aiConversationsQuerySchema = paginationQuerySchema.strict();

export type AiConversationsQuery = z.infer<typeof aiConversationsQuerySchema>;

export const aiChatRequestSchema = z
  .object({
    conversationId: z.string().uuid().optional(),
    lessonId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    message: z
      .string()
      .trim()
      .min(2, "Câu hỏi cần có ít nhất 2 ký tự")
      .max(2000, "Câu hỏi tối đa 2000 ký tự"),
  })
  .strict();

export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;

export const citedChunkIdsJsonSchema = z.array(z.string().uuid()).max(10);
