import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ActiveGameSessionSummaryDto,
  ApiSuccessResponse,
  GameAnswerSubmissionResultDto,
  GameHintResponseDto,
  GameLevelListItemDto,
  GameSessionDetailDto,
  GameSessionResultDto,
} from "@learnchemix/api-contracts";
import {
  gameLevelsListQuerySchema,
  submitGameAnswerSchema,
  uuidParamSchema,
  type GameLevelsListQuery,
  type SubmitGameAnswerRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { GamesService } from "./games.service";

@ApiTags("games")
@ApiBearerAuth()
@Controller("games")
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get("levels")
  @ApiOperation({
    summary:
      "Danh sách màn chơi mô phỏng đã xuất bản kèm trạng thái mở khóa, sao và XP tốt nhất",
  })
  async listLevels(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(gameLevelsListQuerySchema))
    query: GameLevelsListQuery,
  ): Promise<ApiSuccessResponse<GameLevelListItemDto[]>> {
    return this.gamesService.listPublishedLevels(user, query);
  }

  @Get("sessions/active")
  @ApiOperation({
    summary:
      "Lấy phiên chơi IN_PROGRESS còn hiệu lực của chính người dùng (hoặc null)",
  })
  async getActiveSession(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ActiveGameSessionSummaryDto | null> {
    return this.gamesService.getActiveSessionSummary(user);
  }

  @Post("levels/:levelId/sessions")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "games:start-session",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Bắt đầu hoặc tiếp tục phiên chơi cho màn đã xuất bản & đã mở khóa (tối đa 1 phiên IN_PROGRESS/user)",
  })
  async startOrResumeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param("levelId", new ZodValidationPipe(uuidParamSchema)) levelId: string,
  ): Promise<GameSessionDetailDto> {
    return this.gamesService.startOrResumeSession(user, levelId);
  }

  @Get("sessions/:sessionId")
  @ApiOperation({
    summary:
      "Chi tiết phiên chơi hiện tại của chủ phiên (tách đáp án & xáo trộn phương án — Bất biến 1)",
  })
  async getSessionDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", new ZodValidationPipe(uuidParamSchema))
    sessionId: string,
  ): Promise<GameSessionDetailDto> {
    return this.gamesService.getSessionDetail(user, sessionId);
  }

  @Post("sessions/:sessionId/answers")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "games:submit-answer",
    limit: 60,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Nộp đáp án/thao tác kéo-thả cho bước hiện tại (idempotent theo requestId, chấm server, tự mở màn kế ở bước cuối)",
  })
  async submitAnswer(
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", new ZodValidationPipe(uuidParamSchema))
    sessionId: string,
    @Body(new ZodValidationPipe(submitGameAnswerSchema))
    body: SubmitGameAnswerRequest,
  ): Promise<GameAnswerSubmissionResultDto> {
    return this.gamesService.submitAnswer(user, sessionId, body);
  }

  @Post("sessions/:sessionId/hints")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "games:hints",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Yêu cầu gợi ý cho bước hiện tại (ghi nhận hints_used tính sao QD-16)",
  })
  async requestHint(
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", new ZodValidationPipe(uuidParamSchema))
    sessionId: string,
  ): Promise<GameHintResponseDto> {
    return this.gamesService.requestHint(user, sessionId);
  }

  @Post("sessions/:sessionId/abandon")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "games:abandon",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Kết thúc sớm phiên chơi đang mở (IN_PROGRESS -> ABANDONED)",
  })
  async abandonSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", new ZodValidationPipe(uuidParamSchema))
    sessionId: string,
  ) {
    return this.gamesService.abandonSession(user, sessionId);
  }

  @Get("sessions/:sessionId/result")
  @ApiOperation({
    summary:
      "Kết quả tổng kết phiên chơi (1-3 sao, XP thực nhận, màn mới mở và xem lại giải thích từng bước)",
  })
  async getSessionResult(
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", new ZodValidationPipe(uuidParamSchema))
    sessionId: string,
  ): Promise<GameSessionResultDto> {
    return this.gamesService.getSessionResult(user, sessionId);
  }
}
