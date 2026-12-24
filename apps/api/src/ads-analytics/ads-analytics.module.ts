import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { GamesModule } from "../games/games.module";
import { QuizzesModule } from "../quizzes/quizzes.module";
import { AdminRevenueAnalyticsController } from "./admin-revenue-analytics.controller";
import { AdsAnalyticsService } from "./ads-analytics.service";
import { PublicAdsController } from "./public-ads.controller";

@Module({
  imports: [AdminModule, GamesModule, QuizzesModule],
  controllers: [PublicAdsController, AdminRevenueAnalyticsController],
  providers: [AdsAnalyticsService],
  exports: [AdsAnalyticsService],
})
export class AdsAnalyticsModule {}
