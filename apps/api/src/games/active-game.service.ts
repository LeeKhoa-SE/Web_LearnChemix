import { Injectable } from "@nestjs/common";
import type { ActiveGameSessionSummaryDto } from "@learnchemix/api-contracts";
import { GameSessionStatus } from "@prisma/client";
import { PrismaService } from "../database/database.module";

/**
 * Dịch vụ dùng chung để kiểm tra phiên game đang hoạt động (QD-06, QD-07).
 * Dùng partial unique index uq_game_sessions_one_active_per_user (< 1ms)
 * và sẵn sàng cho ActiveGameGuard khóa AI Tutor ở lát 1.6.
 */
@Injectable()
export class ActiveGameService {
  constructor(private readonly prisma: PrismaService) {}

  async expireStaleSessionsForUser(userId: string): Promise<number> {
    const now = new Date();
    const res = await this.prisma.gameSession.updateMany({
      where: {
        userId,
        status: GameSessionStatus.IN_PROGRESS,
        expiresAt: { lte: now },
      },
      data: {
        status: GameSessionStatus.EXPIRED,
        completedAt: now,
      },
    });
    return res.count;
  }

  async findActiveSessionForUser(
    userId: string,
  ): Promise<ActiveGameSessionSummaryDto | null> {
    await this.expireStaleSessionsForUser(userId);

    const now = new Date();
    const session = await this.prisma.gameSession.findFirst({
      where: {
        userId,
        status: GameSessionStatus.IN_PROGRESS,
        expiresAt: { gt: now },
      },
      include: {
        gameLevel: {
          select: {
            slug: true,
            title: true,
          },
        },
      },
    });

    if (!session) {
      return null;
    }

    return {
      sessionId: session.id,
      gameLevelId: session.gameLevelId,
      levelSlug: session.gameLevel.slug,
      levelTitle: session.gameLevel.title,
      currentStepOrder: session.currentStepOrder,
      totalSteps: session.totalSteps,
      expiresAt: session.expiresAt.toISOString(),
    };
  }

  async hasActiveGameSession(userId: string): Promise<boolean> {
    const now = new Date();
    const active = await this.prisma.gameSession.findFirst({
      where: {
        userId,
        status: GameSessionStatus.IN_PROGRESS,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    return active !== null;
  }
}
