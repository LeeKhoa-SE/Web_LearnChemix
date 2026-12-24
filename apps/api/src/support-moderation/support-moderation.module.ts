import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { AuthModule } from "../auth/auth.module";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { AdminSupportModerationController } from "./admin-moderation.controller";
import { SupportModerationController } from "./support-moderation.controller";
import { SupportModerationService } from "./support-moderation.service";

@Module({
  imports: [AdminModule, AuthModule, LeaderboardModule],
  controllers: [SupportModerationController, AdminSupportModerationController],
  providers: [SupportModerationService],
  exports: [SupportModerationService],
})
export class SupportModerationModule {}
