import { Injectable } from "@nestjs/common";
import { XpSourceType, type Prisma } from "@prisma/client";
import type {
  GameSessionXpAwardInput,
  XpAwardPort,
} from "../games/xp-award.port";
import { XpService } from "./xp.service";

/**
 * Kết nối GamesService vào hàm cấp XP duy nhất XpService.awardXpTx
 * trong cùng transaction hoàn thành màn chơi (QD-05).
 */
@Injectable()
export class GameXpAwardAdapter implements XpAwardPort {
  constructor(private readonly xpService: XpService) {}

  async awardGameSessionXpTx(
    tx: Prisma.TransactionClient,
    input: GameSessionXpAwardInput,
  ): Promise<void> {
    if (input.xpDelta <= 0) {
      return;
    }
    await this.xpService.awardXpTx(tx, {
      userId: input.userId,
      sourceType: XpSourceType.GAME_SESSION,
      sourceId: input.sessionId,
      xpDelta: input.xpDelta,
      note: input.note,
      studyMinutesDelta: 5,
    });
  }
}
