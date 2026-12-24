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
  ApiSuccessResponse,
  ContentReportItemDto,
  SupportTicketDetailDto,
  SupportTicketMessageDto,
  SupportTicketSummaryDto,
} from "@learnchemix/api-contracts";
import {
  adminHandleReportSchema,
  adminReportsQuerySchema,
  adminTicketsQuerySchema,
  adminUpdateTicketSchema,
  replySupportTicketSchema,
  uuidParamSchema,
  type AdminHandleReportRequest,
  type AdminReportsQuery,
  type AdminTicketsQuery,
  type AdminUpdateTicketRequest,
  type ReplySupportTicketRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { SupportModerationService } from "./support-moderation.service";

@ApiTags("admin-support-moderation")
@ApiBearerAuth()
@RequireAdmin2fa()
@Roles("SUPER_ADMIN", "SUPPORT_AGENT")
@Controller("admin")
export class AdminSupportModerationController {
  constructor(private readonly service: SupportModerationService) {}

  @Get("tickets")
  @ApiOperation({
    summary: "Danh sách ticket hỗ trợ cho SUPER_ADMIN & SUPPORT_AGENT (2FA)",
  })
  async listTickets(
    @Query(new ZodValidationPipe(adminTicketsQuerySchema))
    query: AdminTicketsQuery,
  ): Promise<ApiSuccessResponse<SupportTicketSummaryDto[]>> {
    return this.service.listAdminTickets(query);
  }

  @Get("tickets/:ticketId")
  @ApiOperation({ summary: "Chi tiết hội thoại ticket hỗ trợ (Admin 2FA)" })
  async getTicketDetail(
    @Param("ticketId", new ZodValidationPipe(uuidParamSchema)) ticketId: string,
  ): Promise<SupportTicketDetailDto> {
    return this.service.getAdminTicketDetail(ticketId);
  }

  @Patch("tickets/:ticketId")
  @ApiOperation({
    summary: "Cập nhật trạng thái / phân công ticket hỗ trợ (ghi admin_audit_logs)",
  })
  async updateTicket(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("ticketId", new ZodValidationPipe(uuidParamSchema)) ticketId: string,
    @Body(new ZodValidationPipe(adminUpdateTicketSchema))
    body: AdminUpdateTicketRequest,
    @Req() req: RequestWithId,
  ): Promise<SupportTicketDetailDto> {
    return this.service.updateAdminTicket(admin, ticketId, body, req.ip);
  }

  @Post("tickets/:ticketId/messages")
  @ApiOperation({ summary: "Nhân viên hỗ trợ phản hồi ticket" })
  async replyTicket(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("ticketId", new ZodValidationPipe(uuidParamSchema)) ticketId: string,
    @Body(new ZodValidationPipe(replySupportTicketSchema))
    body: ReplySupportTicketRequest,
  ): Promise<SupportTicketMessageDto> {
    return this.service.replyAdminTicket(admin, ticketId, body);
  }

  @Get("reports")
  @ApiOperation({
    summary:
      "Danh sách báo cáo vi phạm (ưu tiên báo cáo an toàn trẻ em URGENT lên đầu — W16)",
  })
  async listReports(
    @Query(new ZodValidationPipe(adminReportsQuerySchema))
    query: AdminReportsQuery,
  ): Promise<ApiSuccessResponse<ContentReportItemDto[]>> {
    return this.service.listAdminReports(query);
  }

  @Patch("reports/:reportId/handle")
  @ApiOperation({
    summary:
      "Xử lý báo cáo vi phạm (ẩn tin nhắn HIDE_MESSAGE realtime, gỡ thành viên, khóa nhóm, khóa user — bắt buộc lý do & audit log)",
  })
  async handleReport(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("reportId", new ZodValidationPipe(uuidParamSchema)) reportId: string,
    @Body(new ZodValidationPipe(adminHandleReportSchema))
    body: AdminHandleReportRequest,
    @Req() req: RequestWithId,
  ): Promise<ContentReportItemDto> {
    return this.service.handleAdminReport(admin, reportId, body, req.ip);
  }
}
