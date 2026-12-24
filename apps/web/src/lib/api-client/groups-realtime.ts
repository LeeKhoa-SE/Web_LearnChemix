import type {
  GroupGameRoomStateDto,
  GroupGameRoomSummaryDto,
  GroupLeaderboardResponseDto,
  GroupMessageDto,
  GroupRoomStepResolutionDto,
  GroupRoomVoteTallyDto,
  GroupSharedItemDto,
  LeaderboardSnapshotItemDto,
} from "@learnchemix/api-contracts";
import type {
  CastGroupRoomVoteRequest,
  CreateGroupMessageRequest,
  CreateGroupRoomRequest,
  CreateGroupSharedItemRequest,
  LeaderboardSnapshotsQuery,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchGroupSharedItems(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<GroupSharedItemDto[]>> {
  return apiRequest<GroupSharedItemDto[]>(`/groups/${groupId}/shared-items`, {
    accessToken,
  });
}

export function createGroupSharedItem(
  accessToken: string,
  groupId: string,
  body: CreateGroupSharedItemRequest,
): Promise<ApiResult<GroupSharedItemDto>> {
  return apiRequest<GroupSharedItemDto>(`/groups/${groupId}/shared-items`, {
    method: "POST",
    accessToken,
    body,
  });
}

export function deleteGroupSharedItem(
  accessToken: string,
  groupId: string,
  itemId: string,
): Promise<ApiResult<{ deleted: true; id: string }>> {
  return apiRequest<{ deleted: true; id: string }>(
    `/groups/${groupId}/shared-items/${itemId}`,
    {
      method: "DELETE",
      accessToken,
    },
  );
}

export function updateGroupChatLock(
  accessToken: string,
  groupId: string,
  isChatLocked: boolean,
): Promise<ApiResult<{ groupId: string; isChatLocked: boolean }>> {
  return apiRequest<{ groupId: string; isChatLocked: boolean }>(
    `/groups/${groupId}/chat-lock`,
    {
      method: "PATCH",
      accessToken,
      body: { isChatLocked },
    },
  );
}

export function fetchGroupMessages(
  accessToken: string,
  groupId: string,
  roomId?: string,
): Promise<ApiResult<GroupMessageDto[]>> {
  return apiRequest<GroupMessageDto[]>(`/groups/${groupId}/messages`, {
    accessToken,
    query: { page: 1, limit: 50, roomId },
  });
}

export function sendGroupMessageHttp(
  accessToken: string,
  groupId: string,
  body: CreateGroupMessageRequest,
): Promise<ApiResult<GroupMessageDto>> {
  return apiRequest<GroupMessageDto>(`/groups/${groupId}/messages`, {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchGroupRooms(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<GroupGameRoomSummaryDto[]>> {
  return apiRequest<GroupGameRoomSummaryDto[]>(`/groups/${groupId}/rooms`, {
    accessToken,
  });
}

export function createGroupRoom(
  accessToken: string,
  groupId: string,
  body: CreateGroupRoomRequest,
): Promise<ApiResult<GroupGameRoomStateDto>> {
  return apiRequest<GroupGameRoomStateDto>(`/groups/${groupId}/rooms`, {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchGroupRoomState(
  accessToken: string,
  roomId: string,
): Promise<ApiResult<GroupGameRoomStateDto>> {
  return apiRequest<GroupGameRoomStateDto>(`/group-rooms/${roomId}`, {
    accessToken,
  });
}

export function joinGroupRoom(
  accessToken: string,
  roomId: string,
): Promise<ApiResult<GroupGameRoomStateDto>> {
  return apiRequest<GroupGameRoomStateDto>(`/group-rooms/${roomId}/join`, {
    method: "POST",
    accessToken,
  });
}

export function startGroupRoom(
  accessToken: string,
  roomId: string,
): Promise<ApiResult<GroupGameRoomStateDto>> {
  return apiRequest<GroupGameRoomStateDto>(`/group-rooms/${roomId}/start`, {
    method: "POST",
    accessToken,
  });
}

export function castGroupRoomVote(
  accessToken: string,
  roomId: string,
  body: CastGroupRoomVoteRequest,
): Promise<
  ApiResult<{
    roomId: string;
    gameStepId: string;
    stateVersion: number;
    voteTally: GroupRoomVoteTallyDto[];
    mySelectedOptionId: string;
  }>
> {
  return apiRequest(`/group-rooms/${roomId}/vote`, {
    method: "POST",
    accessToken,
    body,
  });
}

export function resolveGroupRoomStep(
  accessToken: string,
  roomId: string,
  expectedStepOrder?: number,
): Promise<
  ApiResult<{
    resolution: GroupRoomStepResolutionDto;
    roomState: GroupGameRoomStateDto;
    finished: boolean;
  }>
> {
  return apiRequest(`/group-rooms/${roomId}/resolve-step`, {
    method: "POST",
    accessToken,
    ...(expectedStepOrder !== undefined ? { body: { expectedStepOrder } } : {}),
  });
}

export function leaveGroupRoom(
  accessToken: string,
  roomId: string,
): Promise<ApiResult<{ roomId: string; newHostUserId: string | null; status: string }>> {
  return apiRequest(`/group-rooms/${roomId}/leave`, {
    method: "POST",
    accessToken,
  });
}

export function fetchGroupLeaderboard(
  accessToken: string,
  groupId: string,
): Promise<ApiResult<GroupLeaderboardResponseDto>> {
  return apiRequest<GroupLeaderboardResponseDto>(
    `/leaderboard/groups/${groupId}`,
    { accessToken },
  );
}

export function fetchLeaderboardSnapshots(
  accessToken: string,
  query: Partial<LeaderboardSnapshotsQuery> = {},
): Promise<ApiResult<LeaderboardSnapshotItemDto[]>> {
  return apiRequest<LeaderboardSnapshotItemDto[]>("/leaderboard/snapshots", {
    accessToken,
    query: {
      scope: query.scope,
      scopeRefId: query.scopeRefId,
      periodKey: query.periodKey,
      limit: query.limit,
    },
  });
}
