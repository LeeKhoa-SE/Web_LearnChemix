import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AdminBankQuestionDto,
  AdminPendingPublicQuizDto,
  AdminUpdateBankQuestionResultDto,
  ApiSuccessResponse,
  QuizStatus,
  QuizVisibility,
} from "@learnchemix/api-contracts";
import {
  adminApproveBankQuestionSchema,
  adminCreateBankQuestionSchema,
  adminModeratePublicQuizSchema,
  adminQuestionBankQuerySchema,
  adminUpdateBankQuestionSchema,
  paginationQuerySchema,
  uuidParamSchema,
  type AdminApproveBankQuestionRequest,
  type AdminCreateBankQuestionRequest,
  type AdminModeratePublicQuizRequest,
  type AdminQuestionBankQuery,
  type AdminUpdateBankQuestionRequest,
  type PaginationQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdminQuestionBankService } from "./admin-question-bank.service";

@ApiTags("admin-question-bank")
@ApiBearerAuth()
@RequireAdmin2fa()
@Controller("admin")
export class AdminQuestionBankController {
  constructor(private readonly service: AdminQuestionBankService) {}

  @Get("question-bank")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary:
      "Danh sách câu hỏi ngân hàng phân trang (2FA; SUPPORT_AGENT chỉ xem)",
  })
  async listBankQuestions(
    @Query(new ZodValidationPipe(adminQuestionBankQuerySchema))
    query: AdminQuestionBankQuery,
  ): Promise<ApiSuccessResponse<AdminBankQuestionDto[]>> {
    return this.service.listBankQuestions(query);
  }

  @Get("question-bank/:id")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary: "Chi tiết một câu hỏi trong ngân hàng kèm số lượt làm đã phát sinh",
  })
  async getBankQuestionDetail(
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<AdminBankQuestionDto> {
    return this.service.getBankQuestionDetail(id);
  }

  @Post("question-bank")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:question-bank:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Thêm câu hỏi mới vào ngân hàng (mặc định is_approved=false chờ duyệt chuyên môn)",
  })
  async createBankQuestion(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminCreateBankQuestionSchema))
    body: AdminCreateBankQuestionRequest,
  ): Promise<AdminBankQuestionDto> {
    return this.service.createBankQuestion(actor, body);
  }

  @Patch("question-bank/:id")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:question-bank:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Cập nhật câu hỏi ngân hàng — tự động Supersede tạo bản mới nối superseded_by_id nếu đã có lượt làm (QD-13)",
  })
  async updateBankQuestion(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminUpdateBankQuestionSchema))
    body: AdminUpdateBankQuestionRequest,
    @Req() req: RequestWithId,
  ): Promise<AdminUpdateBankQuestionResultDto> {
    return this.service.updateBankQuestion(actor, id, body, req.ip ?? null);
  }

  @Patch("question-bank/:id/approve")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:question-bank:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Duyệt hoặc hủy duyệt câu hỏi ngân hàng (ghi admin_audit_logs)",
  })
  async approveBankQuestion(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminApproveBankQuestionSchema))
    body: AdminApproveBankQuestionRequest,
    @Req() req: RequestWithId,
  ): Promise<AdminBankQuestionDto> {
    return this.service.approveBankQuestion(actor, id, body, req.ip ?? null);
  }

  @Patch("question-bank/:id/deactivate")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:question-bank:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Ngừng sử dụng câu hỏi (is_active=false, giữ lịch sử lượt làm — ghi admin_audit_logs)",
  })
  async deactivateBankQuestion(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Req() req: RequestWithId,
  ): Promise<AdminBankQuestionDto> {
    return this.service.deactivateBankQuestion(actor, id, req.ip ?? null);
  }

  @Get("quizzes/pending")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary:
      "Danh sách bộ Quiz công khai (PUBLIC) do người dùng soạn đang chờ kiểm duyệt IN_REVIEW",
  })
  async listPendingPublicQuizzes(
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: PaginationQuery,
  ): Promise<ApiSuccessResponse<AdminPendingPublicQuizDto[]>> {
    return this.service.listPendingPublicQuizzes(query);
  }

  @Patch("quizzes/:id/moderate")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:question-bank:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Kiểm duyệt bộ Quiz PUBLIC (APPROVE -> PUBLISHED / REJECT -> DRAFT PRIVATE + ghi audit log)",
  })
  async moderatePublicQuiz(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminModeratePublicQuizSchema))
    body: AdminModeratePublicQuizRequest,
    @Req() req: RequestWithId,
  ): Promise<{ quizId: string; status: QuizStatus; visibility: QuizVisibility }> {
    return this.service.moderatePublicQuiz(actor, id, body, req.ip ?? null);
  }
}
