import { forwardRef, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CurriculumModule } from "../curriculum/curriculum.module";
import { GamesModule } from "../games/games.module";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { QuizzesModule } from "../quizzes/quizzes.module";
import { TeachersModule } from "../teachers/teachers.module";
import { XpModule } from "../xp/xp.module";
import { ParentalConsentController } from "./parental-consent.controller";
import { ParentalConsentGuard } from "./parental-consent.guard";
import { ParentalConsentService } from "./parental-consent.service";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
  imports: [
    forwardRef(() => AuthModule),
    CurriculumModule,
    XpModule,
    LeaderboardModule,
    GamesModule,
    QuizzesModule,
    TeachersModule,
  ],
  controllers: [UsersController, ParentalConsentController],
  providers: [UsersService, ParentalConsentService, ParentalConsentGuard],
  exports: [UsersService, ParentalConsentService, ParentalConsentGuard],
})
export class UsersModule {}
