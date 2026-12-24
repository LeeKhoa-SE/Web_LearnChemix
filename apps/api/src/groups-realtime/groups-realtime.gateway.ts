import { Logger } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import {
  SOCKET_EVENTS,
  type GroupGameRoomStateDto,
  type GroupRoomVoteTallyDto,
} from "@learnchemix/api-contracts";
import {
  socketChatSendPayloadSchema,
  socketGroupJoinPayloadSchema,
  socketRoomJoinPayloadSchema,
  socketRoomVotePayloadSchema,
  z,
} from "@learnchemix/shared-validation";
import type { Server, Socket } from "socket.io";
import { AuthIdentityService } from "../auth/auth-identity.service";
import { JwtVerifierService } from "../auth/jwt-verifier.service";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import {
  GroupsRealtimeService,
  type GroupRoomResolvedBroadcastPayload,
} from "./groups-realtime.service";

const socketRoomResolveStepPayloadSchema = socketRoomJoinPayloadSchema
  .extend({
    expectedStepOrder: z.number().int().min(1).max(100).optional(),
  })
  .strict();

interface AuthenticatedSocketData {
  user?: AuthenticatedUser;
  tokenExpMs?: number;
}

type AuthedSocket = Socket<
  Record<string, (...args: unknown[]) => void>,
  Record<string, (...args: unknown[]) => void>,
  Record<string, never>,
  AuthenticatedSocketData
>;

function groupChannel(groupId: string): string {
  return `group:${groupId}`;
}

function roomChannel(roomId: string): string {
  return `room:${roomId}`;
}

/**
 * Socket.IO Gateway cho Chat nhóm & Phòng chơi nhóm đồng bộ (lc-groups-realtime):
 * - Handshake bắt buộc xác thực JWT; hết hạn sẽ tự ngắt kết nối.
 * - Mọi sự kiện đều validate Zod và kiểm tra quyền thành viên nhóm trên server.
 * - Dùng Redis Adapter (`RedisIoAdapter`) để đồng bộ đa instance.
 */
@WebSocketGateway({
  namespace: "/realtime",
})
export class GroupsRealtimeGateway
  implements OnGatewayInit, OnGatewayDisconnect
{
  private readonly logger = new Logger(GroupsRealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtVerifier: JwtVerifierService,
    private readonly authIdentity: AuthIdentityService,
    private readonly realtimeService: GroupsRealtimeService,
  ) {
    this.realtimeService.registerStepResolvedListener((payload) => {
      this.emitStepResolved(payload);
    });
  }

  private toBroadcastRoomState(
    state: GroupGameRoomStateDto,
  ): GroupGameRoomStateDto {
    return {
      ...state,
      mySelectedOptionId: null,
      mySessionId: null,
    };
  }

  emitRoomState(roomId: string, state: GroupGameRoomStateDto): void {
    if (!this.server) return;
    this.server
      .to(roomChannel(roomId))
      .emit(SOCKET_EVENTS.ROOM_STATE, this.toBroadcastRoomState(state));
  }

  emitVoteTally(
    roomId: string,
    payload: {
      roomId: string;
      gameStepId: string;
      stateVersion: number;
      voteTally: GroupRoomVoteTallyDto[];
    },
  ): void {
    if (!this.server) return;
    this.server
      .to(roomChannel(roomId))
      .emit(SOCKET_EVENTS.ROOM_VOTE_TALLY, payload);
  }

  emitStepResolved(payload: GroupRoomResolvedBroadcastPayload): void {
    if (!this.server) return;
    const ch = roomChannel(payload.roomId);
    this.server.to(ch).emit(SOCKET_EVENTS.ROOM_STEP_RESOLVED, payload.resolution);
    this.server
      .to(ch)
      .emit(
        SOCKET_EVENTS.ROOM_STATE,
        this.toBroadcastRoomState(payload.roomState),
      );
    if (payload.finished) {
      this.server.to(ch).emit(SOCKET_EVENTS.ROOM_FINISHED, {
        roomId: payload.roomId,
        teamXp: payload.roomState.teamXp,
      });
    }
  }

  afterInit(server: Server): void {
    server.use((rawSocket, next) => {
      const client = rawSocket as unknown as AuthedSocket;
      const token = this.extractBearerToken(client);
      if (!token) {
        next(new Error("UNAUTHENTICATED: Thiếu JWT xác thực kết nối realtime."));
        return;
      }

      void this.jwtVerifier
        .verifyAccessToken(token)
        .then((claims) =>
          this.authIdentity.resolveOrProvisionUser(claims).then((user) => {
            client.data.user = user;
            client.data.tokenExpMs =
              typeof claims.exp === "number" ? claims.exp * 1000 : undefined;
            next();
          }),
        )
        .catch((error: unknown) => {
          this.logger.warn(
            `Từ chối handshake Socket.IO: ${error instanceof Error ? error.message : String(error)}`,
          );
          next(
            new Error(
              "UNAUTHENTICATED: Token xác thực không hợp lệ hoặc đã hết hạn.",
            ),
          );
        });
    });
  }

  handleDisconnect(_client: AuthedSocket): void {
    // Kết nối đóng gọn; phòng chơi vẫn giữ trạng thái trên DB/Redis để hỗ trợ reconnect & snapshot
  }

  private requireValidUser(client: AuthedSocket): AuthenticatedUser | null {
    const user = client.data.user;
    if (!user) {
      client.emit(SOCKET_EVENTS.ERROR_EVENT, {
        code: "UNAUTHENTICATED",
        message: "Phiên kết nối chưa xác thực.",
      });
      client.disconnect(true);
      return null;
    }
    if (client.data.tokenExpMs && Date.now() >= client.data.tokenExpMs) {
      client.emit(SOCKET_EVENTS.ERROR_EVENT, {
        code: "UNAUTHENTICATED",
        message: "Phiên đăng nhập đã hết hạn, vui lòng kết nối lại.",
      });
      client.disconnect(true);
      return null;
    }
    return user;
  }

  private extractBearerToken(client: AuthedSocket): string | null {
    const authToken = client.handshake.auth?.["token"];
    if (typeof authToken === "string" && authToken.trim().length > 0) {
      return authToken.replace(/^Bearer\s+/i, "").trim();
    }
    const header = client.handshake.headers["authorization"];
    if (typeof header === "string" && header.startsWith("Bearer ")) {
      return header.slice("Bearer ".length).trim();
    }
    return null;
  }

  private emitError(client: AuthedSocket, error: unknown): void {
    const message =
      error instanceof Error ? error.message : "Thao tác realtime không hợp lệ.";
    client.emit(SOCKET_EVENTS.ERROR_EVENT, {
      code: "FORBIDDEN",
      message,
    });
  }

  @SubscribeMessage(SOCKET_EVENTS.GROUP_JOIN)
  async handleGroupJoin(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketGroupJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      client.emit(SOCKET_EVENTS.ERROR_EVENT, {
        code: "VALIDATION_FAILED",
        message: "Dữ liệu tham gia kênh nhóm không hợp lệ.",
      });
      return { ok: false };
    }

    try {
      await this.realtimeService.assertActiveGroupMember(
        parsed.data.groupId,
        user.userId,
      );
      await client.join(groupChannel(parsed.data.groupId));
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.GROUP_LEAVE)
  async handleGroupLeave(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const parsed = socketGroupJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false };
    await client.leave(groupChannel(parsed.data.groupId));
    return { ok: true };
  }

  @SubscribeMessage(SOCKET_EVENTS.CHAT_SEND)
  async handleChatSend(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketChatSendPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      client.emit(SOCKET_EVENTS.ERROR_EVENT, {
        code: "VALIDATION_FAILED",
        message: "Nội dung tin nhắn không hợp lệ (1–500 ký tự).",
      });
      return { ok: false };
    }

    try {
      const saved = await this.realtimeService.sendGroupMessage(
        user,
        parsed.data.groupId,
        {
          content: parsed.data.content,
          roomId: parsed.data.roomId ?? null,
        },
      );
      const targetChannel = saved.roomId
        ? roomChannel(saved.roomId)
        : groupChannel(saved.groupId);
      this.server.to(targetChannel).emit(SOCKET_EVENTS.CHAT_MESSAGE, saved);
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_JOIN)
  async handleRoomJoin(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketRoomJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      client.emit(SOCKET_EVENTS.ERROR_EVENT, {
        code: "VALIDATION_FAILED",
        message: "Mã phòng chơi không hợp lệ.",
      });
      return { ok: false };
    }

    try {
      const state = await this.realtimeService.joinRoom(
        user,
        parsed.data.roomId,
      );
      await client.join(roomChannel(parsed.data.roomId));
      this.emitRoomState(parsed.data.roomId, state);
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_SNAPSHOT)
  async handleRoomSnapshot(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketRoomJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false };

    try {
      const state = await this.realtimeService.getRoomState(
        user,
        parsed.data.roomId,
      );
      client.emit(SOCKET_EVENTS.ROOM_STATE, state);
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_START)
  async handleRoomStart(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketRoomJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false };

    try {
      const state = await this.realtimeService.startRoom(
        user,
        parsed.data.roomId,
      );
      this.emitRoomState(parsed.data.roomId, state);
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_VOTE)
  async handleRoomVote(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketRoomVotePayloadSchema.safeParse(raw);
    if (!parsed.success) {
      client.emit(SOCKET_EVENTS.ERROR_EVENT, {
        code: "VALIDATION_FAILED",
        message: "Dữ liệu bình chọn không hợp lệ.",
      });
      return { ok: false };
    }

    try {
      const tally = await this.realtimeService.castVote(
        user,
        parsed.data.roomId,
        { selectedOptionId: parsed.data.selectedOptionId },
      );
      this.server.to(roomChannel(parsed.data.roomId)).emit(
        SOCKET_EVENTS.ROOM_VOTE_TALLY,
        {
          roomId: tally.roomId,
          gameStepId: tally.gameStepId,
          stateVersion: tally.stateVersion,
          voteTally: tally.voteTally,
        },
      );
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_RESOLVE_STEP)
  async handleRoomResolveStep(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketRoomResolveStepPayloadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false };

    try {
      const res = await this.realtimeService.resolveCurrentStep(
        user,
        parsed.data.roomId,
        parsed.data.expectedStepOrder,
      );
      this.emitStepResolved({
        roomId: parsed.data.roomId,
        resolution: res.resolution,
        roomState: res.roomState,
        finished: res.finished,
      });
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.ROOM_LEAVE)
  async handleRoomLeave(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() raw: unknown,
  ): Promise<{ ok: boolean }> {
    const user = this.requireValidUser(client);
    if (!user) return { ok: false };

    const parsed = socketRoomJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false };

    try {
      await this.realtimeService.leaveRoom(user, parsed.data.roomId);
      await client.leave(roomChannel(parsed.data.roomId));
      const state = await this.realtimeService
        .getBroadcastRoomState(parsed.data.roomId)
        .catch(() => null);
      if (state) {
        this.emitRoomState(parsed.data.roomId, state);
      }
      return { ok: true };
    } catch (error) {
      this.emitError(client, error);
      return { ok: false };
    }
  }

  /**
   * Phát sự kiện ẩn tin nhắn ngay lập tức khi Moderation ẩn tin (Lát 3.2).
   */
  emitMessageHidden(
    groupId: string,
    roomId: string | null,
    messageId: string,
  ): void {
    if (!this.server) return;
    const ch = roomId ? roomChannel(roomId) : groupChannel(groupId);
    this.server.to(ch).emit(SOCKET_EVENTS.CHAT_MESSAGE_HIDDEN, {
      groupId,
      roomId,
      messageId,
    });
  }
}
