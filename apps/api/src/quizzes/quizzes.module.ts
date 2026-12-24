import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { GroupsModule } from "../groups/groups.module";
import { LeaderboardModule } from "../leaderboard/leaderboard.module";
import { XpModule } from "../xp/xp.module";
import { ActiveQuizService } from "./active-quiz.service";
import { AdminQuestionBankController } from "./admin-question-bank.controller";
import { AdminQuestionBankService } from "./admin-question-bank.service";
import {
  DatabaseQuizEntitlementAdapter,
  QUIZ_ENTITLEMENT_PORT,
} from "./quiz-entitlement.port";
import { QuizzesController } from "./quizzes.controller";
import { QuizzesService } from "./quizzes.service";

@Module({
  imports: [AdminModule, GroupsModule, XpModule, LeaderboardModule],
  controllers: [QuizzesController, AdminQuestionBankController],
  providers: [
    ActiveQuizService,
    DatabaseQuizEntitlementAdapter,
    {
      provide: QUIZ_ENTITLEMENT_PORT,
      useExisting: DatabaseQuizEntitlementAdapter,
    },
    QuizzesService,
    AdminQuestionBankService,
  ],
  exports: [ActiveQuizService, QuizzesService],
})
export class QuizzesModule {}
