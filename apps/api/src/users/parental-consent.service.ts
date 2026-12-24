import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import type {
  ParentalConsentDto,
  ParentalConsentEligibilityDto,
  ParentalConsentVerifyResponseDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  isUnder16,
  type RequestParentalConsentRequest,
} from "@learnchemix/shared-validation";
import { ParentalConsentStatus } from "@prisma/client";
import { EnvService } from "../config/env.module";
import { PrismaService } from "../database/database.module";
import { EmailService } from "../email/email.module";
import { toParentalConsentDto } from "./users.mapper";

const CONSENT_TOKEN_TTL_MS = 72 * 60 * 60 * 1000; // 72 giờ

export function hashConsentToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

@Injectable()
export class ParentalConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly env: EnvService,
  ) {}

  async getMyConsent(userId: string): Promise<ParentalConsentDto | null> {
    const consent = await this.prisma.parentalConsent.findUnique({
      where: { userId },
    });
    return toParentalConsentDto(consent);
  }

  async requestConsent(
    userId: string,
    input: RequestParentalConsentRequest,
  ): Promise<ParentalConsentDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        dateOfBirth: true,
      },
    });
    if (!user) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy người dùng.",
      });
    }

    if (user.email.toLowerCase() === input.guardianEmail.toLowerCase()) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message:
          "Email phụ huynh/người giám hộ không được trùng với email tài khoản học sinh.",
        details: [
          {
            field: "guardianEmail",
            issue: "Phải là email của phụ huynh hoặc người giám hộ",
          },
        ],
      });
    }

    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = hashConsentToken(rawToken);
    const expiresAt = new Date(Date.now() + CONSENT_TOKEN_TTL_MS);
    const minor = isUnder16(user.dateOfBirth);

    const consent = await this.prisma.parentalConsent.upsert({
      where: { userId },
      update: {
        isMinor: minor,
        guardianEmail: input.guardianEmail,
        tokenHash,
        tokenExpiresAt: expiresAt,
        consentStatus: ParentalConsentStatus.PENDING,
        verifiedAt: null,
        revokedAt: null,
        policyVersion: input.policyVersion,
      },
      create: {
        userId,
        isMinor: minor,
        guardianEmail: input.guardianEmail,
        tokenHash,
        tokenExpiresAt: expiresAt,
        consentStatus: ParentalConsentStatus.PENDING,
        policyVersion: input.policyVersion,
      },
    });

    const verifyUrl = `${this.env.appUrl.replace(/\/+$/, "")}/parental-consent/verify?token=${encodeURIComponent(rawToken)}`;

    // Không gọi mạng ngoài bên trong Prisma transaction (10-backend-nestjs.md)
    await this.emailService.sendParentalConsentRequest({
      userId: user.id,
      studentDisplayName: user.displayName,
      guardianEmail: input.guardianEmail,
      verifyUrl,
      policyVersion: input.policyVersion,
      expiresAtIso: expiresAt.toISOString(),
    });

    const dto = toParentalConsentDto(consent);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không thể khởi tạo yêu cầu đồng ý phụ huynh.",
      });
    }
    return dto;
  }

  /**
   * Xác nhận đồng ý phụ huynh bằng token dùng một lần (chống race bằng UPDATE có điều kiện).
   */
  async verifyByToken(
    rawToken: string,
  ): Promise<ParentalConsentVerifyResponseDto> {
    const tokenHash = hashConsentToken(rawToken);
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.parentalConsent.findFirst({
        where: { tokenHash },
        select: {
          id: true,
          consentStatus: true,
          tokenExpiresAt: true,
          policyVersion: true,
        },
      });

      if (!existing) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Liên kết xác nhận không hợp lệ hoặc đã được sử dụng.",
        });
      }

      if (!existing.tokenExpiresAt || existing.tokenExpiresAt <= now) {
        throw new BadRequestException({
          code: API_ERROR_CODES.SESSION_EXPIRED,
          message:
            "Liên kết xác nhận của phụ huynh đã hết hạn. Vui lòng yêu cầu gửi lại email mới.",
        });
      }

      const result = await tx.parentalConsent.updateMany({
        where: {
          id: existing.id,
          tokenHash,
          consentStatus: ParentalConsentStatus.PENDING,
          tokenExpiresAt: { gt: now },
        },
        data: {
          consentStatus: ParentalConsentStatus.VERIFIED,
          verifiedAt: now,
          revokedAt: null,
          tokenHash: null,
          tokenExpiresAt: null,
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Liên kết xác nhận đã được xử lý trước đó.",
        });
      }

      return {
        policyVersion: existing.policyVersion,
        verifiedAt: now,
      };
    });

    return {
      consentStatus: ParentalConsentStatus.VERIFIED,
      policyVersion: updated.policyVersion,
      verifiedAt: updated.verifiedAt.toISOString(),
      message:
        "Phụ huynh đã xác nhận đồng ý thành công. Học sinh có thể tiếp tục sử dụng các gói nâng cao theo chính sách an toàn của LearnChemix.",
    };
  }

  async revokeMyConsent(userId: string): Promise<ParentalConsentDto> {
    const existing = await this.prisma.parentalConsent.findUnique({
      where: { userId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Tài khoản chưa có bản ghi đồng ý phụ huynh để thu hồi.",
      });
    }

    const updated = await this.prisma.parentalConsent.update({
      where: { userId },
      data: {
        consentStatus: ParentalConsentStatus.REVOKED,
        revokedAt: new Date(),
        tokenHash: null,
        tokenExpiresAt: null,
      },
    });

    const dto = toParentalConsentDto(updated);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không thể thu hồi đồng ý phụ huynh.",
      });
    }
    return dto;
  }

  async checkPaymentEligibility(
    userId: string,
  ): Promise<ParentalConsentEligibilityDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        dateOfBirth: true,
        parentalConsent: {
          select: {
            consentStatus: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy người dùng.",
      });
    }

    const under16 = isUnder16(user.dateOfBirth);
    const consentStatus = user.parentalConsent?.consentStatus ?? null;

    if (!under16) {
      return {
        eligible: true,
        isUnder16: false,
        consentStatus,
        reason: null,
      };
    }

    if (consentStatus === ParentalConsentStatus.VERIFIED) {
      return {
        eligible: true,
        isUnder16: true,
        consentStatus,
        reason: null,
      };
    }

    const reason =
      consentStatus === ParentalConsentStatus.REVOKED
        ? "Phụ huynh đã rút lại đồng ý. Mọi giao dịch mua mới hoặc gia hạn gói Premium đang bị chặn theo QD-08."
        : "Học sinh dưới 16 tuổi cần xác nhận đồng ý của phụ huynh (VERIFIED) trước khi mua hoặc gia hạn gói Premium theo QD-08.";

    return {
      eligible: false,
      isUnder16: true,
      consentStatus,
      reason,
    };
  }

  async assertEligibleForPayment(userId: string): Promise<void> {
    const check = await this.checkPaymentEligibility(userId);
    if (!check.eligible) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message:
          check.reason ??
          "Cần xác nhận đồng ý của phụ huynh trước khi tạo giao dịch thanh toán.",
      });
    }
  }
}
