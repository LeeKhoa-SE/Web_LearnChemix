import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  PaymentTransactionItemDto,
} from "@learnchemix/api-contracts";
import {
  adminConfirmBankQrSchema,
  adminRefundPaymentSchema,
  paginationQuerySchema,
  uuidParamSchema,
  type AdminConfirmBankQrRequest,
  type AdminRefundPaymentRequest,
  type PaginationQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import {
  MonetizationService,
  type AdminPaymentListItemDto,
} from "./monetization.service";

@ApiTags("admin-payments")
@ApiBearerAuth()
@RequireAdmin2fa()
@Roles("SUPER_ADMIN")
@Controller("admin/payments")
export class AdminPaymentsController {
  constructor(private readonly monetizationService: MonetizationService) {}

  @Get()
  @ApiOperation({
    summary: "Danh sách giao dịch thanh toán cho SUPER_ADMIN (bắt buộc 2FA)",
  })
  async listPayments(
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQuery,
  ): Promise<ApiSuccessResponse<AdminPaymentListItemDto[]>> {
    return this.monetizationService.listAdminPayments(query);
  }

  @Post(":id/confirm-bank-qr")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "SUPER_ADMIN xác nhận đối soát chuyển khoản VietQR thủ công (ghi audit log)",
  })
  async confirmBankQr(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminConfirmBankQrSchema))
    body: AdminConfirmBankQrRequest,
    @Req() req: RequestWithId,
  ): Promise<PaymentTransactionItemDto> {
    return this.monetizationService.confirmBankQrByAdmin(
      actor,
      id,
      body,
      req.ip,
    );
  }

  @Post(":id/refund")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "SUPER_ADMIN hoàn tiền giao dịch (giữ nguyên bản ghi gốc dạng REFUNDED, hủy gói, ghi audit log)",
  })
  async refundPayment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminRefundPaymentSchema))
    body: AdminRefundPaymentRequest,
    @Req() req: RequestWithId,
  ): Promise<PaymentTransactionItemDto> {
    return this.monetizationService.refundPaymentByAdmin(
      actor,
      id,
      body,
      req.ip,
    );
  }
}
