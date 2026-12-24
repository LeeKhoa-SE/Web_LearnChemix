import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import type { RequestWithId } from "../common/types/request-with-id";
import { ParentalConsentService } from "./parental-consent.service";

/**
 * Guard dùng cho các endpoint tạo giao dịch/gia hạn Premium (GĐ2):
 * Chặn người dưới 16 tuổi chưa có parental_consents.consent_status = 'VERIFIED' hoặc đã 'REVOKED' (QD-08).
 */
@Injectable()
export class ParentalConsentGuard implements CanActivate {
  constructor(private readonly consentService: ParentalConsentService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithId>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Không xác định được người dùng cho kiểm tra đồng ý phụ huynh.",
      });
    }

    await this.consentService.assertEligibleForPayment(user.userId);
    return true;
  }
}
