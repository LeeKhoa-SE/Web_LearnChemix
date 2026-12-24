import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ActiveQuizAttemptSummaryDto,
  ApiSuccessResponse,
  BankAvailabilityDto,
  QuizAttemptDetailDto,
  QuizAttemptSummaryDto,
  QuizDetailDto,
  QuizListItemDto,
  QuizQuotasDto,
  QuizSubmitResultDto,
} from "@learnchemix/api-contracts";
import {
  bankAvailabilityQuerySchema,
  createCustomQuizSchema,
  generateRandomQuizSchema,
  myQuizAttemptsQuerySchema,
  quizzesListQuerySchema,
  startQuizAttemptBodySchema,
  submitQuizAttemptSchema,
  updateCustomQuizSchema,
  uuidParamSchema,
  type BankAvailabilityQuery,
  type CreateCustomQuizRequest,
  type GenerateRandomQuizRequest,
  type MyQuizAttemptsQuery,
  type QuizzesListQuery,
  type StartQuizAttemptBody,
  type SubmitQuizAttemptRequest,
  type UpdateCustomQuizRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { QuizzesService } from "./quizzes.service";

@ApiTags("quizzes")
@ApiBearerAuth()
@Controller()
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Get("quizzes/quotas")
  @ApiOperation({
    summary:
      "Lấy hạn mức tạo Quiz tuần/tổng và số lượt nhận XP Quiz trong ngày của chính người dùng",
  })
  async getMyQuotas(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizQuotasDto> {
    return this.quizzesService.getMyQuotas(user);
  }

  @Get("quizzes/bank-availability")
  @RateLimit({
    keyPrefix: "quizzes:availability",
    limit: 60,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Đếm số câu hỏi khả dụng trong ngân hàng theo khối lớp, chuyên đề và mức độ (không lộ nội dung/đáp án)",
  })
  async getBankAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(bankAvailabilityQuerySchema))
    query: BankAvailabilityQuery,
  ): Promise<BankAvailabilityDto> {
    return this.quizzesService.getBankAvailability(user, query);
  }

  @Get("quizzes")
  @ApiOperation({
    summary:
      "Danh sách bộ Quiz phân trang (scope=mine của tôi hoặc scope=public đã duyệt)",
  })
  async listQuizzes(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(quizzesListQuerySchema))
    query: QuizzesListQuery,
  ): Promise<ApiSuccessResponse<QuizListItemDto[]>> {
    return this.quizzesService.listQuizzes(user, query);
  }

  @Get("quizzes/:id")
  @ApiOperation({
    summary:
      "Chi tiết bộ Quiz kèm trạng thái khóa chỉnh sửa (QD-13) và phiên đang làm nếu có",
  })
  async getQuizDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<QuizDetailDto> {
    return this.quizzesService.getQuizDetail(user, id);
  }

  @Post("quizzes/generate")
  @RateLimit({
    keyPrefix: "quizzes:generate",
    limit: 15,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Sinh bộ Quiz ngẫu nhiên từ câu đã duyệt trong ngân hàng (kiểm hạn mức tuần nguyên tử, không lặp câu)",
  })
  async generateRandomQuiz(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(generateRandomQuizSchema))
    body: GenerateRandomQuizRequest,
  ): Promise<QuizDetailDto> {
    return this.quizzesService.generateRandomQuiz(user, body);
  }

  @Post("quizzes/custom")
  @RateLimit({
    keyPrefix: "quizzes:custom-write",
    limit: 15,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Tự soạn bộ Quiz theo ý muốn (0 XP theo QD-19; PUBLIC bắt buộc qua kiểm duyệt IN_REVIEW)",
  })
  async createCustomQuiz(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCustomQuizSchema))
    body: CreateCustomQuizRequest,
  ): Promise<QuizDetailDto> {
    return this.quizzesService.createCustomQuiz(user, body);
  }

  @Patch("quizzes/:id")
  @RateLimit({
    keyPrefix: "quizzes:custom-write",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Chỉnh sửa bộ Quiz tự soạn (bị khóa 409 CONFLICT nếu đã phát sinh lượt làm bài — QD-13)",
  })
  async updateCustomQuiz(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(updateCustomQuizSchema))
    body: UpdateCustomQuizRequest,
  ): Promise<QuizDetailDto> {
    return this.quizzesService.updateCustomQuiz(user, id, body);
  }

  @Post("quizzes/:id/clone")
  @RateLimit({
    keyPrefix: "quizzes:custom-write",
    limit: 15,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Nhân bản bộ Quiz sang bản mới CUSTOM_USER riêng tư để chỉnh sửa khi bản cũ đã khóa (QD-13)",
  })
  async cloneQuiz(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<QuizDetailDto> {
    return this.quizzesService.cloneQuiz(user, id);
  }

  @Delete("quizzes/:id")
  @RateLimit({
    keyPrefix: "quizzes:custom-write",
    limit: 15,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Lưu trữ (ARCHIVE) bộ Quiz của chính người dùng (không mất lịch sử)",
  })
  async archiveQuiz(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<{ archived: true; quizId: string }> {
    return this.quizzesService.archiveQuiz(user, id);
  }

  @Get("quiz-attempts/active")
  @ApiOperation({
    summary:
      "Lấy phiên làm bài Quiz IN_PROGRESS còn hiệu lực của chính người dùng (hoặc null)",
  })
  async getActiveAttempt(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ActiveQuizAttemptSummaryDto | null> {
    return this.quizzesService.getActiveAttempt(user);
  }

  @Get("quiz-attempts/me")
  @ApiOperation({
    summary: "Lịch sử các lượt làm bài Quiz phân trang của chính người dùng",
  })
  async listMyAttempts(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(myQuizAttemptsQuerySchema))
    query: MyQuizAttemptsQuery,
  ): Promise<ApiSuccessResponse<QuizAttemptSummaryDto[]>> {
    return this.quizzesService.listMyAttempts(user, query);
  }

  @Post("quizzes/:id/attempts")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "quizzes:start-attempt",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Bắt đầu hoặc tiếp tục lượt làm bài Quiz (giữ giờ server & expires_at, khóa AI Tutor, không lộ đáp án)",
  })
  async startOrResumeAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(startQuizAttemptBodySchema))
    body?: StartQuizAttemptBody,
  ): Promise<QuizAttemptDetailDto> {
    return this.quizzesService.startOrResumeAttempt(
      user,
      id,
      body?.assignmentId,
    );
  }

  @Get("quiz-attempts/:attemptId")
  @ApiOperation({
    summary:
      "Chi tiết lượt làm bài của chính chủ (chỉ lộ đáp án & giải thích sau khi SUBMITTED — Bất biến 1)",
  })
  async getAttemptDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("attemptId", new ZodValidationPipe(uuidParamSchema))
    attemptId: string,
  ): Promise<QuizAttemptDetailDto> {
    return this.quizzesService.getAttemptDetail(user, attemptId);
  }

  @Post("quiz-attempts/:attemptId/submit")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "quizzes:submit-attempt",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Nộp bài Quiz 1 lần duy nhất — chấm điểm server, cộng XP chống cày (QD-19) và mở khóa AI Tutor",
  })
  async submitAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param("attemptId", new ZodValidationPipe(uuidParamSchema))
    attemptId: string,
    @Body(new ZodValidationPipe(submitQuizAttemptSchema))
    body: SubmitQuizAttemptRequest,
  ): Promise<QuizSubmitResultDto> {
    return this.quizzesService.submitAttempt(user, attemptId, body);
  }

  @Post("quiz-attempts/:attemptId/abandon")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "quizzes:abandon-attempt",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Kết thúc sớm lượt làm bài Quiz để mở khóa Trợ lý AI ngay",
  })
  async abandonAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param("attemptId", new ZodValidationPipe(uuidParamSchema))
    attemptId: string,
  ): Promise<{ abandoned: true; attemptId: string }> {
    return this.quizzesService.abandonAttempt(user, attemptId);
  }
}
