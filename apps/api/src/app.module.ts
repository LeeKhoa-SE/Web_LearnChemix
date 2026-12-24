import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AdminModule } from "./admin/admin.module";
import { AdsAnalyticsModule } from "./ads-analytics/ads-analytics.module";
import { AiTutorModule } from "./ai-tutor/ai-tutor.module";
import { AuthModule } from "./auth/auth.module";
import { JwtAuthGuard } from "./auth/jwt-auth.guard";
import { Admin2faGuard } from "./common/guards/admin-2fa.guard";
import { RateLimitGuard } from "./common/guards/rate-limit.guard";
import { ResourceOwnerGuard } from "./common/guards/resource-owner.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { VerifiedTeacherGuard } from "./common/guards/verified-teacher.guard";
import { EnvModule } from "./config/env.module";
import { ContentManagementModule } from "./content-management/content-management.module";
import { CurriculumModule } from "./curriculum/curriculum.module";
import { DatabaseModule } from "./database/database.module";
import { EmailModule } from "./email/email.module";
import { ExperimentsModule } from "./experiments/experiments.module";
import { GamesModule } from "./games/games.module";
import { GroupsModule } from "./groups/groups.module";
import { GroupsRealtimeModule } from "./groups-realtime/groups-realtime.module";
import { HealthModule } from "./health/health.module";
import { LeaderboardModule } from "./leaderboard/leaderboard.module";
import { LessonsModule } from "./lessons/lessons.module";
import { MonetizationModule } from "./monetization/monetization.module";
import { PublicSupportModule } from "./public-support/public-support.module";
import { QuizzesModule } from "./quizzes/quizzes.module";
import { RedisModule } from "./redis/redis.module";
import { StorageModule } from "./storage/storage.module";
import { SupportModerationModule } from "./support-moderation/support-moderation.module";
import { TeachersModule } from "./teachers/teachers.module";
import { UsersModule } from "./users/users.module";
import { XpModule } from "./xp/xp.module";

@Module({
  imports: [
    EnvModule,
    DatabaseModule,
    RedisModule,
    StorageModule,
    EmailModule,
    HealthModule,
    CurriculumModule,
    LeaderboardModule,
    XpModule,
    UsersModule,
    AuthModule,
    TeachersModule,
    GroupsModule,
    GroupsRealtimeModule,
    AdminModule,
    LessonsModule,
    MonetizationModule,
    ExperimentsModule,
    GamesModule,
    QuizzesModule,
    AiTutorModule,
    ContentManagementModule,
    PublicSupportModule,
    SupportModerationModule,
    AdsAnalyticsModule,
  ],
  providers: [
    // Thứ tự chuẩn 10-backend-nestjs.md: JwtAuth -> Admin2FA -> Roles -> Owner -> VerifiedTeacher -> RateLimit
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: Admin2faGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ResourceOwnerGuard },
    { provide: APP_GUARD, useClass: VerifiedTeacherGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
})
export class AppModule {}
