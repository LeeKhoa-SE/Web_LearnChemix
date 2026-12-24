import {
  BadRequestException,
  Body,
  Controller,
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
  ApiSuccessResponse,
  CheckoutSessionDto,
  FeatureQuotaItemDto,
  MyMonetizationSummaryDto,
  PaymentProvider,
  PaymentTransactionItemDto,
  SubscriptionPlanDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  createCheckoutSchema,
  paginationQuerySchema,
  paymentWebhookPayloadSchema,
  providerTxnRefParamSchema,
  type CreateCheckoutRequest,
  type PaginationQuery,
  type PaymentWebhookPayload,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Public } from "../common/decorators/public.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { ParentalConsentGuard } from "../users/parental-consent.guard";
import {
  MonetizationService,
  type WebhookProcessResultDto,
} from "./monetization.service";

function parseWebhookProviderParam(raw: string): PaymentProvider {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "vnpay") return "VNPAY";
  if (normalized === "momo") return "MOMO";
  if (normalized === "bank-qr" || normalized === "bank_qr" || normalized === "vietqr") {
    return "BANK_QR";
  }
  throw new BadRequestException({
    code: API_ERROR_CODES.VALIDATION_FAILED,
    message: "Cổng thanh toán không được hỗ trợ.",
  });
}

@ApiTags("monetization")
@Controller("monetization")
export class MonetizationController {
  constructor(private readonly monetizationService: MonetizationService) {}

  @Public()
  @Get("plans")
  @ApiOperation({
    summary:
      "Danh sách gói dịch vụ chính thức từ DB (FREE, STUDENT_PREMIUM, TEACHER_PRO — chuẩn QD-21)",
  })
  async listPlans(): Promise<SubscriptionPlanDto[]> {
    return this.monetizationService.listActivePlans();
  }

  @ApiBearerAuth()
  @Get("me")
  @ApiOperation({
    summary: "Gói hiệu lực hiện tại, hạn gói và cờ adFree của người dùng",
  })
  async getMySummary(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MyMonetizationSummaryDto> {
    return this.monetizationService.getMyMonetizationSummary(user.userId);
  }

  @ApiBearerAuth()
  @Get("quotas")
  @ApiOperation({
    summary: "Tình trạng hạn mức sử dụng các tính năng trong bảng feature_usage_quotas",
  })
  async getMyQuotas(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<FeatureQuotaItemDto[]> {
    return this.monetizationService.getMyQuotas(user.userId);
  }

  @ApiBearerAuth()
  @Get("transactions")
  @ApiOperation({
    summary: "Lịch sử giao dịch thanh toán của tài khoản hiện tại",
  })
  async listMyTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(paginationQuerySchema)) query: PaginationQuery,
  ): Promise<ApiSuccessResponse<PaymentTransactionItemDto[]>> {
    return this.monetizationService.listMyTransactions(user.userId, query);
  }

  @ApiBearerAuth()
  @Get("transactions/:txnRef")
  @ApiOperation({
    summary:
      "Tra cứu trạng thái giao dịch từ DB theo mã đối soát (dùng cho trang /pricing/return)",
  })
  async getTransactionByRef(
    @CurrentUser() user: AuthenticatedUser,
    @Param("txnRef", new ZodValidationPipe(providerTxnRefParamSchema)) txnRef: string,
  ): Promise<PaymentTransactionItemDto> {
    return this.monetizationService.getTransactionByRef(user.userId, txnRef);
  }

  @ApiBearerAuth()
  @Post("checkout")
  @UseGuards(ParentalConsentGuard)
  @RateLimit({
    keyPrefix: "monetization:checkout",
    limit: 10,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Tạo phiên thanh toán Sandbox (VNPay/MoMo/VietQR); chặn học sinh <16 tuổi chưa có đồng ý phụ huynh VERIFIED (QD-08)",
  })
  async createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCheckoutSchema))
    body: CreateCheckoutRequest,
  ): Promise<CheckoutSessionDto> {
    return this.monetizationService.createCheckout(user, body);
  }

  @Public()
  @Post("webhooks/:provider")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "monetization:webhook",
    limit: 60,
    windowSeconds: 60,
    byUser: false,
  })
  @ApiOperation({
    summary:
      "Webhook / IPN cổng thanh toán (xác minh HMAC timing-safe, idempotent, khóa giao dịch FOR UPDATE)",
  })
  async handleWebhook(
    @Param("provider") providerParam: string,
    @Body(new ZodValidationPipe(paymentWebhookPayloadSchema))
    body: PaymentWebhookPayload,
  ): Promise<WebhookProcessResultDto> {
    const provider = parseWebhookProviderParam(providerParam);
    return this.monetizationService.handleWebhook(provider, body);
  }
}
