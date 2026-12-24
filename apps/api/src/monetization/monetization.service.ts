import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  CheckoutSessionDto,
  FeatureQuotaItemDto,
  MyMonetizationSummaryDto,
  PaymentProvider as ContractPaymentProvider,
  PaymentTransactionItemDto,
  SubscriptionPlanDto,
  UserSubscriptionSummaryDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  computeExtendedSubscriptionWindow,
  getVietnamIsoWeekInfo,
  sanitizeWebhookPayloadForStorage,
  type AdminConfirmBankQrRequest,
  type AdminRefundPaymentRequest,
  type CreateCheckoutRequest,
  type PaginationQuery,
  type PaymentWebhookPayload,
} from "@learnchemix/shared-validation";
import {
  AdminAuditActionCode,
  BillingCycle,
  PaymentProvider,
  PaymentTransactionStatus,
  Prisma,
  QuotaFeatureCode,
  SubscriptionPlan,
  SubscriptionPlanCode,
  SubscriptionStatus,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { EnvService } from "../config/env.module";
import { PrismaService } from "../database/database.module";
import {
  PAYMENT_GATEWAY_PORT,
  type PaymentGatewayPort,
} from "./payment-gateway.port";
import { QuotasService } from "./quotas.service";

interface LockedPaymentRow {
  id: string;
  user_id: string;
  subscription_id: string;
  provider: PaymentProvider;
  provider_txn_ref: string;
  amount_vnd: number;
  status: PaymentTransactionStatus;
}

export interface WebhookProcessResultDto {
  processed: boolean;
  idempotent: boolean;
  providerTxnRef: string;
  status: PaymentTransactionStatus;
  expiresAt?: string;
}

export interface AdminPaymentListItemDto extends PaymentTransactionItemDto {
  userId: string;
  userDisplayName: string;
}

function toSubscriptionPlanDto(plan: SubscriptionPlan): SubscriptionPlanDto {
  const fullYear = plan.priceMonthlyVnd * 12;
  const yearlyDiscountPercent =
    fullYear > 0
      ? Math.max(0, Math.round(((fullYear - plan.priceYearlyVnd) / fullYear) * 100))
      : 0;

  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    priceMonthlyVnd: plan.priceMonthlyVnd,
    priceYearlyVnd: plan.priceYearlyVnd,
    yearlyDiscountPercent,
    canDownloadAdvancedDocs: plan.canDownloadAdvancedDocs,
    canUseHighDifficultyQuiz: plan.canUseHighDifficultyQuiz,
    adFree: plan.adFree,
    maxRandomQuizzesPerWeek: plan.maxRandomQuizzesPerWeek,
    maxQuestionsPerRandomQuiz: plan.maxQuestionsPerRandomQuiz,
    maxCustomQuizzesTotal: plan.maxCustomQuizzesTotal,
    maxQuestionsPerCustomQuiz: plan.maxQuestionsPerCustomQuiz,
    dailyAiRequestsLimit: plan.dailyAiRequestsLimit,
    maxTeacherClasses: plan.maxTeacherClasses,
  };
}

@Injectable()
export class MonetizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
    private readonly quotasService: QuotasService,
    private readonly auditLogService: AuditLogService,
    @Inject(PAYMENT_GATEWAY_PORT)
    private readonly paymentGateway: PaymentGatewayPort,
  ) {}

  async listActivePlans(): Promise<SubscriptionPlanDto[]> {
    const plans = await this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { priceMonthlyVnd: "asc" },
    });
    return plans.map(toSubscriptionPlanDto);
  }

  /**
   * Trả gói hiệu lực hiện tại của user từ DB (`user_subscriptions` ACTIVE & còn hạn),
   * fallback về gói FREE trong `subscription_plans`.
   */
  async getEffectivePlanForUser(userId: string): Promise<{
    plan: SubscriptionPlan;
    activeSubscription: UserSubscriptionSummaryDto | null;
  }> {
    const now = new Date();
    const activeSub = await this.prisma.userSubscription.findFirst({
      where: {
        userId,
        status: SubscriptionStatus.ACTIVE,
        expiresAt: { gt: now },
      },
      include: { plan: true },
      orderBy: { expiresAt: "desc" },
    });

    if (activeSub) {
      return {
        plan: activeSub.plan,
        activeSubscription: {
          id: activeSub.id,
          planCode: activeSub.plan.code,
          planName: activeSub.plan.name,
          billingCycle: activeSub.billingCycle,
          status: activeSub.status,
          startsAt: activeSub.startsAt.toISOString(),
          expiresAt: activeSub.expiresAt.toISOString(),
          autoRenew: activeSub.autoRenew,
        },
      };
    }

    const freePlan = await this.prisma.subscriptionPlan.findUnique({
      where: { code: SubscriptionPlanCode.FREE },
    });

    if (!freePlan) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Chưa khởi tạo dữ liệu gói FREE trong hệ thống.",
      });
    }

    return {
      plan: freePlan,
      activeSubscription: null,
    };
  }

  async getMyMonetizationSummary(
    userId: string,
  ): Promise<MyMonetizationSummaryDto> {
    const { plan, activeSubscription } =
      await this.getEffectivePlanForUser(userId);
    const effectivePlan = toSubscriptionPlanDto(plan);
    return {
      effectivePlan,
      activeSubscription,
      adFree: effectivePlan.adFree,
    };
  }

  async getMyQuotas(userId: string): Promise<FeatureQuotaItemDto[]> {
    const { plan } = await this.getEffectivePlanForUser(userId);
    const { periodKey } = getVietnamIsoWeekInfo(new Date());

    const [randomUsed, customUsed, docDownloads] = await Promise.all([
      this.quotasService.getQuotaCount({
        userId,
        featureCode: QuotaFeatureCode.RANDOM_QUIZ_WEEKLY,
        periodKey,
      }),
      this.quotasService.getQuotaCount({
        userId,
        featureCode: QuotaFeatureCode.CUSTOM_QUIZ_TOTAL,
        periodKey: "ALL_TIME",
      }),
      this.quotasService.getQuotaCount({
        userId,
        featureCode: QuotaFeatureCode.ADVANCED_DOC_DOWNLOAD,
        periodKey,
      }),
    ]);

    return [
      {
        featureCode: "RANDOM_QUIZ_WEEKLY",
        periodKey,
        usedCount: randomUsed,
        limit: plan.maxRandomQuizzesPerWeek,
      },
      {
        featureCode: "CUSTOM_QUIZ_TOTAL",
        periodKey: "ALL_TIME",
        usedCount: customUsed,
        limit: plan.maxCustomQuizzesTotal,
      },
      {
        featureCode: "ADVANCED_DOC_DOWNLOAD",
        periodKey,
        usedCount: docDownloads,
        limit: plan.canDownloadAdvancedDocs ? -1 : 0,
      },
    ];
  }

  async listMyTransactions(
    userId: string,
    query: PaginationQuery,
  ): Promise<ApiSuccessResponse<PaymentTransactionItemDto[]>> {
    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.paymentTransaction.count({ where: { userId } }),
      this.prisma.paymentTransaction.findMany({
        where: { userId },
        include: {
          subscription: {
            include: { plan: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        providerTxnRef: row.providerTxnRef,
        provider: row.provider,
        planCode: row.subscription.plan.code,
        planName: row.subscription.plan.name,
        billingCycle: row.subscription.billingCycle,
        amountVnd: row.amountVnd,
        status: row.status,
        paidAt: row.paidAt ? row.paidAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  /**
   * Trang return thanh toán chỉ gọi endpoint này đọc trạng thái thật từ DB (chống IDOR).
   */
  async getTransactionByRef(
    userId: string,
    providerTxnRef: string,
  ): Promise<PaymentTransactionItemDto> {
    const tx = await this.prisma.paymentTransaction.findUnique({
      where: { providerTxnRef },
      include: {
        subscription: { include: { plan: true } },
      },
    });

    if (!tx) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy giao dịch thanh toán.",
      });
    }

    if (tx.userId !== userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền xem giao dịch của tài khoản khác.",
      });
    }

    return {
      id: tx.id,
      providerTxnRef: tx.providerTxnRef,
      provider: tx.provider,
      planCode: tx.subscription.plan.code,
      planName: tx.subscription.plan.name,
      billingCycle: tx.subscription.billingCycle,
      amountVnd: tx.amountVnd,
      status: tx.status,
      paidAt: tx.paidAt ? tx.paidAt.toISOString() : null,
      createdAt: tx.createdAt.toISOString(),
    };
  }

  /**
   * Khởi tạo phiên thanh toán Sandbox.
   * - Đã qua ParentalConsentGuard (chặn <16 chưa có sự đồng ý VERIFIED — QD-08).
   * - Giá lấy 100% từ bảng `subscription_plans`, không bao giờ nhận từ client.
   * - `autoRenew` luôn là `false` (gia hạn thủ công theo QD-21).
   */
  async createCheckout(
    user: AuthenticatedUser,
    body: CreateCheckoutRequest,
  ): Promise<CheckoutSessionDto> {
    if (body.planCode === "TEACHER_PRO") {
      const isVerifiedTeacher =
        user.roles.includes("TEACHER") &&
        user.teacherVerificationStatus === "VERIFIED";
      if (!isVerifiedTeacher) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message:
            "Gói Giáo viên Pro chỉ dành cho tài khoản Giáo viên đã được xác minh (VERIFIED).",
        });
      }
    }

    const plan = await this.prisma.subscriptionPlan.findFirst({
      where: {
        code: body.planCode as SubscriptionPlanCode,
        isActive: true,
      },
    });

    if (!plan) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Gói dịch vụ không tồn tại hoặc đang tạm ngưng.",
      });
    }

    const billingCycle = body.billingCycle as BillingCycle;
    const amountVnd =
      billingCycle === BillingCycle.YEARLY
        ? plan.priceYearlyVnd
        : plan.priceMonthlyVnd;

    if (amountVnd <= 0) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Không thể tạo giao dịch cho gói miễn phí.",
      });
    }

    const provider = body.provider as PaymentProvider;
    const providerTxnRef = `LC-${provider}-${Date.now()}-${randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    const now = new Date();
    const { startsAt, expiresAt } = computeExtendedSubscriptionWindow({
      now,
      billingCycle: body.billingCycle,
      currentExpiresAt: null,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const subscription = await tx.userSubscription.create({
        data: {
          userId: user.userId,
          planId: plan.id,
          billingCycle,
          status: SubscriptionStatus.PENDING_PAYMENT,
          startsAt,
          expiresAt,
          autoRenew: false,
        },
      });

      const transaction = await tx.paymentTransaction.create({
        data: {
          userId: user.userId,
          subscriptionId: subscription.id,
          provider,
          providerTxnRef,
          amountVnd,
          status: PaymentTransactionStatus.PENDING,
        },
      });

      return transaction;
    });

    const returnUrl = `${this.env.appUrl.replace(/\/+$/, "")}/pricing/return?txnRef=${encodeURIComponent(
      providerTxnRef,
    )}`;
    const intent = this.paymentGateway.createPaymentIntent({
      provider: body.provider,
      providerTxnRef,
      amountVnd,
      orderInfo: `LearnChemix ${plan.code} ${billingCycle}`,
      returnUrl,
    });

    return {
      transactionId: created.id,
      providerTxnRef: created.providerTxnRef,
      provider: body.provider,
      planCode: body.planCode,
      billingCycle: body.billingCycle,
      amountVnd: created.amountVnd,
      status: created.status,
      sandboxMode: true,
      paymentUrl: intent.paymentUrl,
      bankQrInfo: intent.bankQrInfo,
      createdAt: created.createdAt.toISOString(),
    };
  }

  /**
   * Xử lý Webhook / IPN từ cổng thanh toán Sandbox (VNPay / MoMo / VietQR).
   * - Xác minh HMAC timing-safe trước khi chạm DB.
   * - Khóa hàng `payment_transactions FOR UPDATE` đảm bảo idempotency tuyệt đối khi webhook gửi lặp.
   * - Đối chiếu `amountVnd` khớp 100% giá trong DB.
   */
  async handleWebhook(
    provider: ContractPaymentProvider,
    body: PaymentWebhookPayload,
  ): Promise<WebhookProcessResultDto> {
    const signatureOk = this.paymentGateway.verifyWebhookSignature({
      provider,
      providerTxnRef: body.providerTxnRef,
      amountVnd: body.amountVnd,
      status: body.status,
      signature: body.signature,
    });

    if (!signatureOk) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chữ ký webhook thanh toán không hợp lệ.",
      });
    }

    const sanitizedPayload = sanitizeWebhookPayloadForStorage(
      body as unknown as Record<string, unknown>,
    ) as Prisma.InputJsonValue;

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedPaymentRow[]>`
        SELECT id, user_id, subscription_id, provider, provider_txn_ref, amount_vnd, status
        FROM payment_transactions
        WHERE provider_txn_ref = ${body.providerTxnRef}
          AND provider = ${provider}::"PaymentProvider"
        FOR UPDATE
      `;

      const row = locked[0];
      if (!row) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy giao dịch tương ứng với mã đối soát webhook.",
        });
      }

      if (row.status === PaymentTransactionStatus.SUCCEEDED) {
        return {
          processed: true,
          idempotent: true,
          providerTxnRef: row.provider_txn_ref,
          status: row.status,
        };
      }

      if (
        row.status === PaymentTransactionStatus.FAILED ||
        row.status === PaymentTransactionStatus.REFUNDED
      ) {
        return {
          processed: false,
          idempotent: true,
          providerTxnRef: row.provider_txn_ref,
          status: row.status,
        };
      }

      if (body.amountVnd !== row.amount_vnd) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message:
            "Số tiền webhook không khớp với số tiền giao dịch trên hệ thống.",
        });
      }

      if (body.status === "FAILED") {
        await tx.paymentTransaction.update({
          where: { id: row.id },
          data: {
            status: PaymentTransactionStatus.FAILED,
            rawWebhookPayload: sanitizedPayload,
          },
        });
        await tx.userSubscription.update({
          where: { id: row.subscription_id },
          data: {
            status: SubscriptionStatus.CANCELLED,
            cancelledAt: new Date(),
          },
        });

        return {
          processed: true,
          idempotent: false,
          providerTxnRef: row.provider_txn_ref,
          status: PaymentTransactionStatus.FAILED,
        };
      }

      const activated = await this.activateSubscriptionForTransactionTx(tx, {
        transactionId: row.id,
        userId: row.user_id,
        subscriptionId: row.subscription_id,
        rawPayload: sanitizedPayload,
      });

      return {
        processed: true,
        idempotent: false,
        providerTxnRef: row.provider_txn_ref,
        status: PaymentTransactionStatus.SUCCEEDED,
        expiresAt: activated.expiresAt.toISOString(),
      };
    });
  }

  async listAdminPayments(
    query: PaginationQuery,
  ): Promise<ApiSuccessResponse<AdminPaymentListItemDto[]>> {
    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.paymentTransaction.count(),
      this.prisma.paymentTransaction.findMany({
        include: {
          user: { select: { displayName: true } },
          subscription: { include: { plan: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        userDisplayName: row.user.displayName,
        providerTxnRef: row.providerTxnRef,
        provider: row.provider,
        planCode: row.subscription.plan.code,
        planName: row.subscription.plan.name,
        billingCycle: row.subscription.billingCycle,
        amountVnd: row.amountVnd,
        status: row.status,
        paidAt: row.paidAt ? row.paidAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async confirmBankQrByAdmin(
    actor: AuthenticatedUser,
    transactionId: string,
    body: AdminConfirmBankQrRequest,
    ipAddress?: string,
  ): Promise<PaymentTransactionItemDto> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedPaymentRow[]>`
        SELECT id, user_id, subscription_id, provider, provider_txn_ref, amount_vnd, status
        FROM payment_transactions
        WHERE id = ${transactionId}::uuid
        FOR UPDATE
      `;
      const row = locked[0];
      if (!row) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy giao dịch chuyển khoản.",
        });
      }
      if (row.provider !== PaymentProvider.BANK_QR) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Chỉ giao dịch VietQR (BANK_QR) mới được xác nhận thủ công.",
        });
      }
      if (row.status !== PaymentTransactionStatus.PENDING) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: `Giao dịch hiện ở trạng thái ${row.status}, không thể xác nhận lại.`,
        });
      }

      const activated = await this.activateSubscriptionForTransactionTx(tx, {
        transactionId: row.id,
        userId: row.user_id,
        subscriptionId: row.subscription_id,
        rawPayload: {
          confirmedManuallyByAdmin: true,
          bankReferenceNote: body.bankReferenceNote,
        } as Prisma.InputJsonValue,
      });

      await this.auditLogService.record(
        {
          adminUserId: actor.userId,
          actionCode: AdminAuditActionCode.CONFIRM_BANK_QR_PAYMENT,
          entityType: "payment_transactions",
          entityId: row.id,
          beforeSnapshot: {
            status: row.status,
            amountVnd: row.amount_vnd,
            providerTxnRef: row.provider_txn_ref,
          },
          afterSnapshot: {
            status: PaymentTransactionStatus.SUCCEEDED,
            subscriptionId: row.subscription_id,
            expiresAt: activated.expiresAt.toISOString(),
            bankReferenceNote: body.bankReferenceNote,
          },
          ipAddress,
        },
        tx,
      );
    });

    const updated = await this.prisma.paymentTransaction.findUniqueOrThrow({
      where: { id: transactionId },
      include: { subscription: { include: { plan: true } } },
    });

    return {
      id: updated.id,
      providerTxnRef: updated.providerTxnRef,
      provider: updated.provider,
      planCode: updated.subscription.plan.code,
      planName: updated.subscription.plan.name,
      billingCycle: updated.subscription.billingCycle,
      amountVnd: updated.amountVnd,
      status: updated.status,
      paidAt: updated.paidAt ? updated.paidAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async refundPaymentByAdmin(
    actor: AuthenticatedUser,
    transactionId: string,
    body: AdminRefundPaymentRequest,
    ipAddress?: string,
  ): Promise<PaymentTransactionItemDto> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<LockedPaymentRow[]>`
        SELECT id, user_id, subscription_id, provider, provider_txn_ref, amount_vnd, status
        FROM payment_transactions
        WHERE id = ${transactionId}::uuid
        FOR UPDATE
      `;
      const row = locked[0];
      if (!row) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy giao dịch để hoàn tiền.",
        });
      }
      if (row.status !== PaymentTransactionStatus.SUCCEEDED) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: `Chỉ giao dịch ở trạng thái SUCCEEDED mới có thể hoàn tiền (hiện tại: ${row.status}).`,
        });
      }

      const now = new Date();
      await tx.paymentTransaction.update({
        where: { id: row.id },
        data: { status: PaymentTransactionStatus.REFUNDED },
      });

      await tx.userSubscription.update({
        where: { id: row.subscription_id },
        data: {
          status: SubscriptionStatus.CANCELLED,
          cancelledAt: now,
        },
      });

      await this.auditLogService.record(
        {
          adminUserId: actor.userId,
          actionCode: AdminAuditActionCode.REFUND_PAYMENT,
          entityType: "payment_transactions",
          entityId: row.id,
          beforeSnapshot: {
            status: row.status,
            amountVnd: row.amount_vnd,
            providerTxnRef: row.provider_txn_ref,
          },
          afterSnapshot: {
            status: PaymentTransactionStatus.REFUNDED,
            subscriptionStatus: SubscriptionStatus.CANCELLED,
            reason: body.reason,
          },
          ipAddress,
        },
        tx,
      );
    });

    const updated = await this.prisma.paymentTransaction.findUniqueOrThrow({
      where: { id: transactionId },
      include: { subscription: { include: { plan: true } } },
    });

    return {
      id: updated.id,
      providerTxnRef: updated.providerTxnRef,
      provider: updated.provider,
      planCode: updated.subscription.plan.code,
      planName: updated.subscription.plan.name,
      billingCycle: updated.subscription.billingCycle,
      amountVnd: updated.amountVnd,
      status: updated.status,
      paidAt: updated.paidAt ? updated.paidAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  private async activateSubscriptionForTransactionTx(
    tx: Prisma.TransactionClient,
    params: {
      transactionId: string;
      userId: string;
      subscriptionId: string;
      rawPayload: Prisma.InputJsonValue;
    },
  ): Promise<{ startsAt: Date; expiresAt: Date }> {
    // Khóa dòng user để tuần tự hóa kích hoạt gói & nối tiếp expires_at chính xác
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${params.userId}::uuid FOR UPDATE`;

    const now = new Date();
    const targetSub = await tx.userSubscription.findUniqueOrThrow({
      where: { id: params.subscriptionId },
    });

    const existingActive = await tx.userSubscription.findFirst({
      where: {
        userId: params.userId,
        status: SubscriptionStatus.ACTIVE,
        id: { not: params.subscriptionId },
      },
      orderBy: { expiresAt: "desc" },
    });

    const currentExpiresAt =
      existingActive && existingActive.expiresAt.getTime() > now.getTime()
        ? existingActive.expiresAt
        : null;

    const { startsAt, expiresAt } = computeExtendedSubscriptionWindow({
      now,
      billingCycle: targetSub.billingCycle,
      currentExpiresAt,
    });

    if (existingActive) {
      await tx.userSubscription.updateMany({
        where: {
          userId: params.userId,
          status: SubscriptionStatus.ACTIVE,
          id: { not: params.subscriptionId },
        },
        data: { status: SubscriptionStatus.EXPIRED },
      });
    }

    await tx.userSubscription.update({
      where: { id: params.subscriptionId },
      data: {
        status: SubscriptionStatus.ACTIVE,
        startsAt,
        expiresAt,
        autoRenew: false,
      },
    });

    await tx.paymentTransaction.update({
      where: { id: params.transactionId },
      data: {
        status: PaymentTransactionStatus.SUCCEEDED,
        paidAt: now,
        rawWebhookPayload: params.rawPayload,
      },
    });

    return { startsAt, expiresAt };
  }
}
