import { Global, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { XpModule } from "../xp/xp.module";
import { GroupsRealtimeController } from "./groups-realtime.controller";
import { GroupsRealtimeGateway } from "./groups-realtime.gateway";
import { GroupsRealtimeService } from "./groups-realtime.service";

@Global()
@Module({
  imports: [AuthModule, XpModule, LeaderboardModule],
  controllers: [GroupsRealtimeController],
  providers: [GroupsRealtimeService, GroupsRealtimeGateway],
  exports: [GroupsRealtimeService, GroupsRealtimeGateway],
})
export class GroupsRealtimeModule {}
