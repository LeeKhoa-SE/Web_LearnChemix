import { Module } from "@nestjs/common";
import { AnalyticsAggregationService } from "./analytics/analytics-aggregation.service";
import { WorkerEnvModule } from "./config/env";
import { ExpireGameSessionsService } from "./games/expire-game-sessions.service";
import { LeaderboardSnapshotService } from "./groups-realtime/leaderboard-snapshot.service";
import { RoomTimeoutMaintenanceService } from "./groups-realtime/room-timeout-maintenance.service";
import { SubscriptionMaintenanceService } from "./monetization/subscription-maintenance.service";
import { ExpireQuizAttemptsService } from "./quizzes/expire-quiz-attempts.service";
import { GradebookExportWorker } from "./teachers/gradebook-export.worker";

@Module({
  imports: [WorkerEnvModule],
  providers: [
    ExpireGameSessionsService,
    ExpireQuizAttemptsService,
    GradebookExportWorker,
    SubscriptionMaintenanceService,
    RoomTimeoutMaintenanceService,
    LeaderboardSnapshotService,
    AnalyticsAggregationService,
  ],
  exports: [
    ExpireGameSessionsService,
    ExpireQuizAttemptsService,
    GradebookExportWorker,
    SubscriptionMaintenanceService,
    RoomTimeoutMaintenanceService,
    LeaderboardSnapshotService,
    AnalyticsAggregationService,
  ],
})
export class WorkerAppModule {}
