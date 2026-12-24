import { Module } from "@nestjs/common";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { XpModule } from "../xp/xp.module";
import { AdminRolesController } from "./admin-roles.controller";
import { AdminRolesService } from "./admin-roles.service";
import { AdminUsersController } from "./admin-users.controller";
import { AdminUsersService } from "./admin-users.service";
import { AuditLogService } from "./audit-log.service";

@Module({
  imports: [XpModule, LeaderboardModule],
  controllers: [AdminUsersController, AdminRolesController],
  providers: [AuditLogService, AdminUsersService, AdminRolesService],
  exports: [AuditLogService],
})
export class AdminModule {}
