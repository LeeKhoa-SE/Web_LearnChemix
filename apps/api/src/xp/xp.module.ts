import { Module } from "@nestjs/common";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { GameXpAwardAdapter } from "./game-xp-award.adapter";
import { XpController } from "./xp.controller";
import { XpService } from "./xp.service";

@Module({
  imports: [LeaderboardModule],
  controllers: [XpController],
  providers: [XpService, GameXpAwardAdapter],
  exports: [XpService, GameXpAwardAdapter],
})
export class XpModule {}
