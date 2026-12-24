import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  ContentReportItemDto,
  SupportTicketDetailDto,
  SupportTicketMessageDto,
  SupportTicketSummaryDto,
} from "@learnchemix/api-contracts";
import {
  createContentReportSchema,
  createSupportTicketSchema,
  paginationQuerySchema,
  replySupportTicketSchema,
  uuidParamSchema,
  type CreateContentReportRequest,
  type CreateSupportTicketRequest,
  type PaginationQuery,
  type ReplySupportTicketRequest,
} from "@learnchemix/shared-validation";
import { AuthIdentityService } from "../auth/auth-identity.service";
import { JwtVerifierService } from "../auth/jwt-verifier.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Public } from "../common/decorators/public.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { SupportModerationService } from "./support-moderation.service";

@ApiTags("support-moderation")
@Controller()
export class SupportModerationController {
  constructor(
    private readonly service: SupportModerationService,
    private readonly jwtVerifier: JwtVerifierService,
    private readonly authIdentity: AuthIdentityService,
  ) {}

  @Public()
  @Post("support/tickets")
  @RateLimit({
    keyPrefix: "support:create-ticket",
    limit: 5,
    windowSeconds: 900,
    byUser: false,
  })
  @ApiOperation({
    summary:
      "Tạo yêu cầu hỗ trợ (W14 — khách ẩn danh hoặc người dùng đã đăng nhập; rate limit 5/15p/IP)",
  })
  async createTicket(
    @Req() req: RequestWithId,
    @Body(new ZodValidationPipe(createSupportTicketSchema))
    body: CreateSupportTicketRequest,
  ): Promise<SupportTicketDetailDto> {
    let resolvedUser: AuthenticatedUser | null = null;
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      if (token) {
        try {
          const claims = await this.jwtVerifier.verifyAccessToken(token);
          resolvedUser = await this.authIdentity.resolveOrProvisionUser(claims);
        } catch {
          resolvedUser = null;
        }
      }
    }
    return this.service.createTicket(resolvedUser, body);
  }

  @ApiBearerAuth()
  @Get("support/tickets/me")
  @ApiOperation({
    summary: "Danh sách yêu cầu hỗ trợ của tài khoản hiện tại",
  })
  async listMyTickets(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQuery,
  ): Promise<ApiSuccessResponse<SupportTicketSummaryDto[]>> {
    return this.service.listMyTickets(user, query);
  }

  @ApiBearerAuth()
  @Get("support/tickets/:ticketId")
  @ApiOperation({
    summary:
      "Xem chi tiết ticket của chính mình (chống IDOR — không cho tra cứu công khai bằng ticket_code)",
  })
  async getMyTicketDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("ticketId", new ZodValidationPipe(uuidParamSchema)) ticketId: string,
  ): Promise<SupportTicketDetailDto> {
    return this.service.getMyTicketDetail(user, ticketId);
  }

  @ApiBearerAuth()
  @Post("support/tickets/:ticketId/messages")
  @RateLimit({
    keyPrefix: "support:reply-ticket",
    limit: 20,
    windowSeconds: 300,
    byUser: true,
  })
  @ApiOperation({ summary: "Người dùng gửi phản hồi tiếp trong ticket của mình" })
  async replyMyTicket(
    @CurrentUser() user: AuthenticatedUser,
    @Param("ticketId", new ZodValidationPipe(uuidParamSchema)) ticketId: string,
    @Body(new ZodValidationPipe(replySupportTicketSchema))
    body: ReplySupportTicketRequest,
  ): Promise<SupportTicketMessageDto> {
    return this.service.replyMyTicket(user, ticketId, body);
  }

  @ApiBearerAuth()
  @Post("reports")
  @RateLimit({
    keyPrefix: "moderation:create-report",
    limit: 10,
    windowSeconds: 900,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Báo cáo vi phạm an toàn học sinh (chat nhóm, nhóm học, bài học, người dùng — tự nâng URGENT khi liên quan an toàn trẻ em)",
  })
  async createReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createContentReportSchema))
    body: CreateContentReportRequest,
  ): Promise<ContentReportItemDto> {
    return this.service.createContentReport(user, body);
  }
}
