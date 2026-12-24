import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  GlobalLeaderboardResponseDto,
  GroupLeaderboardResponseDto,
  LeaderboardEntryDto,
  LeaderboardSelfRankDto,
  LeaderboardSnapshotItemDto,
  RebuildLeaderboardResultDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  decodeLeaderboardXp,
  encodeLeaderboardScore,
  getGlobalAllLeaderboardKey,
  getGlobalWeeklyLeaderboardKey,
  getGroupLeaderboardKey,
  getVietnamIsoWeekInfo,
  type GlobalLeaderboardQuery,
  type LeaderboardPeriod,
  type LeaderboardSnapshotsQuery,
} from "@learnchemix/shared-validation";
import {
  GroupMembershipStatus,
  LeaderboardScope,
  UserStatus,
} from "@prisma/client";
import { PrismaService } from "../database/database.module";
import { RedisService } from "../redis/redis.module";

interface WeeklyAggregateRow {
  user_id: string;
  weekly_xp: number;
  last_achieved_at: Date;
}

@Injectable()
export class LeaderboardService {
  private readonly logger = new Logger(LeaderboardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Đồng bộ điểm của 1 người dùng lên Redis Sorted Sets SAU KHI PostgreSQL commit.
   * Lỗi Redis chỉ ghi log cảnh báo, KHÔNG bao giờ làm hỏng hay rollback giao dịch DB (lc-xp-leaderboard).
   */
  async syncUserScoresSafe(userId: string): Promise<void> {
    try {
      await this.syncUserScores(userId);
    } catch (error: unknown) {
      this.logger.warn(
        `Không thể đồng bộ Redis leaderboard cho userId=${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async syncUserScores(userId: string): Promise<void> {
    const { periodKey, weekStartUtc, weekEndUtc } = getVietnamIsoWeekInfo();
    const allKey = getGlobalAllLeaderboardKey();
    const weeklyKey = getGlobalWeeklyLeaderboardKey(periodKey);
    const client = this.redis.getClient();

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        termsAcceptedAt: true,
        preferences: { select: { showOnGlobalLeaderboard: true } },
        streak: { select: { totalXp: true, updatedAt: true } },
      },
    });

    const isEligible =
      user !== null &&
      user.status === UserStatus.ACTIVE &&
      user.termsAcceptedAt !== null &&
      (user.preferences?.showOnGlobalLeaderboard ?? true);

    if (!isEligible || !user) {
      await client.zrem(allKey, userId);
      await client.zrem(weeklyKey, userId);
      return;
    }

    const totalXp = user.streak?.totalXp ?? 0;
    if (totalXp > 0 && user.streak) {
      const scoreAll = encodeLeaderboardScore(
        totalXp,
        user.streak.updatedAt.getTime(),
      );
      await client.zadd(allKey, scoreAll, userId);
    } else {
      await client.zrem(allKey, userId);
    }

    const weeklyRows = await this.prisma.$queryRaw<WeeklyAggregateRow[]>`
      SELECT
        user_id,
        SUM(xp_delta)::int AS weekly_xp,
        MAX(created_at) AS last_achieved_at
      FROM xp_transactions
      WHERE user_id = ${userId}::uuid
        AND created_at >= ${weekStartUtc}
        AND created_at < ${weekEndUtc}
      GROUP BY user_id
    `;
    const weeklyRow = weeklyRows[0];
    if (weeklyRow && weeklyRow.weekly_xp > 0) {
      const scoreWeekly = encodeLeaderboardScore(
        weeklyRow.weekly_xp,
        new Date(weeklyRow.last_achieved_at).getTime(),
      );
      await client.zadd(weeklyKey, scoreWeekly, userId);
    } else {
      await client.zrem(weeklyKey, userId);
    }
  }

  /**
   * Dựng lại toàn bộ Redis Sorted Sets (`lb:global:all` và `lb:global:weekly:{periodKey}`)
   * từ nguồn sự thật PostgreSQL bằng kỹ thuật temp-key + RENAME nguyên tử.
   */
  async rebuildAllFromPostgres(): Promise<RebuildLeaderboardResultDto> {
    const { periodKey, weekStartUtc, weekEndUtc } = getVietnamIsoWeekInfo();
    const allKey = getGlobalAllLeaderboardKey();
    const weeklyKey = getGlobalWeeklyLeaderboardKey(periodKey);
    const tmpAllKey = `${allKey}:rebuild:${Date.now()}`;
    const tmpWeeklyKey = `${weeklyKey}:rebuild:${Date.now()}`;
    const client = this.redis.getClient();

    // 1. Dựng lb:global:all
    const eligibleStreaks = await this.prisma.userStreak.findMany({
      where: {
        totalXp: { gt: 0 },
        user: {
          status: UserStatus.ACTIVE,
          termsAcceptedAt: { not: null },
          OR: [
            { preferences: null },
            { preferences: { showOnGlobalLeaderboard: true } },
          ],
        },
      },
      select: {
        userId: true,
        totalXp: true,
        updatedAt: true,
      },
    });

    if (eligibleStreaks.length > 0) {
      const args: Array<number | string> = [];
      for (const row of eligibleStreaks) {
        args.push(
          encodeLeaderboardScore(row.totalXp, row.updatedAt.getTime()),
          row.userId,
        );
      }
      await client.zadd(tmpAllKey, ...args);
      await client.rename(tmpAllKey, allKey);
    } else {
      await client.del(allKey);
    }

    // 2. Dựng lb:global:weekly:{periodKey}
    const weeklyRows = await this.prisma.$queryRaw<WeeklyAggregateRow[]>`
      SELECT
        t.user_id,
        SUM(t.xp_delta)::int AS weekly_xp,
        MAX(t.created_at) AS last_achieved_at
      FROM xp_transactions t
      INNER JOIN users u ON u.id = t.user_id
      LEFT JOIN user_preferences p ON p.user_id = u.id
      WHERE t.created_at >= ${weekStartUtc}
        AND t.created_at < ${weekEndUtc}
        AND u.status = 'ACTIVE'
        AND u.terms_accepted_at IS NOT NULL
        AND COALESCE(p.show_on_global_leaderboard, true) = true
      GROUP BY t.user_id
      HAVING SUM(t.xp_delta) > 0
    `;

    if (weeklyRows.length > 0) {
      const args: Array<number | string> = [];
      for (const row of weeklyRows) {
        args.push(
          encodeLeaderboardScore(
            row.weekly_xp,
            new Date(row.last_achieved_at).getTime(),
          ),
          row.user_id,
        );
      }
      await client.zadd(tmpWeeklyKey, ...args);
      await client.rename(tmpWeeklyKey, weeklyKey);
    } else {
      await client.del(weeklyKey);
    }

    return {
      allTimeUsersIndexed: eligibleStreaks.length,
      weeklyUsersIndexed: weeklyRows.length,
      periodKey,
    };
  }

  async getGlobalLeaderboard(
    viewerUserId: string,
    query: GlobalLeaderboardQuery,
  ): Promise<ApiSuccessResponse<GlobalLeaderboardResponseDto>> {
    const { periodKey } = getVietnamIsoWeekInfo();
    const period: LeaderboardPeriod = query.period;
    const redisKey =
      period === "all"
        ? getGlobalAllLeaderboardKey()
        : getGlobalWeeklyLeaderboardKey(periodKey);
    const client = this.redis.getClient();

    // Nếu Redis đang trống (VD sau khi khởi động lại), tự động dựng lại từ PostgreSQL nếu DB có dữ liệu
    let zcard = 0;
    try {
      zcard = await client.zcard(redisKey);
      if (zcard === 0) {
        const hasAnyXp = await this.prisma.userStreak.count({
          where: { totalXp: { gt: 0 } },
        });
        if (hasAnyXp > 0) {
          await this.rebuildAllFromPostgres();
          zcard = await client.zcard(redisKey);
        }
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Redis đọc BXH thất bại, chuyển sang truy vấn dự phòng PostgreSQL: ${error instanceof Error ? error.message : String(error)}`,
      );
      return this.getGlobalLeaderboardFromPostgresFallback(
        viewerUserId,
        query,
        periodKey,
      );
    }

    // Nếu có lọc theo gradeCode: lấy tập xếp hạng từ Redis (tối đa 500 đầu bảng) rồi lọc theo gradeCode
    const start = (query.page - 1) * query.limit;
    const rawWithScores = query.gradeCode
      ? await client.zrevrange(redisKey, 0, 499, "WITHSCORES")
      : await client.zrevrange(
          redisKey,
          start,
          start + query.limit - 1,
          "WITHSCORES",
        );

    const orderedPairs: Array<{ userId: string; xp: number; globalRank: number }> =
      [];
    for (let i = 0; i < rawWithScores.length; i += 2) {
      const uid = rawWithScores[i];
      const scoreText = rawWithScores[i + 1];
      if (!uid || !scoreText) continue;
      orderedPairs.push({
        userId: uid,
        xp: decodeLeaderboardXp(Number(scoreText)),
        globalRank: query.gradeCode ? i / 2 + 1 : start + i / 2 + 1,
      });
    }

    const userIds = orderedPairs.map((p) => p.userId);
    const users =
      userIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              displayName: true,
              avatarUrl: true,
              grade: { select: { code: true, name: true } },
              streak: { select: { currentStreakDays: true } },
            },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    let filteredEntries: LeaderboardEntryDto[] = [];
    for (const pair of orderedPairs) {
      const u = userMap.get(pair.userId);
      if (!u) continue;
      if (query.gradeCode && u.grade?.code !== query.gradeCode) {
        continue;
      }
      filteredEntries.push({
        rank: pair.globalRank,
        userId: u.id,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        gradeName: u.grade?.name ?? null,
        currentStreakDays: u.streak?.currentStreakDays ?? 0,
        xp: pair.xp,
      });
    }

    const total = query.gradeCode ? filteredEntries.length : zcard;
    if (query.gradeCode) {
      // Đánh lại rank trong phạm vi khối lớp và cắt theo trang
      filteredEntries = filteredEntries
        .map((e, idx) => ({ ...e, rank: idx + 1 }))
        .slice(start, start + query.limit);
    }

    const me = await this.getViewerRank(viewerUserId, redisKey);

    return {
      data: {
        period,
        periodKey: period === "all" ? "ALL_TIME" : periodKey,
        entries: filteredEntries,
        me,
      },
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getUserRankSummary(userId: string): Promise<{
    globalRankAll: number | null;
    globalRankWeekly: number | null;
    weeklyXp: number;
  }> {
    const { periodKey } = getVietnamIsoWeekInfo();
    const allKey = getGlobalAllLeaderboardKey();
    const weeklyKey = getGlobalWeeklyLeaderboardKey(periodKey);

    try {
      const client = this.redis.getClient();
      const [rankAll, rankWeekly, weeklyScore] = await Promise.all([
        client.zrevrank(allKey, userId),
        client.zrevrank(weeklyKey, userId),
        client.zscore(weeklyKey, userId),
      ]);

      return {
        globalRankAll: rankAll !== null ? rankAll + 1 : null,
        globalRankWeekly: rankWeekly !== null ? rankWeekly + 1 : null,
        weeklyXp: weeklyScore ? decodeLeaderboardXp(Number(weeklyScore)) : 0,
      };
    } catch {
      return {
        globalRankAll: null,
        globalRankWeekly: null,
        weeklyXp: 0,
      };
    }
  }

  private async getViewerRank(
    viewerUserId: string,
    redisKey: string,
  ): Promise<LeaderboardSelfRankDto> {
    const viewer = await this.prisma.user.findUnique({
      where: { id: viewerUserId },
      select: {
        status: true,
        termsAcceptedAt: true,
        preferences: { select: { showOnGlobalLeaderboard: true } },
      },
    });

    if (!viewer || viewer.status !== UserStatus.ACTIVE) {
      return {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted: "Tài khoản không ở trạng thái hoạt động.",
      };
    }

    if (!viewer.termsAcceptedAt) {
      return {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted:
          "Bạn cần hoàn thiện hồ sơ và đồng ý điều khoản sử dụng để hiển thị trên bảng xếp hạng.",
      };
    }

    if (viewer.preferences && !viewer.preferences.showOnGlobalLeaderboard) {
      return {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted:
          "Bạn đang tắt tùy chọn hiển thị trên bảng xếp hạng toàn server trong Cài đặt tài khoản.",
      };
    }

    const client = this.redis.getClient();
    const [revRank, score] = await Promise.all([
      client.zrevrank(redisKey, viewerUserId),
      client.zscore(redisKey, viewerUserId),
    ]);

    if (revRank === null || !score) {
      return {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted:
          "Hãy hoàn thành bài học hoặc màn chơi đầu tiên để ghi danh lên bảng xếp hạng!",
      };
    }

    return {
      rank: revRank + 1,
      xp: decodeLeaderboardXp(Number(score)),
      isListed: true,
      reasonIfUnlisted: null,
    };
  }

  private async getGlobalLeaderboardFromPostgresFallback(
    viewerUserId: string,
    query: GlobalLeaderboardQuery,
    periodKey: string,
  ): Promise<ApiSuccessResponse<GlobalLeaderboardResponseDto>> {
    const start = (query.page - 1) * query.limit;
    const rows = await this.prisma.userStreak.findMany({
      where: {
        totalXp: { gt: 0 },
        user: {
          status: UserStatus.ACTIVE,
          termsAcceptedAt: { not: null },
          ...(query.gradeCode ? { grade: { code: query.gradeCode } } : {}),
          OR: [
            { preferences: null },
            { preferences: { showOnGlobalLeaderboard: true } },
          ],
        },
      },
      orderBy: [{ totalXp: "desc" }, { updatedAt: "asc" }],
      skip: start,
      take: query.limit,
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            avatarUrl: true,
            grade: { select: { name: true } },
          },
        },
      },
    });

    const entries: LeaderboardEntryDto[] = rows.map((r, idx) => ({
      rank: start + idx + 1,
      userId: r.user.id,
      displayName: r.user.displayName,
      avatarUrl: r.user.avatarUrl,
      gradeName: r.user.grade?.name ?? null,
      currentStreakDays: r.currentStreakDays,
      xp: r.totalXp,
    }));

    const viewerRow = rows.find((r) => r.userId === viewerUserId);
    return {
      data: {
        period: query.period,
        periodKey: query.period === "all" ? "ALL_TIME" : periodKey,
        entries,
        me: {
          rank: viewerRow ? rows.indexOf(viewerRow) + start + 1 : null,
          xp: viewerRow?.totalXp ?? 0,
          isListed: Boolean(viewerRow),
          reasonIfUnlisted: viewerRow
            ? null
            : "Đang dùng chế độ dự phòng cơ sở dữ liệu.",
        },
      },
      meta: {
        page: query.page,
        limit: query.limit,
        total: entries.length,
        totalPages: 1,
      },
    };
  }

  /**
   * Đồng bộ điểm XP kiếm được trong nhóm lên Redis Sorted Set `lb:group:{groupId}` SAU KHI commit DB.
   */
  async syncGroupUserScoreSafe(groupId: string, userId: string): Promise<void> {
    try {
      const key = getGroupLeaderboardKey(groupId);
      const client = this.redis.getClient();

      const member = await this.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId, userId } },
        include: {
          user: { select: { status: true } },
        },
      });

      if (
        !member ||
        member.membershipStatus !== GroupMembershipStatus.ACTIVE ||
        member.leftAt !== null ||
        member.user.status !== UserStatus.ACTIVE ||
        member.groupXp <= 0
      ) {
        await client.zrem(key, userId);
        return;
      }

      const lastTx = await this.prisma.xpTransaction.findFirst({
        where: { groupId, userId },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      const achievedAtMs = (lastTx?.createdAt ?? member.joinedAt).getTime();
      await client.zadd(
        key,
        encodeLeaderboardScore(member.groupXp, achievedAtMs),
        userId,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Không thể đồng bộ lb:group:${groupId} cho userId=${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async rebuildGroupLeaderboard(groupId: string): Promise<number> {
    const key = getGroupLeaderboardKey(groupId);
    const tmpKey = `${key}:rebuild:${Date.now()}`;
    const client = this.redis.getClient();

    const members = await this.prisma.groupMember.findMany({
      where: {
        groupId,
        membershipStatus: GroupMembershipStatus.ACTIVE,
        leftAt: null,
        groupXp: { gt: 0 },
        user: { status: UserStatus.ACTIVE },
      },
      select: { userId: true, groupXp: true, joinedAt: true },
    });

    if (members.length === 0) {
      await client.del(key);
      return 0;
    }

    const args: Array<number | string> = [];
    for (const m of members) {
      args.push(encodeLeaderboardScore(m.groupXp, m.joinedAt.getTime()), m.userId);
    }
    await client.zadd(tmpKey, ...args);
    await client.rename(tmpKey, key);
    return members.length;
  }

  async getGroupLeaderboard(
    viewerUserId: string,
    groupId: string,
  ): Promise<GroupLeaderboardResponseDto> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      select: { id: true, name: true },
    });
    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy nhóm học tập.",
      });
    }

    const membership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: viewerUserId } },
      select: { membershipStatus: true, leftAt: true },
    });
    if (
      !membership ||
      membership.membershipStatus !== GroupMembershipStatus.ACTIVE ||
      membership.leftAt !== null
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chỉ thành viên đang hoạt động của nhóm mới được xem bảng xếp hạng nhóm.",
      });
    }

    const key = getGroupLeaderboardKey(groupId);
    const client = this.redis.getClient();

    const card = await client.zcard(key);
    if (card === 0) {
      await this.rebuildGroupLeaderboard(groupId);
    }

    const raw = await client.zrevrange(key, 0, 49, "WITHSCORES");
    const pairs: Array<{ userId: string; xp: number }> = [];
    for (let i = 0; i < raw.length; i += 2) {
      pairs.push({
        userId: raw[i]!,
        xp: decodeLeaderboardXp(Number(raw[i + 1]!)),
      });
    }

    const userIds = pairs.map((p) => p.userId);
    const users =
      userIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              displayName: true,
              avatarUrl: true,
              grade: { select: { name: true } },
              streak: { select: { currentStreakDays: true } },
            },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const entries: LeaderboardEntryDto[] = pairs
      .map((p, idx) => {
        const u = userMap.get(p.userId);
        if (!u) return null;
        return {
          rank: idx + 1,
          userId: u.id,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl,
          gradeName: u.grade?.name ?? null,
          currentStreakDays: u.streak?.currentStreakDays ?? 0,
          xp: p.xp,
        };
      })
      .filter((e): e is LeaderboardEntryDto => e !== null);

    const [selfRank, selfScore] = await Promise.all([
      client.zrevrank(key, viewerUserId),
      client.zscore(key, viewerUserId),
    ]);

    const self: LeaderboardSelfRankDto =
      selfRank !== null && selfScore !== null
        ? {
            rank: selfRank + 1,
            xp: decodeLeaderboardXp(Number(selfScore)),
            isListed: true,
            reasonIfUnlisted: null,
          }
        : {
            rank: null,
            xp: 0,
            isListed: false,
            reasonIfUnlisted:
              "Hãy tham gia phòng chơi nhóm để ghi điểm XP đầu tiên trong nhóm này!",
          };

    return {
      groupId: group.id,
      groupName: group.name,
      entries,
      self,
    };
  }

  async listSnapshots(
    viewerUserId: string,
    query: LeaderboardSnapshotsQuery,
  ): Promise<LeaderboardSnapshotItemDto[]> {
    if (query.scope === "GROUP") {
      if (!query.scopeRefId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Thiếu mã nhóm để xem lịch sử vinh danh nhóm.",
        });
      }
      const member = await this.prisma.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: query.scopeRefId, userId: viewerUserId },
        },
        select: { membershipStatus: true, leftAt: true },
      });
      if (
        !member ||
        member.membershipStatus !== GroupMembershipStatus.ACTIVE ||
        member.leftAt !== null
      ) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Chỉ thành viên nhóm mới được xem lịch sử vinh danh nhóm.",
        });
      }
    }

    let periodKey = query.periodKey;
    if (!periodKey) {
      const latest = await this.prisma.leaderboardSnapshot.findFirst({
        where: {
          scope: query.scope as LeaderboardScope,
          ...(query.scopeRefId ? { scopeRefId: query.scopeRefId } : { scopeRefId: null }),
        },
        orderBy: { capturedAt: "desc" },
        select: { periodKey: true },
      });
      if (!latest) {
        return [];
      }
      periodKey = latest.periodKey;
    }

    const rows = await this.prisma.leaderboardSnapshot.findMany({
      where: {
        scope: query.scope as LeaderboardScope,
        scopeRefId: query.scopeRefId ?? null,
        periodKey,
      },
      include: {
        user: { select: { displayName: true, avatarUrl: true } },
      },
      orderBy: { rankPosition: "asc" },
      take: query.limit,
    });

    return rows.map((r) => ({
      id: r.id,
      scope: r.scope,
      scopeRefId: r.scopeRefId,
      periodKey: r.periodKey,
      userId: r.userId,
      displayName: r.user.displayName,
      avatarUrl: r.user.avatarUrl,
      rankPosition: r.rankPosition,
      xpScore: r.xpScore,
      capturedAt: r.capturedAt.toISOString(),
    }));
  }
}
