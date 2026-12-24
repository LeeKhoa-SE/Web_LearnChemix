import { Module } from "@nestjs/common";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { GameXpAwardAdapter } from "../xp/game-xp-award.adapter";
import { XpModule } from "../xp/xp.module";
import { ActiveGameService } from "./active-game.service";
import { GamesController } from "./games.controller";
import { GamesService } from "./games.service";
import { XP_AWARD_PORT } from "./xp-award.port";

@Module({
  imports: [XpModule, LeaderboardModule],
  controllers: [GamesController],
  providers: [
    ActiveGameService,
    GamesService,
    {
      provide: XP_AWARD_PORT,
      useExisting: GameXpAwardAdapter,
    },
  ],
  exports: [ActiveGameService, GamesService],
})
export class GamesModule {}
