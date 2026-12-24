import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  GroupGameRoomStateDto,
  GroupGameRoomSummaryDto,
  GroupMessageDto,
  GroupRoomStepResolutionDto,
  GroupRoomVoteTallyDto,
  GroupSharedItemDto,
} from "@learnchemix/api-contracts";
import {
  castGroupRoomVoteSchema,
  createGroupMessageSchema,
  createGroupRoomSchema,
  createGroupSharedItemSchema,
  listGroupMessagesQuerySchema,
  updateGroupChatLockSchema,
  uuidParamSchema,
  z,
  type CastGroupRoomVoteRequest,
  type CreateGroupMessageRequest,
  type CreateGroupRoomRequest,
  type CreateGroupSharedItemRequest,
  type ListGroupMessagesQuery,
  type UpdateGroupChatLockRequest,
} from "@learnchemix/shared-validation";

const resolveStepBodySchema = z
  .object({
    expectedStepOrder: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict()
  .optional();
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { GroupsRealtimeGateway } from "./groups-realtime.gateway";
import { GroupsRealtimeService } from "./groups-realtime.service";

@ApiTags("groups-realtime")
@ApiBearerAuth()
@Controller()
export class GroupsRealtimeController {
  constructor(
    private readonly realtimeService: GroupsRealtimeService,
    private readonly gateway: GroupsRealtimeGateway,
  ) {}

  @Patch("groups/:groupId/chat-lock")
  @ApiOperation({
    summary: "Chủ nhóm / Giáo viên bật hoặc tắt khóa chat nhóm (QD-22)",
  })
  async updateChatLock(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
    @Body(new ZodValidationPipe(updateGroupChatLockSchema))
    body: UpdateGroupChatLockRequest,
  ): Promise<{ groupId: string; isChatLocked: boolean }> {
    return this.realtimeService.updateGroupChatLock(
      user,
      groupId,
      body.isChatLocked,
    );
  }

  @Get("groups/:groupId/shared-items")
  @ApiOperation({ summary: "Danh sách bài học / thử thách ghim trong nhóm (W29)" })
  async listSharedItems(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
  ): Promise<GroupSharedItemDto[]> {
    return this.realtimeService.listSharedItems(user, groupId);
  }

  @Post("groups/:groupId/shared-items")
  @ApiOperation({ summary: "Ghim bài học / màn game / thử thách tuần trong nhóm" })
  async createSharedItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
    @Body(new ZodValidationPipe(createGroupSharedItemSchema))
    body: CreateGroupSharedItemRequest,
  ): Promise<GroupSharedItemDto> {
    return this.realtimeService.createSharedItem(user, groupId, body);
  }

  @Delete("groups/:groupId/shared-items/:itemId")
  @ApiOperation({ summary: "Gỡ học liệu ghim trong nhóm" })
  async deleteSharedItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
    @Param("itemId", new ZodValidationPipe(uuidParamSchema)) itemId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.realtimeService.deleteSharedItem(user, groupId, itemId);
  }

  @Get("groups/:groupId/messages")
  @ApiOperation({
    summary:
      "Lịch sử chat nhóm / phòng chơi (tự ẩn tin bị kiểm duyệt is_hidden_by_mod = true)",
  })
  async listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
    @Query(new ZodValidationPipe(listGroupMessagesQuerySchema))
    query: ListGroupMessagesQuery,
  ): Promise<ApiSuccessResponse<GroupMessageDto[]>> {
    return this.realtimeService.listGroupMessages(user, groupId, query);
  }

  @Post("groups/:groupId/messages")
  @RateLimit({
    keyPrefix: "groups:chat-http",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Gửi tin nhắn chat nhóm qua REST (lọc từ ngữ, kiểm khóa chat, lưu DB rồi phát Socket.IO)",
  })
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
    @Body(new ZodValidationPipe(createGroupMessageSchema))
    body: CreateGroupMessageRequest,
  ): Promise<GroupMessageDto> {
    const saved = await this.realtimeService.sendGroupMessage(
      user,
      groupId,
      body,
    );
    if (this.gateway.server) {
      const ch = saved.roomId ? `room:${saved.roomId}` : `group:${saved.groupId}`;
      this.gateway.server.to(ch).emit("chat:message", saved);
    }
    return saved;
  }

  @Get("groups/:groupId/rooms")
  @ApiOperation({ summary: "Danh sách phòng chơi nhóm của nhóm học (W29)" })
  async listRooms(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
  ): Promise<GroupGameRoomSummaryDto[]> {
    return this.realtimeService.listGroupRooms(user, groupId);
  }

  @Post("groups/:groupId/rooms")
  @RateLimit({
    keyPrefix: "groups:create-room",
    limit: 10,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Tạo phòng chơi nhóm mới (W13)" })
  async createRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
    @Body(new ZodValidationPipe(createGroupRoomSchema))
    body: CreateGroupRoomRequest,
  ): Promise<GroupGameRoomStateDto> {
    return this.realtimeService.createRoom(user, groupId, body);
  }

  @Get("group-rooms/:roomId")
  @ApiOperation({
    summary:
      "Snapshot trạng thái phòng chơi nhóm (có stateVersion, không lộ đáp án bước hiện tại)",
  })
  async getRoomState(
    @CurrentUser() user: AuthenticatedUser,
    @Param("roomId", new ZodValidationPipe(uuidParamSchema)) roomId: string,
  ): Promise<GroupGameRoomStateDto> {
    return this.realtimeService.getRoomState(user, roomId);
  }

  @Post("group-rooms/:roomId/join")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Tham gia phòng chơi nhóm" })
  async joinRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param("roomId", new ZodValidationPipe(uuidParamSchema)) roomId: string,
  ): Promise<GroupGameRoomStateDto> {
    const state = await this.realtimeService.joinRoom(user, roomId);
    this.gateway.emitRoomState(roomId, state);
    return state;
  }

  @Post("group-rooms/:roomId/start")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Chủ phòng bắt đầu ván chơi nhóm (tạo game_sessions mode GROUP cho mọi thành viên -> khóa AI Tutor)",
  })
  async startRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param("roomId", new ZodValidationPipe(uuidParamSchema)) roomId: string,
  ): Promise<GroupGameRoomStateDto> {
    const state = await this.realtimeService.startRoom(user, roomId);
    this.gateway.emitRoomState(roomId, state);
    return state;
  }

  @Post("group-rooms/:roomId/vote")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "group-rooms:vote",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Bình chọn đáp án bước hiện tại trong phòng chơi nhóm (UNIQUE mỗi người/bước)",
  })
  async castVote(
    @CurrentUser() user: AuthenticatedUser,
    @Param("roomId", new ZodValidationPipe(uuidParamSchema)) roomId: string,
    @Body(new ZodValidationPipe(castGroupRoomVoteSchema))
    body: CastGroupRoomVoteRequest,
  ): Promise<{
    roomId: string;
    gameStepId: string;
    stateVersion: number;
    voteTally: GroupRoomVoteTallyDto[];
    mySelectedOptionId: string;
  }> {
    const tally = await this.realtimeService.castVote(user, roomId, body);
    this.gateway.emitVoteTally(roomId, {
      roomId: tally.roomId,
      gameStepId: tally.gameStepId,
      stateVersion: tally.stateVersion,
      voteTally: tally.voteTally,
    });
    return tally;
  }

  @Post("group-rooms/:roomId/resolve-step")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Chốt bước hiện tại đúng 1 lần theo luật QD-17 (đa số phiếu / hòa ưu tiên chủ phòng, server chấm điểm & chốt XP GROUP_ROOM)",
  })
  async resolveStep(
    @CurrentUser() user: AuthenticatedUser,
    @Param("roomId", new ZodValidationPipe(uuidParamSchema)) roomId: string,
    @Body(new ZodValidationPipe(resolveStepBodySchema))
    body?: { expectedStepOrder?: number },
  ): Promise<{
    resolution: GroupRoomStepResolutionDto;
    roomState: GroupGameRoomStateDto;
    finished: boolean;
  }> {
    const res = await this.realtimeService.resolveCurrentStep(
      user,
      roomId,
      body?.expectedStepOrder,
    );
    this.gateway.emitStepResolved({
      roomId,
      resolution: res.resolution,
      roomState: res.roomState,
      finished: res.finished,
    });
    return res;
  }

  @Post("group-rooms/:roomId/leave")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Rời phòng chơi nhóm (tự chuyển chủ phòng nếu host rời, giải phóng khóa AI)",
  })
  async leaveRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param("roomId", new ZodValidationPipe(uuidParamSchema)) roomId: string,
  ): Promise<{ roomId: string; newHostUserId: string | null; status: string }> {
    const result = await this.realtimeService.leaveRoom(user, roomId);
    const state = await this.realtimeService
      .getBroadcastRoomState(roomId)
      .catch(() => null);
    if (state) {
      this.gateway.emitRoomState(roomId, state);
    }
    return result;
  }
}
