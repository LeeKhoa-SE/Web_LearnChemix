import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
} from "@nestjs/common";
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
  API_ERROR_CODES,
  containsBlockedChatContent,
  decideGroupRoomStepOption,
  type CastGroupRoomVoteRequest,
  type CreateGroupMessageRequest,
  type CreateGroupRoomRequest,
  type CreateGroupSharedItemRequest,
  type ListGroupMessagesQuery,
} from "@learnchemix/shared-validation";
import {
  GameLevelStatus,
  GameSessionMode,
  GameSessionStatus,
  GroupGameRoomStatus,
  GroupMemberRole,
  GroupMembershipStatus,
  GroupSharedItemType,
  LessonStatus,
  StudyGroupStatus,
  XpSourceType,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { parseGameSceneConfig, toPublicGameStep } from "../games/games.mapper";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import { RedisService } from "../redis/redis.module";
import { XpService } from "../xp/xp.service";

const STEP_VOTE_SECONDS = 60;
const GROUP_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 giờ theo QD-06
const ROOM_ONLINE_TTL_SECONDS = 3600;
const CHAT_RATE_LIMIT_MAX = 10;
const CHAT_RATE_LIMIT_WINDOW_SECONDS = 30;

interface LockedRoomRow {
  id: string;
  group_id: string;
  game_level_id: string;
  host_user_id: string;
  status: GroupGameRoomStatus;
  current_step_order: number;
  step_started_at: Date | null;
  state_version: number;
  team_xp: number;
}

export interface GroupRoomResolvedBroadcastPayload {
  roomId: string;
  resolution: GroupRoomStepResolutionDto;
  roomState: GroupGameRoomStateDto;
  finished: boolean;
}

@Injectable()
export class GroupsRealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger(GroupsRealtimeService.name);
  private stepVoteTimeoutMs = STEP_VOTE_SECONDS * 1000;
  private stepResolvedListener:
    | ((payload: GroupRoomResolvedBroadcastPayload) => void)
    | null = null;
  private readonly stepTimers = new Map<
    string,
    { stepOrder: number; timer: NodeJS.Timeout }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly xpService: XpService,
    private readonly leaderboardService: LeaderboardService,
  ) {}

  onModuleDestroy(): void {
    for (const entry of this.stepTimers.values()) {
      clearTimeout(entry.timer);
    }
    this.stepTimers.clear();
  }

  getStepVoteTimeoutMs(): number {
    return this.stepVoteTimeoutMs;
  }

  setStepVoteTimeoutMs(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Thời gian đếm ngược bước phải lớn hơn 0ms.",
      });
    }
    this.stepVoteTimeoutMs = Math.floor(ms);
  }

  registerStepResolvedListener(
    listener: (payload: GroupRoomResolvedBroadcastPayload) => void,
  ): void {
    this.stepResolvedListener = listener;
  }

  private clearStepTimer(roomId: string): void {
    const existing = this.stepTimers.get(roomId);
    if (existing) {
      clearTimeout(existing.timer);
      this.stepTimers.delete(roomId);
    }
  }

  private scheduleStepAutoResolve(
    roomId: string,
    stepOrder: number,
    stepStartedAt: Date,
  ): void {
    this.clearStepTimer(roomId);
    const delayMs = Math.max(
      10,
      stepStartedAt.getTime() + this.stepVoteTimeoutMs - Date.now(),
    );
    const timer = setTimeout(() => {
      const current = this.stepTimers.get(roomId);
      if (!current || current.timer !== timer || current.stepOrder !== stepOrder) {
        return;
      }
      this.stepTimers.delete(roomId);
      void this.resolveExpiredStepIfReady(roomId, stepOrder).catch(
        (error: unknown) => {
          this.logger.warn(
            `Không thể tự chốt bước ${stepOrder} cho phòng ${roomId}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        },
      );
    }, delayMs);
    timer.unref?.();
    this.stepTimers.set(roomId, { stepOrder, timer });
  }

  private ensureStepTimerScheduled(
    roomId: string,
    stepOrder: number,
    stepStartedAt: Date,
  ): void {
    const existing = this.stepTimers.get(roomId);
    if (existing && existing.stepOrder === stepOrder) {
      return;
    }
    this.scheduleStepAutoResolve(roomId, stepOrder, stepStartedAt);
  }

  private roomOnlineKey(roomId: string): string {
    return `room:online:${roomId}`;
  }

  async assertActiveGroupMember(
    groupId: string,
    userId: string,
  ): Promise<{
    groupStatus: StudyGroupStatus;
    isChatLocked: boolean;
    memberRole: GroupMemberRole;
  }> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      select: { id: true, status: true, isChatLocked: true },
    });
    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy nhóm học tập.",
      });
    }
    if (group.status !== StudyGroupStatus.ACTIVE) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Nhóm học tập hiện đã bị khóa hoặc lưu trữ.",
      });
    }

    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { memberRole: true, membershipStatus: true, leftAt: true },
    });
    if (
      !member ||
      member.membershipStatus !== GroupMembershipStatus.ACTIVE ||
      member.leftAt !== null
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không phải là thành viên đang hoạt động của nhóm này.",
      });
    }

    return {
      groupStatus: group.status,
      isChatLocked: group.isChatLocked,
      memberRole: member.memberRole,
    };
  }

  async updateGroupChatLock(
    user: AuthenticatedUser,
    groupId: string,
    isChatLocked: boolean,
  ): Promise<{ groupId: string; isChatLocked: boolean }> {
    const membership = await this.assertActiveGroupMember(groupId, user.userId);
    if (
      membership.memberRole !== GroupMemberRole.OWNER &&
      membership.memberRole !== GroupMemberRole.MODERATOR
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chỉ chủ nhóm hoặc quản trị viên nhóm mới được bật/tắt khóa chat.",
      });
    }

    await this.prisma.studyGroup.update({
      where: { id: groupId },
      data: { isChatLocked },
    });

    return { groupId, isChatLocked };
  }

  async listSharedItems(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<GroupSharedItemDto[]> {
    await this.assertActiveGroupMember(groupId, user.userId);

    const rows = await this.prisma.groupSharedItem.findMany({
      where: { groupId },
      include: { creator: { select: { displayName: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    });

    return rows.map((r) => ({
      id: r.id,
      groupId: r.groupId,
      itemType: r.itemType,
      targetId: r.targetId,
      title: r.title,
      goalTargetCount: r.goalTargetCount,
      deadlineAt: r.deadlineAt ? r.deadlineAt.toISOString() : null,
      createdBy: r.createdBy,
      creatorDisplayName: r.creator.displayName,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createSharedItem(
    user: AuthenticatedUser,
    groupId: string,
    body: CreateGroupSharedItemRequest,
  ): Promise<GroupSharedItemDto> {
    const membership = await this.assertActiveGroupMember(groupId, user.userId);
    if (
      membership.memberRole !== GroupMemberRole.OWNER &&
      membership.memberRole !== GroupMemberRole.MODERATOR
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chỉ chủ nhóm hoặc quản trị viên nhóm mới được ghim học liệu chung.",
      });
    }

    if (body.itemType === "LESSON") {
      const lesson = await this.prisma.lesson.findFirst({
        where: { id: body.targetId, status: LessonStatus.PUBLISHED },
        select: { id: true },
      });
      if (!lesson) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Bài học được ghim không tồn tại hoặc chưa xuất bản.",
        });
      }
    } else if (body.itemType === "GAME_LEVEL") {
      const lvl = await this.prisma.gameLevel.findFirst({
        where: { id: body.targetId, status: GameLevelStatus.PUBLISHED },
        select: { id: true },
      });
      if (!lvl) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Màn chơi được ghim không tồn tại hoặc chưa xuất bản.",
        });
      }
    }

    const created = await this.prisma.groupSharedItem.create({
      data: {
        groupId,
        itemType: body.itemType as GroupSharedItemType,
        targetId: body.targetId,
        title: body.title,
        goalTargetCount: body.goalTargetCount ?? null,
        deadlineAt: body.deadlineAt ? new Date(body.deadlineAt) : null,
        createdBy: user.userId,
      },
      include: { creator: { select: { displayName: true } } },
    });

    return {
      id: created.id,
      groupId: created.groupId,
      itemType: created.itemType,
      targetId: created.targetId,
      title: created.title,
      goalTargetCount: created.goalTargetCount,
      deadlineAt: created.deadlineAt ? created.deadlineAt.toISOString() : null,
      createdBy: created.createdBy,
      creatorDisplayName: created.creator.displayName,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async deleteSharedItem(
    user: AuthenticatedUser,
    groupId: string,
    itemId: string,
  ): Promise<{ deleted: true; id: string }> {
    const membership = await this.assertActiveGroupMember(groupId, user.userId);
    if (
      membership.memberRole !== GroupMemberRole.OWNER &&
      membership.memberRole !== GroupMemberRole.MODERATOR
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền gỡ học liệu ghim của nhóm.",
      });
    }

    const existing = await this.prisma.groupSharedItem.findFirst({
      where: { id: itemId, groupId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy mục học liệu ghim.",
      });
    }

    await this.prisma.groupSharedItem.delete({ where: { id: itemId } });
    return { deleted: true, id: itemId };
  }

  async listGroupMessages(
    user: AuthenticatedUser,
    groupId: string,
    query: ListGroupMessagesQuery,
  ): Promise<ApiSuccessResponse<GroupMessageDto[]>> {
    await this.assertActiveGroupMember(groupId, user.userId);

    const where = {
      groupId,
      roomId: query.roomId ?? null,
      isHiddenByMod: false,
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.groupMessage.count({ where }),
      this.prisma.groupMessage.findMany({
        where,
        include: {
          sender: { select: { displayName: true, avatarUrl: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    const chronological = [...rows].reverse();
    return {
      data: chronological.map((m) => ({
        id: m.id,
        groupId: m.groupId,
        roomId: m.roomId,
        senderId: m.senderId,
        senderDisplayName: m.sender.displayName,
        senderAvatarUrl: m.sender.avatarUrl,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  /**
   * Lưu tin nhắn chat nhóm vào DB TRƯỚC khi phát realtime (`lc-groups-realtime`):
   * - Kiểm thành viên ACTIVE + không bị khóa chat (`isChatLocked`).
   * - Lọc từ ngữ không phù hợp / nguy hiểm.
   * - Giới hạn tốc độ gửi tin qua Redis (`10 tin / 30 giây / user`).
   */
  async sendGroupMessage(
    user: AuthenticatedUser,
    groupId: string,
    body: CreateGroupMessageRequest,
  ): Promise<GroupMessageDto> {
    const membership = await this.assertActiveGroupMember(groupId, user.userId);
    if (
      membership.isChatLocked &&
      membership.memberRole !== GroupMemberRole.OWNER &&
      membership.memberRole !== GroupMemberRole.MODERATOR
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Giáo viên hoặc chủ nhóm đang tạm khóa chat trong nhóm này.",
      });
    }

    if (containsBlockedChatContent(body.content)) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message:
          "Tin nhắn chứa ngôn từ không phù hợp hoặc nội dung bị cấm theo chính sách an toàn học sinh.",
      });
    }

    // Rate limit chat trong Redis
    const rlKey = `rl:chat:${groupId}:${user.userId}`;
    const redisClient = this.redis.getClient();
    const hits = await redisClient.incr(rlKey);
    if (hits === 1) {
      await redisClient.expire(rlKey, CHAT_RATE_LIMIT_WINDOW_SECONDS);
    }
    if (hits > CHAT_RATE_LIMIT_MAX) {
      throw new HttpException(
        {
          code: API_ERROR_CODES.RATE_LIMITED,
          message: "Bạn gửi tin nhắn quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (body.roomId) {
      const room = await this.prisma.groupGameRoom.findFirst({
        where: { id: body.roomId, groupId },
        select: { id: true },
      });
      if (!room) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Phòng chơi không thuộc nhóm học này.",
        });
      }
    }

    const saved = await this.prisma.groupMessage.create({
      data: {
        groupId,
        roomId: body.roomId ?? null,
        senderId: user.userId,
        content: body.content.trim(),
        isHiddenByMod: false,
      },
      include: {
        sender: { select: { displayName: true, avatarUrl: true } },
      },
    });

    return {
      id: saved.id,
      groupId: saved.groupId,
      roomId: saved.roomId,
      senderId: saved.senderId,
      senderDisplayName: saved.sender.displayName,
      senderAvatarUrl: saved.sender.avatarUrl,
      content: saved.content,
      createdAt: saved.createdAt.toISOString(),
    };
  }

  async listGroupRooms(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<GroupGameRoomSummaryDto[]> {
    await this.assertActiveGroupMember(groupId, user.userId);

    const rooms = await this.prisma.groupGameRoom.findMany({
      where: {
        groupId,
        status: { in: [GroupGameRoomStatus.WAITING, GroupGameRoomStatus.PLAYING, GroupGameRoomStatus.FINISHED] },
      },
      include: {
        gameLevel: { select: { title: true, _count: { select: { steps: true } } } },
        host: { select: { displayName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    const redisClient = this.redis.getClient();
    const counts = await Promise.all(
      rooms.map((r) => redisClient.scard(this.roomOnlineKey(r.id))),
    );

    return rooms.map((r, idx) => ({
      id: r.id,
      groupId: r.groupId,
      gameLevelId: r.gameLevelId,
      gameLevelTitle: r.gameLevel.title,
      roomCode: r.roomCode,
      hostUserId: r.hostUserId,
      hostDisplayName: r.host.displayName,
      status: r.status,
      currentStepOrder: r.currentStepOrder,
      totalSteps: r.gameLevel._count.steps,
      stateVersion: r.stateVersion,
      teamXp: r.teamXp,
      participantCount: Math.max(1, counts[idx] ?? 0),
      createdAt: r.createdAt.toISOString(),
      startedAt: r.startedAt ? r.startedAt.toISOString() : null,
      endedAt: r.endedAt ? r.endedAt.toISOString() : null,
    }));
  }

  async createRoom(
    user: AuthenticatedUser,
    groupId: string,
    body: CreateGroupRoomRequest,
  ): Promise<GroupGameRoomStateDto> {
    await this.assertActiveGroupMember(groupId, user.userId);

    const level = await this.prisma.gameLevel.findFirst({
      where: { id: body.gameLevelId, status: GameLevelStatus.PUBLISHED },
      include: { _count: { select: { steps: true } } },
    });
    if (!level || level._count.steps === 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Màn chơi mô phỏng không tồn tại hoặc chưa xuất bản.",
      });
    }

    const roomCode = `RM-${randomBytes(4).toString("hex").toUpperCase()}`;
    const room = await this.prisma.groupGameRoom.create({
      data: {
        groupId,
        gameLevelId: level.id,
        roomCode,
        hostUserId: user.userId,
        status: GroupGameRoomStatus.WAITING,
        currentStepOrder: 0,
        stateVersion: 1,
        teamXp: 0,
      },
      select: { id: true },
    });

    const redisClient = this.redis.getClient();
    await redisClient.sadd(this.roomOnlineKey(room.id), user.userId);
    await redisClient.expire(this.roomOnlineKey(room.id), ROOM_ONLINE_TTL_SECONDS);

    return this.getRoomState(user, room.id);
  }

  async joinRoom(
    user: AuthenticatedUser,
    roomId: string,
  ): Promise<GroupGameRoomStateDto> {
    const room = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      include: {
        gameLevel: { select: { id: true, _count: { select: { steps: true } } } },
      },
    });
    if (!room) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }

    await this.assertActiveGroupMember(room.groupId, user.userId);

    if (
      room.status === GroupGameRoomStatus.FINISHED ||
      room.status === GroupGameRoomStatus.CANCELLED
    ) {
      return this.getRoomState(user, room.id);
    }

    const redisClient = this.redis.getClient();
    await redisClient.sadd(this.roomOnlineKey(room.id), user.userId);
    await redisClient.expire(this.roomOnlineKey(room.id), ROOM_ONLINE_TTL_SECONDS);

    // Nếu phòng đang PLAYING, đảm bảo thành viên tham gia cũng có game_sessions mode GROUP (khóa AI)
    if (room.status === GroupGameRoomStatus.PLAYING) {
      await this.ensureGroupGameSessionForUser(
        user.userId,
        room.id,
        room.gameLevel.id,
        room.gameLevel._count.steps,
        room.currentStepOrder,
      );
    }

    await this.prisma.groupGameRoom.update({
      where: { id: room.id },
      data: {
        stateVersion: { increment: 1 },
        lastActivityAt: new Date(),
      },
    });

    return this.getRoomState(user, room.id);
  }

  /**
   * Chủ phòng bắt đầu màn chơi (`WAITING -> PLAYING`):
   * Tạo `game_sessions` mode `GROUP` cho TỪNG thành viên trong phòng để ActiveGameGuard khóa AI Tutor.
   */
  async startRoom(
    user: AuthenticatedUser,
    roomId: string,
  ): Promise<GroupGameRoomStateDto> {
    const roomMeta = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      include: {
        gameLevel: { select: { id: true, _count: { select: { steps: true } } } },
      },
    });
    if (!roomMeta) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }

    await this.assertActiveGroupMember(roomMeta.groupId, user.userId);

    const redisClient = this.redis.getClient();
    await redisClient.sadd(this.roomOnlineKey(roomId), user.userId);
    const onlineIds = await redisClient.smembers(this.roomOnlineKey(roomId));
    const participantIds = Array.from(new Set([roomMeta.hostUserId, ...onlineIds]));

    let startedAt: Date | null = null;
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedRoomRow[]>`
        SELECT id, group_id, game_level_id, host_user_id, status, current_step_order, step_started_at, state_version, team_xp
        FROM group_game_rooms
        WHERE id = ${roomId}::uuid
        FOR UPDATE
      `;
      const row = locked[0]!;
      if (row.host_user_id !== user.userId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Chỉ chủ phòng mới được phép bắt đầu ván chơi nhóm.",
        });
      }
      if (row.status !== GroupGameRoomStatus.WAITING) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Phòng chơi đã bắt đầu hoặc đã kết thúc.",
        });
      }

      const now = new Date();
      startedAt = now;
      const expiresAt = new Date(now.getTime() + GROUP_SESSION_TTL_MS);

      await tx.groupGameRoom.update({
        where: { id: roomId },
        data: {
          status: GroupGameRoomStatus.PLAYING,
          currentStepOrder: 1,
          startedAt: now,
          stepStartedAt: now,
          lastActivityAt: now,
          stateVersion: { increment: 1 },
        },
      });

      // Đảm bảo từng thành viên trong phòng có game_sessions mode GROUP (khóa AI theo QD-06, QD-07)
      for (const participantId of participantIds) {
        await tx.gameSession.updateMany({
          where: {
            userId: participantId,
            status: GameSessionStatus.IN_PROGRESS,
            expiresAt: { lte: now },
          },
          data: { status: GameSessionStatus.EXPIRED, completedAt: now },
        });

        const activeExisting = await tx.gameSession.findFirst({
          where: {
            userId: participantId,
            status: GameSessionStatus.IN_PROGRESS,
          },
          select: { id: true, groupRoomId: true },
        });

        if (activeExisting && activeExisting.groupRoomId !== roomId) {
          // Chuyển phiên SOLO cũ đang bỏ dở sang ABANDONED để không đụng partial unique index
          await tx.gameSession.update({
            where: { id: activeExisting.id },
            data: { status: GameSessionStatus.ABANDONED, completedAt: now },
          });
        }

        if (!activeExisting || activeExisting.groupRoomId !== roomId) {
          await tx.gameSession.create({
            data: {
              userId: participantId,
              gameLevelId: roomMeta.gameLevel.id,
              groupRoomId: roomId,
              mode: GameSessionMode.GROUP,
              status: GameSessionStatus.IN_PROGRESS,
              currentStepOrder: 1,
              totalSteps: roomMeta.gameLevel._count.steps,
              startedAt: now,
              expiresAt,
            },
          });
        }
      }
    });

    if (startedAt) {
      this.scheduleStepAutoResolve(roomId, 1, startedAt);
    }

    return this.getRoomState(user, roomId);
  }

  async castVote(
    user: AuthenticatedUser,
    roomId: string,
    body: CastGroupRoomVoteRequest,
  ): Promise<{
    roomId: string;
    gameStepId: string;
    stateVersion: number;
    voteTally: GroupRoomVoteTallyDto[];
    mySelectedOptionId: string;
  }> {
    const room = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      include: {
        gameLevel: {
          include: {
            steps: {
              include: {
                question: {
                  include: { options: { select: { id: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!room) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }

    await this.assertActiveGroupMember(room.groupId, user.userId);

    if (room.status !== GroupGameRoomStatus.PLAYING) {
      throw new ConflictException({
        code: API_ERROR_CODES.CONFLICT,
        message: "Phòng chơi hiện không ở trạng thái đang diễn ra để bình chọn.",
      });
    }

    const currentStep = room.gameLevel.steps.find(
      (s) => s.stepOrder === room.currentStepOrder,
    );
    if (!currentStep || !currentStep.question) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Bước hiện tại không có phương án bình chọn.",
      });
    }

    const validOptionIds = new Set(currentStep.question.options.map((o) => o.id));
    if (!validOptionIds.has(body.selectedOptionId)) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Đáp án được chọn không thuộc bước hiện tại.",
      });
    }

    const redisClient = this.redis.getClient();
    await redisClient.sadd(this.roomOnlineKey(roomId), user.userId);
    await this.ensureGroupGameSessionForUser(
      user.userId,
      room.id,
      room.gameLevel.id,
      room.gameLevel.steps.length,
      room.currentStepOrder,
    );

    const now = new Date();
    await this.prisma.groupRoomVote.upsert({
      where: {
        roomId_gameStepId_userId: {
          roomId: room.id,
          gameStepId: currentStep.id,
          userId: user.userId,
        },
      },
      update: {
        selectedOptionId: body.selectedOptionId,
        votedAt: now,
      },
      create: {
        roomId: room.id,
        gameStepId: currentStep.id,
        userId: user.userId,
        selectedOptionId: body.selectedOptionId,
        votedAt: now,
      },
    });

    const updatedRoom = await this.prisma.groupGameRoom.update({
      where: { id: room.id },
      data: { lastActivityAt: now, stateVersion: { increment: 1 } },
      select: { stateVersion: true },
    });

    const tally = await this.computeVoteTally(room.id, currentStep.id);

    if (room.stepStartedAt) {
      const deadlineMs = room.stepStartedAt.getTime() + this.stepVoteTimeoutMs;
      if (Date.now() < deadlineMs) {
        this.ensureStepTimerScheduled(
          room.id,
          room.currentStepOrder,
          room.stepStartedAt,
        );
      } else {
        await this.resolveExpiredStepIfReady(room.id, room.currentStepOrder);
      }
    }

    return {
      roomId: room.id,
      gameStepId: currentStep.id,
      stateVersion: updatedRoom.stateVersion,
      voteTally: tally,
      mySelectedOptionId: body.selectedOptionId,
    };
  }

  /**
   * Tự chốt bước đã quá hạn đếm ngược (QD-17):
   * - Idempotent, khóa dòng `group_game_rooms FOR UPDATE`, chỉ chốt đúng 1 lần theo `expectedStepOrder`.
   * - Chưa có phiếu ở bước có câu hỏi thì trả `null` để giữ trạng thái chờ.
   */
  async resolveExpiredStepIfReady(
    roomId: string,
    expectedStepOrder: number,
  ): Promise<GroupRoomResolvedBroadcastPayload | null> {
    const core = await this.resolveStepCore({
      mode: "AUTO_TIMEOUT",
      roomId,
      expectedStepOrder,
    });
    if (!core) {
      return null;
    }
    if (core.kind === "NOT_DUE") {
      this.scheduleStepAutoResolve(
        roomId,
        expectedStepOrder,
        new Date(Date.now() + core.remainingMs - this.stepVoteTimeoutMs + 5),
      );
      return null;
    }

    const broadcastState = await this.buildRoomState(
      roomId,
      undefined,
      core.resolution,
    );
    const payload: GroupRoomResolvedBroadcastPayload = {
      roomId,
      resolution: core.resolution,
      roomState: broadcastState,
      finished: core.finished,
    };
    this.stepResolvedListener?.(payload);
    return payload;
  }

  /**
   * Chốt bước hiện tại ĐÚNG MỘT LẦN (khóa dòng `group_game_rooms FOR UPDATE`, QD-17):
   * - Đa số phiếu; hòa theo `host_user_id`; chấm điểm ở server; không lộ đáp án trước khi chốt.
   * - Khi hết bước cuối -> hoàn tất phòng, cộng XP `GROUP_ROOM` theo `QD-05` & đồng bộ `lb:group:{groupId}`.
   */
  async resolveCurrentStep(
    user: AuthenticatedUser,
    roomId: string,
    expectedStepOrder?: number,
  ): Promise<{
    resolution: GroupRoomStepResolutionDto;
    roomState: GroupGameRoomStateDto;
    finished: boolean;
  }> {
    const roomMeta = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      select: { id: true, groupId: true },
    });
    if (!roomMeta) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }
    await this.assertActiveGroupMember(roomMeta.groupId, user.userId);

    const core = await this.resolveStepCore({
      mode: "MANUAL",
      user,
      roomId,
      expectedStepOrder,
    });
    if (!core || core.kind !== "RESOLVED") {
      throw new ConflictException({
        code: API_ERROR_CODES.CONFLICT,
        message: "Bước hiện tại đã được chốt trước đó.",
      });
    }

    const roomState = await this.buildRoomState(
      roomId,
      user.userId,
      core.resolution,
    );
    return {
      resolution: core.resolution,
      roomState,
      finished: core.finished,
    };
  }

  private async resolveStepCore(
    params:
      | {
          mode: "MANUAL";
          user: AuthenticatedUser;
          roomId: string;
          expectedStepOrder?: number;
        }
      | {
          mode: "AUTO_TIMEOUT";
          roomId: string;
          expectedStepOrder: number;
        },
  ): Promise<
    | null
    | { kind: "NOT_DUE"; remainingMs: number }
    | {
        kind: "RESOLVED";
        resolution: GroupRoomStepResolutionDto;
        finished: boolean;
        nextStepOrder: number | null;
        resolvedAt: Date;
      }
  > {
    const redisClient = this.redis.getClient();
    const onlineIds =
      params.mode === "MANUAL"
        ? await redisClient.smembers(this.roomOnlineKey(params.roomId))
        : [];

    const awardedUsers: Array<{ userId: string; groupId: string }> = [];

    const txResult = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedRoomRow[]>`
        SELECT id, group_id, game_level_id, host_user_id, status, current_step_order, step_started_at, state_version, team_xp
        FROM group_game_rooms
        WHERE id = ${params.roomId}::uuid
        FOR UPDATE
      `;
      const row = locked[0];
      if (!row) {
        if (params.mode === "AUTO_TIMEOUT") return null;
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy phòng chơi nhóm.",
        });
      }
      if (row.status !== GroupGameRoomStatus.PLAYING) {
        if (params.mode === "AUTO_TIMEOUT") return null;
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Phòng chơi không ở trạng thái đang diễn ra để chốt bước.",
        });
      }

      if (
        params.expectedStepOrder !== undefined &&
        row.current_step_order !== params.expectedStepOrder
      ) {
        if (params.mode === "AUTO_TIMEOUT") return null;
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Bước hiện tại đã được chốt trước đó.",
        });
      }

      const now = new Date();
      const elapsedMs = row.step_started_at
        ? now.getTime() - new Date(row.step_started_at).getTime()
        : 0;

      if (params.mode === "AUTO_TIMEOUT") {
        if (!row.step_started_at) return null;
        const remainingMs = this.stepVoteTimeoutMs - elapsedMs;
        if (remainingMs > 0) {
          return { kind: "NOT_DUE" as const, remainingMs };
        }
      }

      const steps = await tx.gameStep.findMany({
        where: { gameLevelId: row.game_level_id },
        orderBy: { stepOrder: "asc" },
        include: {
          question: {
            include: { options: true },
          },
        },
      });

      const currentStep = steps.find(
        (s) => s.stepOrder === row.current_step_order,
      );
      if (!currentStep) {
        if (params.mode === "AUTO_TIMEOUT") return null;
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Không tìm thấy bước hiện tại của phòng chơi.",
        });
      }

      const votes = await tx.groupRoomVote.findMany({
        where: { roomId: row.id, gameStepId: currentStep.id },
        select: { userId: true, selectedOptionId: true, votedAt: true },
      });

      if (params.mode === "MANUAL") {
        const allOnlineVoted =
          onlineIds.length > 0 &&
          onlineIds.every((uid) => votes.some((v) => v.userId === uid));

        if (
          row.host_user_id !== params.user.userId &&
          elapsedMs < this.stepVoteTimeoutMs &&
          !allOnlineVoted
        ) {
          throw new ForbiddenException({
            code: API_ERROR_CODES.FORBIDDEN,
            message:
              "Chỉ chủ phòng được chốt bước sớm, hoặc chờ đủ phiếu / hết 60 giây đếm ngược.",
          });
        }
      }

      const stepQuestion = currentStep.question;
      let chosenOptionId: string | null = null;
      let decidedBy: GroupRoomStepResolutionDto["decidedBy"] = "NO_VOTES";
      let isCorrect = false;
      let stepXpEarned = 0;

      if (!stepQuestion) {
        isCorrect = true;
        stepXpEarned = currentStep.stepXp;
        decidedBy = "MAJORITY";
      } else {
        const decision = decideGroupRoomStepOption({
          votes,
          hostUserId: row.host_user_id,
        });
        chosenOptionId = decision.chosenOptionId;
        decidedBy = decision.decidedBy;

        if (!chosenOptionId) {
          if (params.mode === "AUTO_TIMEOUT") {
            return null;
          }
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message:
              "Chưa có thành viên nào bình chọn cho bước hiện tại (phòng giữ trạng thái chờ theo QD-17).",
          });
        }

        const chosenOpt = stepQuestion.options.find(
          (o) => o.id === chosenOptionId,
        );
        isCorrect = Boolean(chosenOpt?.isCorrect);
        stepXpEarned = isCorrect ? currentStep.stepXp : 0;
      }

      const nextTeamXp = row.team_xp + stepXpEarned;
      const nextStep = steps.find(
        (s) => s.stepOrder > row.current_step_order,
      );
      const finished = !nextStep;
      const parsedScene = parseGameSceneConfig(currentStep.sceneConfig);

      if (!finished && nextStep) {
        await tx.groupGameRoom.update({
          where: { id: row.id },
          data: {
            currentStepOrder: nextStep.stepOrder,
            stepStartedAt: now,
            teamXp: nextTeamXp,
            lastActivityAt: now,
            stateVersion: { increment: 1 },
          },
        });
        await tx.gameSession.updateMany({
          where: {
            groupRoomId: row.id,
            status: GameSessionStatus.IN_PROGRESS,
          },
          data: {
            currentStepOrder: nextStep.stepOrder,
            earnedXp: nextTeamXp,
            ...(isCorrect
              ? { correctCount: { increment: 1 } }
              : { wrongAttemptsCount: { increment: 1 } }),
          },
        });
      } else {
        // Kết thúc phòng chơi nhóm -> chốt session & cấp XP GROUP_ROOM chống cày (QD-05)
        await tx.groupGameRoom.update({
          where: { id: row.id },
          data: {
            status: GroupGameRoomStatus.FINISHED,
            teamXp: nextTeamXp,
            endedAt: now,
            lastActivityAt: now,
            stateVersion: { increment: 1 },
          },
        });

        const roomSessions = await tx.gameSession.findMany({
          where: { groupRoomId: row.id },
          select: { id: true, userId: true },
        });

        for (const sess of roomSessions) {
          // Khóa dòng user_game_unlocks theo QD-05 để chỉ cộng phần chênh max(0, xp - best_xp)
          await tx.userGameUnlock.upsert({
            where: {
              userId_gameLevelId: {
                userId: sess.userId,
                gameLevelId: row.game_level_id,
              },
            },
            update: {},
            create: {
              userId: sess.userId,
              gameLevelId: row.game_level_id,
              isUnlocked: true,
            },
          });

          const lockedUnlock = await tx.$queryRaw<
            Array<{ id: string; best_xp: number }>
          >`
            SELECT id, best_xp
            FROM user_game_unlocks
            WHERE user_id = ${sess.userId}::uuid AND game_level_id = ${row.game_level_id}::uuid
            FOR UPDATE
          `;
          const prevBest = lockedUnlock[0]?.best_xp ?? 0;
          const xpDelta = Math.max(0, nextTeamXp - prevBest);

          if (xpDelta > 0) {
            await this.xpService.awardXpTx(tx, {
              userId: sess.userId,
              groupId: row.group_id,
              sourceType: XpSourceType.GROUP_ROOM,
              sourceId: row.id,
              xpDelta,
              note: `Hoàn thành phòng chơi nhóm (${row.id.slice(0, 8)})`,
            });

            await tx.groupMember.updateMany({
              where: {
                groupId: row.group_id,
                userId: sess.userId,
                membershipStatus: GroupMembershipStatus.ACTIVE,
              },
              data: { groupXp: { increment: xpDelta } },
            });

            await tx.userGameUnlock.update({
              where: { id: lockedUnlock[0]!.id },
              data: {
                bestXp: nextTeamXp,
                attemptsCount: { increment: 1 },
              },
            });

            awardedUsers.push({ userId: sess.userId, groupId: row.group_id });
          }

          await tx.gameSession.update({
            where: { id: sess.id },
            data: {
              status: GameSessionStatus.COMPLETED,
              earnedXp: nextTeamXp,
              totalXpAwarded: xpDelta,
              starsEarned: nextTeamXp > 0 ? 3 : 1,
              completedAt: now,
            },
          });
        }
      }

      const resolution: GroupRoomStepResolutionDto = {
        stepOrder: currentStep.stepOrder,
        gameStepId: currentStep.id,
        chosenOptionId,
        isCorrect,
        decidedBy,
        stepXpEarned,
        explanationAfterAnswer:
          currentStep.question?.explanationAfterAnswer ??
          "Cả nhóm đã hoàn thành bước quan sát thí nghiệm.",
        visualStateAfter: parsedScene.visualStateAfter ?? null,
        teamXpTotal: nextTeamXp,
      };

      return {
        kind: "RESOLVED" as const,
        resolution,
        finished,
        nextStepOrder: nextStep?.stepOrder ?? null,
        resolvedAt: now,
      };
    });

    if (!txResult || txResult.kind !== "RESOLVED") {
      return txResult;
    }

    // Lên lịch tự chốt cho bước kế tiếp hoặc hủy timer khi kết thúc phòng
    if (!txResult.finished && txResult.nextStepOrder !== null) {
      this.scheduleStepAutoResolve(
        params.roomId,
        txResult.nextStepOrder,
        txResult.resolvedAt,
      );
    } else {
      this.clearStepTimer(params.roomId);
    }

    // Đồng bộ Redis leaderboard SAU KHI commit PostgreSQL
    for (const item of awardedUsers) {
      await Promise.all([
        this.leaderboardService.syncUserScoresSafe(item.userId),
        this.leaderboardService.syncGroupUserScoreSafe(item.groupId, item.userId),
      ]);
    }

    return txResult;
  }

  /**
   * Thành viên rời phòng chơi: nếu là chủ phòng thì chuyển quyền cho người khác;
   * nếu phòng trống khi đang chơi thì hủy phòng và đóng game_sessions.
   */
  async leaveRoom(
    user: AuthenticatedUser,
    roomId: string,
  ): Promise<{ roomId: string; newHostUserId: string | null; status: GroupGameRoomStatus }> {
    const room = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      select: { id: true, groupId: true, hostUserId: true, status: true },
    });
    if (!room) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }

    const redisClient = this.redis.getClient();
    await redisClient.srem(this.roomOnlineKey(roomId), user.userId);
    const remainingIds = await redisClient.smembers(this.roomOnlineKey(roomId));

    const now = new Date();
    // Giải phóng game_session của người rời phòng
    await this.prisma.gameSession.updateMany({
      where: {
        groupRoomId: roomId,
        userId: user.userId,
        status: GameSessionStatus.IN_PROGRESS,
      },
      data: {
        status: GameSessionStatus.ABANDONED,
        completedAt: now,
      },
    });

    if (
      room.status === GroupGameRoomStatus.FINISHED ||
      room.status === GroupGameRoomStatus.CANCELLED
    ) {
      return { roomId, newHostUserId: room.hostUserId, status: room.status };
    }

    if (room.hostUserId === user.userId) {
      const nextHostId = remainingIds.find((id) => id !== user.userId) ?? null;
      if (nextHostId) {
        await this.prisma.groupGameRoom.update({
          where: { id: roomId },
          data: {
            hostUserId: nextHostId,
            stateVersion: { increment: 1 },
            lastActivityAt: now,
          },
        });
        return { roomId, newHostUserId: nextHostId, status: room.status };
      }

      // Không còn ai trong phòng -> hủy phòng & giải phóng toàn bộ session
      await this.prisma.$transaction([
        this.prisma.groupGameRoom.update({
          where: { id: roomId },
          data: {
            status: GroupGameRoomStatus.CANCELLED,
            endedAt: now,
            stateVersion: { increment: 1 },
          },
        }),
        this.prisma.gameSession.updateMany({
          where: { groupRoomId: roomId, status: GameSessionStatus.IN_PROGRESS },
          data: { status: GameSessionStatus.ABANDONED, completedAt: now },
        }),
      ]);
      this.clearStepTimer(roomId);
      return {
        roomId,
        newHostUserId: null,
        status: GroupGameRoomStatus.CANCELLED,
      };
    }

    await this.prisma.groupGameRoom.update({
      where: { id: roomId },
      data: { stateVersion: { increment: 1 }, lastActivityAt: now },
    });

    return { roomId, newHostUserId: room.hostUserId, status: room.status };
  }

  async getBroadcastRoomState(
    roomId: string,
  ): Promise<GroupGameRoomStateDto | null> {
    const exists = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      select: { id: true },
    });
    if (!exists) return null;
    return this.buildRoomState(roomId);
  }

  async getRoomState(
    user: AuthenticatedUser,
    roomId: string,
  ): Promise<GroupGameRoomStateDto> {
    const roomMeta = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        groupId: true,
        status: true,
        currentStepOrder: true,
        stepStartedAt: true,
      },
    });
    if (!roomMeta) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }

    await this.assertActiveGroupMember(roomMeta.groupId, user.userId);

    let lastResolution: GroupRoomStepResolutionDto | null = null;
    if (
      roomMeta.status === GroupGameRoomStatus.PLAYING &&
      roomMeta.stepStartedAt
    ) {
      const deadlineMs =
        roomMeta.stepStartedAt.getTime() + this.stepVoteTimeoutMs;
      if (Date.now() >= deadlineMs) {
        const resolved = await this.resolveExpiredStepIfReady(
          roomMeta.id,
          roomMeta.currentStepOrder,
        );
        lastResolution = resolved?.resolution ?? null;
      } else {
        this.ensureStepTimerScheduled(
          roomMeta.id,
          roomMeta.currentStepOrder,
          roomMeta.stepStartedAt,
        );
      }
    }

    return this.buildRoomState(roomId, user.userId, lastResolution);
  }

  private async buildRoomState(
    roomId: string,
    viewerUserId?: string,
    lastResolution: GroupRoomStepResolutionDto | null = null,
  ): Promise<GroupGameRoomStateDto> {
    const room = await this.prisma.groupGameRoom.findUnique({
      where: { id: roomId },
      include: {
        host: { select: { displayName: true } },
        gameLevel: {
          include: {
            steps: {
              orderBy: { stepOrder: "asc" },
              include: {
                question: {
                  include: {
                    options: {
                      orderBy: { sortOrder: "asc" },
                      select: {
                        id: true,
                        optionKey: true,
                        label: true,
                        chemicalFormula: true,
                        sortOrder: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        gameSessions: {
          select: { id: true, userId: true },
        },
      },
    });
    if (!room) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy phòng chơi nhóm.",
      });
    }

    const redisClient = this.redis.getClient();
    const onlineIds = await redisClient.smembers(this.roomOnlineKey(roomId));
    const onlineSet = new Set(onlineIds);
    const participantIds = Array.from(
      new Set([
        room.hostUserId,
        ...onlineIds,
        ...room.gameSessions.map((s) => s.userId),
      ]),
    );

    const participantUsers = await this.prisma.user.findMany({
      where: { id: { in: participantIds } },
      select: { id: true, displayName: true, avatarUrl: true },
    });

    const currentRawStep =
      room.status === GroupGameRoomStatus.PLAYING
        ? room.gameLevel.steps.find((s) => s.stepOrder === room.currentStepOrder) ??
          null
        : null;

    const currentVotes = currentRawStep
      ? await this.prisma.groupRoomVote.findMany({
          where: { roomId: room.id, gameStepId: currentRawStep.id },
          select: { userId: true, selectedOptionId: true },
        })
      : [];
    const votedUserSet = new Set(currentVotes.map((v) => v.userId));
    const myVote = viewerUserId
      ? currentVotes.find((v) => v.userId === viewerUserId)
      : undefined;
    const voteTally = currentRawStep
      ? await this.computeVoteTally(room.id, currentRawStep.id)
      : [];

    const stepDeadlineAt =
      room.status === GroupGameRoomStatus.PLAYING && room.stepStartedAt
        ? new Date(
            room.stepStartedAt.getTime() + this.stepVoteTimeoutMs,
          ).toISOString()
        : null;

    const mySession = viewerUserId
      ? room.gameSessions.find((s) => s.userId === viewerUserId)
      : undefined;

    return {
      id: room.id,
      groupId: room.groupId,
      gameLevelId: room.gameLevelId,
      gameLevelTitle: room.gameLevel.title,
      roomCode: room.roomCode,
      hostUserId: room.hostUserId,
      hostDisplayName: room.host.displayName,
      status: room.status,
      currentStepOrder: room.currentStepOrder,
      totalSteps: room.gameLevel.steps.length,
      stateVersion: room.stateVersion,
      teamXp: room.teamXp,
      participantCount: participantUsers.length,
      createdAt: room.createdAt.toISOString(),
      startedAt: room.startedAt ? room.startedAt.toISOString() : null,
      endedAt: room.endedAt ? room.endedAt.toISOString() : null,
      stepStartedAt: room.stepStartedAt ? room.stepStartedAt.toISOString() : null,
      stepDeadlineAt,
      participants: participantUsers.map((u) => ({
        userId: u.id,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        isHost: u.id === room.hostUserId,
        isOnline: onlineSet.has(u.id),
        hasVotedCurrentStep: votedUserSet.has(u.id),
      })),
      currentStep: currentRawStep
        ? toPublicGameStep(currentRawStep, room.id)
        : null,
      mySelectedOptionId: myVote?.selectedOptionId ?? null,
      voteTally,
      lastResolution,
      mySessionId: mySession?.id ?? null,
    };
  }

  private async computeVoteTally(
    roomId: string,
    gameStepId: string,
  ): Promise<GroupRoomVoteTallyDto[]> {
    const grouped = await this.prisma.groupRoomVote.groupBy({
      by: ["selectedOptionId"],
      where: { roomId, gameStepId },
      _count: { _all: true },
    });
    return grouped.map((g) => ({
      optionId: g.selectedOptionId,
      voteCount: g._count._all,
    }));
  }

  private async ensureGroupGameSessionForUser(
    userId: string,
    roomId: string,
    gameLevelId: string,
    totalSteps: number,
    currentStepOrder: number,
  ): Promise<void> {
    const now = new Date();
    const existing = await this.prisma.gameSession.findFirst({
      where: { userId, groupRoomId: roomId, status: GameSessionStatus.IN_PROGRESS },
      select: { id: true },
    });
    if (existing) return;

    await this.prisma.gameSession.updateMany({
      where: { userId, status: GameSessionStatus.IN_PROGRESS },
      data: { status: GameSessionStatus.ABANDONED, completedAt: now },
    });

    await this.prisma.gameSession.create({
      data: {
        userId,
        gameLevelId,
        groupRoomId: roomId,
        mode: GameSessionMode.GROUP,
        status: GameSessionStatus.IN_PROGRESS,
        currentStepOrder: Math.max(1, currentStepOrder),
        totalSteps,
        startedAt: now,
        expiresAt: new Date(now.getTime() + GROUP_SESSION_TTL_MS),
      },
    });
  }
}
