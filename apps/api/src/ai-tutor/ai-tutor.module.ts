import { Module } from "@nestjs/common";
import { GamesModule } from "../games/games.module";
import { QuizzesModule } from "../quizzes/quizzes.module";
import { ActiveGameGuard } from "./active-game.guard";
import { AiRagService } from "./ai-rag.service";
import { AiSafetyService } from "./ai-safety.service";
import { AiTutorController } from "./ai-tutor.controller";
import { AiTutorService } from "./ai-tutor.service";
import { GeminiLlmProvider } from "./gemini-llm.provider";
import { LLM_PROVIDER } from "./llm-provider.interface";

@Module({
  imports: [GamesModule, QuizzesModule],
  controllers: [AiTutorController],
  providers: [
    ActiveGameGuard,
    AiSafetyService,
    AiRagService,
    GeminiLlmProvider,
    {
      provide: LLM_PROVIDER,
      useExisting: GeminiLlmProvider,
    },
    AiTutorService,
  ],
  exports: [ActiveGameGuard, AiTutorService],
})
export class AiTutorModule {}
