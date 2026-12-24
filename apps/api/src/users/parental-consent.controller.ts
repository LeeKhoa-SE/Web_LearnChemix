import { Body, Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ParentalConsentDto,
  ParentalConsentEligibilityDto,
  ParentalConsentVerifyResponseDto,
} from "@learnchemix/api-contracts";
import {
  requestParentalConsentSchema,
  verifyParentalConsentSchema,
  type RequestParentalConsentRequest,
  type VerifyParentalConsentRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Public } from "../common/decorators/public.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { ParentalConsentService } from "./parental-consent.service";

@ApiTags("parental-consent")
@Controller("parental-consent")
export class ParentalConsentController {
  constructor(private readonly consentService: ParentalConsentService) {}

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Xem trạng thái xác nhận đồng ý của phụ huynh (QD-08)",
  })
  async getMyConsent(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ParentalConsentDto | null> {
    return this.consentService.getMyConsent(user.userId);
  }

  @Post("request")
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "parental-consent:request",
    limit: 3,
    windowSeconds: 3600,
    byUser: true,
  })
  @ApiOperation({
    summary: "Gửi email yêu cầu phụ huynh xác nhận đồng ý (token dùng 1 lần, hạn 72 giờ)",
  })
  async requestConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(requestParentalConsentSchema))
    body: RequestParentalConsentRequest,
  ): Promise<ParentalConsentDto> {
    return this.consentService.requestConsent(user.userId, body);
  }

  @Public()
  @Post("verify")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "parental-consent:verify",
    limit: 10,
    windowSeconds: 900,
  })
  @ApiOperation({
    summary: "Phụ huynh xác nhận đồng ý bằng mã token 1 lần từ email",
  })
  @ApiOkResponse({ description: "Xác nhận đồng ý phụ huynh thành công" })
  async verifyConsent(
    @Body(new ZodValidationPipe(verifyParentalConsentSchema))
    body: VerifyParentalConsentRequest,
  ): Promise<ParentalConsentVerifyResponseDto> {
    return this.consentService.verifyByToken(body.token);
  }

  @Post("revoke")
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "parental-consent:revoke",
    limit: 5,
    windowSeconds: 3600,
    byUser: true,
  })
  @ApiOperation({
    summary: "Rút lại đồng ý của phụ huynh (chặn ngay giao dịch mua mới/gia hạn Premium)",
  })
  async revokeConsent(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ParentalConsentDto> {
    return this.consentService.revokeMyConsent(user.userId);
  }

  @Get("payment-eligibility")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Kiểm tra điều kiện đồng ý phụ huynh trước khi tạo giao dịch Premium (QD-08)",
  })
  async getPaymentEligibility(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ParentalConsentEligibilityDto> {
    return this.consentService.checkPaymentEligibility(user.userId);
  }
}
