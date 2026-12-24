import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AiChatResponseDto,
  AiConversationMessagesDto,
  AiConversationSummaryDto,
  AiTutorStatusDto,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";
import {
  aiChatRequestSchema,
  aiConversationsQuerySchema,
  uuidParamSchema,
  type AiChatRequest,
  type AiConversationsQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { ActiveGameGuard } from "./active-game.guard";
import { AiTutorService } from "./ai-tutor.service";

@ApiTags("ai-tutor")
@ApiBearerAuth()
@Controller("ai-tutor")
export class AiTutorController {
  constructor(private readonly aiTutorService: AiTutorService) {}

  @Get("status")
  @ApiOperation({
    summary:
      "Kiểm tra trạng thái khóa AI khi chơi (ActiveGameGuard) và hạn mức hỏi AI hôm nay",
  })
  async getStatus(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AiTutorStatusDto> {
    return this.aiTutorService.getStatus(user);
  }

  @Get("conversations")
  @ApiOperation({
    summary: "Danh sách cuộc trò chuyện với Trợ lý Hóa học AI của chính người dùng",
  })
  async listConversations(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(aiConversationsQuerySchema))
    query: AiConversationsQuery,
  ): Promise<ApiSuccessResponse<AiConversationSummaryDto[]>> {
    return this.aiTutorService.listConversations(user, query);
  }

  @Get("conversations/:id/messages")
  @ApiOperation({
    summary:
      "Lịch sử tin nhắn kèm nguồn trích dẫn đã duyệt của một cuộc trò chuyện (chống IDOR)",
  })
  async getConversationMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<AiConversationMessagesDto> {
    return this.aiTutorService.getConversationMessages(user, id);
  }

  @Delete("conversations/:id")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "ai-tutor:delete",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Xóa cuộc trò chuyện AI của chính người dùng" })
  async deleteConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<{ deleted: true; conversationId: string }> {
    return this.aiTutorService.deleteConversation(user, id);
  }

  @Post("chat")
  @HttpCode(HttpStatus.OK)
  @UseGuards(ActiveGameGuard)
  @RateLimit({
    keyPrefix: "ai-tutor:chat",
    limit: 15,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Gửi câu hỏi tới Trợ lý Hóa học AI (7 bước bắt buộc: ActiveGameGuard -> Quota nguyên tử -> Lọc an toàn -> RAG -> LLM -> Lọc đầu ra)",
  })
  async chat(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(aiChatRequestSchema)) body: AiChatRequest,
  ): Promise<AiChatResponseDto> {
    return this.aiTutorService.chat(user, body);
  }
}
