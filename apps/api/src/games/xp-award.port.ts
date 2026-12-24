import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export const XP_AWARD_PORT = Symbol("XP_AWARD_PORT");

export interface GameSessionXpAwardInput {
  userId: string;
  sessionId: string;
  gameLevelId: string;
  xpDelta: number;
  note: string;
}

/**
 * Cổng cấp XP trong cùng Prisma transaction hoàn thành màn chơi.
 * Ở lát 1.4 dùng NoopXpAwardAdapter (không tạo bảng xp_transactions sớm hơn lộ trình ROADMAP).
 * Sang lát 1.5 (lc-xp-leaderboard), chỉ cần thay adapter bằng XpService.awardXpTx duy nhất.
 */
export interface XpAwardPort {
  awardGameSessionXpTx(
    tx: Prisma.TransactionClient,
    input: GameSessionXpAwardInput,
  ): Promise<void>;
}

@Injectable()
export class NoopXpAwardAdapter implements XpAwardPort {
  async awardGameSessionXpTx(
    _tx: Prisma.TransactionClient,
    _input: GameSessionXpAwardInput,
  ): Promise<void> {
    // Sẽ được nối vào sổ cái xp_transactions + user_streaks ở lát 1.5
  }
}
