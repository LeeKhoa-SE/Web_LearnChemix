import { BadRequestException, Injectable } from "@nestjs/common";
import type {
  ApiSuccessResponse,
  UserStreakDto,
  XpTransactionDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  getVietnamDateKey,
  getVietnamYesterdayDateKey,
  type XpTransactionsQuery,
} from "@learnchemix/shared-validation";
import { Prisma, XpSourceType } from "@prisma/client";
import { PrismaService } from "../database/database.module";
import { makeStreakBonusSourceId } from "./xp.helpers";

export interface AwardXpTxInput {
  userId: string;
  groupId?: string | null;
  sourceType: XpSourceType;
  sourceId: string;
  xpDelta: number;
  note?: string | null;
  studyMinutesDelta?: number;
  /** Mặc định true cho hoạt động học tập, false cho ADMIN_ADJUST */
  countsAsStudyActivity?: boolean;
}

export interface AwardXpTxResult {
  applied: boolean;
  alreadyExists: boolean;
  transactionId: string | null;
  totalXp: number;
  currentStreakDays: number;
  streakBonusAwarded: number;
}

interface LockedStreakRow {
  user_id: string;
  total_xp: number;
  current_streak_days: number;
  longest_streak_days: number;
  last_study_date: Date | null;
  weekly_study_minutes: number;
}

const DAILY_STREAK_BONUS_XP = 10;
const STREAK_BONUS_MIN_DAYS = 3;

function toDateOnlyString(d: Date | null): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Dịch vụ sổ cái XP & Chuỗi ngày học (lc-xp-leaderboard, Bất biến 4, QD-05):
 * MỌI lần cộng/trừ XP trong toàn hệ thống BẮT BUỘC đi qua một hàm duy nhất `awardXpTx`.
 */
@Injectable()
export class XpService {
  constructor(private readonly prisma: PrismaService) {}

  async awardXpTx(
    tx: Prisma.TransactionClient,
    input: AwardXpTxInput,
  ): Promise<AwardXpTxResult> {
    if (!Number.isInteger(input.xpDelta) || input.xpDelta === 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Số điểm XP thay đổi phải là số nguyên khác 0.",
      });
    }

    // 1. Đảm bảo dòng user_streaks tồn tại rồi khóa dòng FOR UPDATE
    await tx.userStreak.createMany({
      data: [{ userId: input.userId }],
      skipDuplicates: true,
    });

    const lockedRows = await tx.$queryRaw<LockedStreakRow[]>`
      SELECT user_id, total_xp, current_streak_days, longest_streak_days, last_study_date, weekly_study_minutes
      FROM user_streaks
      WHERE user_id = ${input.userId}::uuid
      FOR UPDATE
    `;
    const streak = lockedRows[0]!;

    // 2. Kiểm tra trùng khóa unique (user_id, source_type, source_id) -> trả kết quả cũ idempotent
    const existingTx = await tx.xpTransaction.findUnique({
      where: {
        userId_sourceType_sourceId: {
          userId: input.userId,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
        },
      },
      select: { id: true },
    });

    if (existingTx) {
      return {
        applied: false,
        alreadyExists: true,
        transactionId: existingTx.id,
        totalXp: streak.total_xp,
        currentStreakDays: streak.current_streak_days,
        streakBonusAwarded: 0,
      };
    }

    // 3. Không cho phép tổng XP âm khi SUPER_ADMIN trừ điểm
    const nextBaseTotalXp = streak.total_xp + input.xpDelta;
    if (nextBaseTotalXp < 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: `Không thể trừ ${Math.abs(input.xpDelta)} XP vì học sinh hiện chỉ có ${streak.total_xp} XP.`,
      });
    }

    // 4. Ghi dòng sổ cái bất biến xp_transactions (chỉ INSERT, không bao giờ UPDATE/DELETE)
    const createdTx = await tx.xpTransaction.create({
      data: {
        userId: input.userId,
        groupId: input.groupId ?? null,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        xpDelta: input.xpDelta,
        note: input.note ?? null,
      },
      select: { id: true },
    });

    // 5. Cập nhật chuỗi ngày học theo múi giờ Asia/Ho_Chi_Minh (nếu là hoạt động học tập)
    const isStudyActivity =
      input.countsAsStudyActivity ??
      input.sourceType !== XpSourceType.ADMIN_ADJUST;

    let nextCurrentStreak = streak.current_streak_days;
    let nextLongestStreak = streak.longest_streak_days;
    let nextLastStudyDate = streak.last_study_date;
    let streakBonusAwarded = 0;

    if (isStudyActivity && input.xpDelta > 0) {
      const now = new Date();
      const todayKey = getVietnamDateKey(now);
      const yesterdayKey = getVietnamYesterdayDateKey(now);
      const prevKey = toDateOnlyString(streak.last_study_date);

      if (prevKey !== todayKey) {
        if (prevKey === yesterdayKey) {
          nextCurrentStreak = streak.current_streak_days + 1;
        } else {
          nextCurrentStreak = 1;
        }
        nextLongestStreak = Math.max(nextLongestStreak, nextCurrentStreak);
        nextLastStudyDate = new Date(`${todayKey}T00:00:00.000Z`);

        // Thưởng chuỗi hàng ngày (STREAK_BONUS, UUID v5 theo userId + ngày VN — QD-05)
        if (nextCurrentStreak >= STREAK_BONUS_MIN_DAYS) {
          const bonusSourceId = makeStreakBonusSourceId(input.userId, todayKey);
          const existingBonus = await tx.xpTransaction.findUnique({
            where: {
              userId_sourceType_sourceId: {
                userId: input.userId,
                sourceType: XpSourceType.STREAK_BONUS,
                sourceId: bonusSourceId,
              },
            },
            select: { id: true },
          });

          if (!existingBonus) {
            await tx.xpTransaction.create({
              data: {
                userId: input.userId,
                sourceType: XpSourceType.STREAK_BONUS,
                sourceId: bonusSourceId,
                xpDelta: DAILY_STREAK_BONUS_XP,
                note: `Thưởng duy trì chuỗi ${nextCurrentStreak} ngày học liên tiếp (${todayKey})`,
              },
            });
            streakBonusAwarded = DAILY_STREAK_BONUS_XP;
          }
        }
      }
    }

    const finalTotalXp = nextBaseTotalXp + streakBonusAwarded;
    const studyMinutesAdd = Math.max(0, Math.round(input.studyMinutesDelta ?? 0));

    await tx.userStreak.update({
      where: { userId: input.userId },
      data: {
        totalXp: finalTotalXp,
        currentStreakDays: nextCurrentStreak,
        longestStreakDays: nextLongestStreak,
        lastStudyDate: nextLastStudyDate,
        weeklyStudyMinutes: streak.weekly_study_minutes + studyMinutesAdd,
      },
    });

    return {
      applied: true,
      alreadyExists: false,
      transactionId: createdTx.id,
      totalXp: finalTotalXp,
      currentStreakDays: nextCurrentStreak,
      streakBonusAwarded,
    };
  }

  async getMyStreak(userId: string): Promise<UserStreakDto> {
    let streak = await this.prisma.userStreak.findUnique({ where: { userId } });
    if (!streak) {
      // Dashboard và hồ sơ có thể cùng khởi tạo chuỗi học đầu tiên.
      await this.prisma.userStreak.createMany({ data: [{ userId }], skipDuplicates: true });
      streak = await this.prisma.userStreak.findUniqueOrThrow({ where: { userId } });
    }

    const todayKey = getVietnamDateKey(new Date());
    const lastKey = toDateOnlyString(streak.lastStudyDate);

    return {
      totalXp: streak.totalXp,
      currentStreakDays: streak.currentStreakDays,
      longestStreakDays: streak.longestStreakDays,
      lastStudyDate: lastKey,
      weeklyStudyMinutes: streak.weeklyStudyMinutes,
      studiedToday: lastKey === todayKey,
      updatedAt: streak.updatedAt.toISOString(),
    };
  }

  async listMyTransactions(
    userId: string,
    query: XpTransactionsQuery,
  ): Promise<ApiSuccessResponse<XpTransactionDto[]>> {
    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.xpTransaction.count({ where: { userId } }),
      this.prisma.xpTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((r) => ({
        id: r.id,
        sourceType: r.sourceType,
        sourceId: r.sourceId,
        xpDelta: r.xpDelta,
        note: r.note,
        createdAt: r.createdAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }
}
