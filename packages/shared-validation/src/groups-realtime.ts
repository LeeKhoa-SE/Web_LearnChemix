import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const groupSharedItemTypeSchema = z.enum([
  "LESSON",
  "GAME_LEVEL",
  "WEEKLY_CHALLENGE",
]);

export const createGroupSharedItemSchema = z
  .object({
    itemType: groupSharedItemTypeSchema,
    targetId: z.string().uuid("Mã học liệu không hợp lệ."),
    title: z.string().trim().min(2).max(200),
    goalTargetCount: z.number().int().min(1).max(1000).optional().nullable(),
    deadlineAt: z.string().datetime().optional().nullable(),
  })
  .strict();

export const createGroupMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Tin nhắn không được để trống.")
      .max(500, "Tin nhắn tối đa 500 ký tự."),
    roomId: z.string().uuid().optional().nullable(),
  })
  .strict();

export const listGroupMessagesQuerySchema = paginationQuerySchema
  .extend({
    roomId: z.string().uuid().optional(),
  })
  .strict();

export const createGroupRoomSchema = z
  .object({
    gameLevelId: z.string().uuid("Mã màn chơi không hợp lệ."),
  })
  .strict();

export const castGroupRoomVoteSchema = z
  .object({
    selectedOptionId: z.string().uuid("Mã đáp án không hợp lệ."),
  })
  .strict();

export const updateGroupChatLockSchema = z
  .object({
    isChatLocked: z.boolean(),
  })
  .strict();

export const leaderboardSnapshotsQuerySchema = z
  .object({
    scope: z.enum(["GLOBAL", "GROUP", "GRADE"]).default("GLOBAL"),
    scopeRefId: z.string().uuid().optional(),
    periodKey: z.string().trim().min(4).max(32).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

// Socket.IO event payload schemas (client -> server)
export const socketGroupJoinPayloadSchema = z
  .object({ groupId: z.string().uuid() })
  .strict();

export const socketChatSendPayloadSchema = z
  .object({
    groupId: z.string().uuid(),
    roomId: z.string().uuid().optional().nullable(),
    content: z.string().trim().min(1).max(500),
  })
  .strict();

export const socketRoomJoinPayloadSchema = z
  .object({ roomId: z.string().uuid() })
  .strict();

export const socketRoomVotePayloadSchema = z
  .object({
    roomId: z.string().uuid(),
    selectedOptionId: z.string().uuid(),
  })
  .strict();

/**
 * Danh sách từ ngữ không phù hợp cơ bản cho chat nhóm học sinh (chặn ở server trước khi lưu & phát).
 */
const BLOCKED_CHAT_PATTERNS: readonly RegExp[] = [
  /\b(địt|đụ|lồn|cặc|buồi|chó chết|óc chó|ngu vãi|đéo|vcl|đkm|dm|đm|vl)\b/iu,
  /\b(fuck|shit|bitch|asshole|cunt|kill yourself|kys)\b/iu,
  /(chế tạo bom|thuốc nổ tại nhà|khí độc tại nhà|tự tử|cắt tay)/iu,
];

export function containsBlockedChatContent(text: string): boolean {
  const normalized = text.normalize("NFC");
  return BLOCKED_CHAT_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function getGroupLeaderboardKey(groupId: string): string {
  return `lb:group:${groupId}`;
}

/**
 * Luật chốt phiếu phòng chơi nhóm theo QD-17:
 * - Đa số phiếu của thành viên tham gia.
 * - Hòa phiếu -> ưu tiên lựa chọn của chủ phòng (`hostUserId`).
 * - Nếu chủ phòng chưa chọn (hoặc không nằm trong nhóm hòa) -> chọn phương án đạt mốc sớm hơn.
 */
export function decideGroupRoomStepOption(params: {
  votes: ReadonlyArray<{
    userId: string;
    selectedOptionId: string;
    votedAt: Date;
  }>;
  hostUserId: string;
}): {
  chosenOptionId: string | null;
  decidedBy: "MAJORITY" | "HOST_TIEBREAK" | "EARLIEST_TIEBREAK" | "NO_VOTES";
} {
  if (params.votes.length === 0) {
    return { chosenOptionId: null, decidedBy: "NO_VOTES" };
  }

  const stats = new Map<
    string,
    { count: number; reachedAtMs: number }
  >();
  const sortedVotes = [...params.votes].sort(
    (a, b) => a.votedAt.getTime() - b.votedAt.getTime(),
  );

  for (const v of sortedVotes) {
    const prev = stats.get(v.selectedOptionId);
    stats.set(v.selectedOptionId, {
      count: (prev?.count ?? 0) + 1,
      reachedAtMs: v.votedAt.getTime(),
    });
  }

  let maxCount = 0;
  for (const s of stats.values()) {
    if (s.count > maxCount) maxCount = s.count;
  }

  const leaders = [...stats.entries()]
    .filter(([, s]) => s.count === maxCount)
    .map(([optionId, s]) => ({ optionId, reachedAtMs: s.reachedAtMs }));

  if (leaders.length === 1) {
    return { chosenOptionId: leaders[0]!.optionId, decidedBy: "MAJORITY" };
  }

  const hostVote = params.votes.find((v) => v.userId === params.hostUserId);
  if (hostVote && leaders.some((l) => l.optionId === hostVote.selectedOptionId)) {
    return {
      chosenOptionId: hostVote.selectedOptionId,
      decidedBy: "HOST_TIEBREAK",
    };
  }

  leaders.sort((a, b) => a.reachedAtMs - b.reachedAtMs);
  return {
    chosenOptionId: leaders[0]!.optionId,
    decidedBy: "EARLIEST_TIEBREAK",
  };
}

export type CreateGroupSharedItemRequest = z.infer<
  typeof createGroupSharedItemSchema
>;
export type CreateGroupMessageRequest = z.infer<typeof createGroupMessageSchema>;
export type ListGroupMessagesQuery = z.infer<typeof listGroupMessagesQuerySchema>;
export type CreateGroupRoomRequest = z.infer<typeof createGroupRoomSchema>;
export type CastGroupRoomVoteRequest = z.infer<typeof castGroupRoomVoteSchema>;
export type UpdateGroupChatLockRequest = z.infer<
  typeof updateGroupChatLockSchema
>;
export type LeaderboardSnapshotsQuery = z.infer<
  typeof leaderboardSnapshotsQuerySchema
>;
