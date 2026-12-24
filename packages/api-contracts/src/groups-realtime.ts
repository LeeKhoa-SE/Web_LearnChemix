import type { GameStepPublicDto } from "./games";
import type { LeaderboardEntryDto, LeaderboardSelfRankDto } from "./leaderboard";

export type GroupSharedItemType = "LESSON" | "GAME_LEVEL" | "WEEKLY_CHALLENGE";
export type GroupGameRoomStatus =
  | "WAITING"
  | "PLAYING"
  | "FINISHED"
  | "CANCELLED";
export type LeaderboardScope = "GLOBAL" | "GROUP" | "GRADE";

export interface GroupSharedItemDto {
  id: string;
  groupId: string;
  itemType: GroupSharedItemType;
  targetId: string;
  title: string;
  goalTargetCount: number | null;
  deadlineAt: string | null;
  createdBy: string;
  creatorDisplayName: string;
  createdAt: string;
}

export interface GroupMessageDto {
  id: string;
  groupId: string;
  roomId: string | null;
  senderId: string;
  senderDisplayName: string;
  senderAvatarUrl: string | null;
  content: string;
  createdAt: string;
}

export interface GroupRoomParticipantDto {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  isHost: boolean;
  isOnline: boolean;
  hasVotedCurrentStep: boolean;
}

export interface GroupRoomVoteTallyDto {
  optionId: string;
  voteCount: number;
}

export interface GroupRoomStepResolutionDto {
  stepOrder: number;
  gameStepId: string;
  chosenOptionId: string | null;
  isCorrect: boolean;
  decidedBy: "MAJORITY" | "HOST_TIEBREAK" | "EARLIEST_TIEBREAK" | "NO_VOTES";
  stepXpEarned: number;
  explanationAfterAnswer: string;
  visualStateAfter: string | null;
  teamXpTotal: number;
}

export interface GroupGameRoomSummaryDto {
  id: string;
  groupId: string;
  gameLevelId: string;
  gameLevelTitle: string;
  roomCode: string;
  hostUserId: string;
  hostDisplayName: string;
  status: GroupGameRoomStatus;
  currentStepOrder: number;
  totalSteps: number;
  stateVersion: number;
  teamXp: number;
  participantCount: number;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

export interface GroupGameRoomStateDto extends GroupGameRoomSummaryDto {
  stepStartedAt: string | null;
  stepDeadlineAt: string | null;
  participants: GroupRoomParticipantDto[];
  currentStep: GameStepPublicDto | null;
  mySelectedOptionId: string | null;
  voteTally: GroupRoomVoteTallyDto[];
  lastResolution: GroupRoomStepResolutionDto | null;
  mySessionId: string | null;
}

export interface GroupLeaderboardResponseDto {
  groupId: string;
  groupName: string;
  entries: LeaderboardEntryDto[];
  self: LeaderboardSelfRankDto | null;
}

export interface LeaderboardSnapshotItemDto {
  id: string;
  scope: LeaderboardScope;
  scopeRefId: string | null;
  periodKey: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  rankPosition: number;
  xpScore: number;
  capturedAt: string;
}

/**
 * Tên sự kiện Socket.IO chuẩn cho Nhóm & Phòng chơi nhóm (lc-groups-realtime).
 */
export const SOCKET_EVENTS = {
  // Client -> Server
  GROUP_JOIN: "group:join",
  GROUP_LEAVE: "group:leave",
  CHAT_SEND: "chat:send",
  ROOM_JOIN: "room:join",
  ROOM_LEAVE: "room:leave",
  ROOM_START: "room:start",
  ROOM_VOTE: "room:vote",
  ROOM_RESOLVE_STEP: "room:resolve-step",
  ROOM_SNAPSHOT: "room:snapshot",
  // Server -> Client
  CHAT_MESSAGE: "chat:message",
  CHAT_MESSAGE_HIDDEN: "chat:message-hidden",
  ROOM_STATE: "room:state",
  ROOM_VOTE_TALLY: "room:vote-tally",
  ROOM_STEP_RESOLVED: "room:step-resolved",
  ROOM_FINISHED: "room:finished",
  ERROR_EVENT: "error:event",
} as const;
