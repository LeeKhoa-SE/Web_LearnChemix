import type { AccessTier, LessonResourceType, ResourceAudience } from "./lessons";

export type SubscriptionPlanCode = "FREE" | "STUDENT_PREMIUM" | "TEACHER_PRO";
export type BillingCycle = "MONTHLY" | "YEARLY";
export type SubscriptionStatus =
  | "ACTIVE"
  | "EXPIRED"
  | "CANCELLED"
  | "PENDING_PAYMENT";
export type PaymentProvider = "VNPAY" | "MOMO" | "BANK_QR";
export type PaymentTransactionStatus =
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED"
  | "REFUNDED";
export type QuotaFeatureCode =
  | "RANDOM_QUIZ_WEEKLY"
  | "CUSTOM_QUIZ_TOTAL"
  | "ADVANCED_DOC_DOWNLOAD";

export interface SubscriptionPlanDto {
  id: string;
  code: SubscriptionPlanCode;
  name: string;
  priceMonthlyVnd: number;
  priceYearlyVnd: number;
  yearlyDiscountPercent: number;
  canDownloadAdvancedDocs: boolean;
  canUseHighDifficultyQuiz: boolean;
  adFree: boolean;
  maxRandomQuizzesPerWeek: number;
  maxQuestionsPerRandomQuiz: number;
  maxCustomQuizzesTotal: number;
  maxQuestionsPerCustomQuiz: number;
  dailyAiRequestsLimit: number;
  maxTeacherClasses: number;
}

export interface UserSubscriptionSummaryDto {
  id: string;
  planCode: SubscriptionPlanCode;
  planName: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  startsAt: string;
  expiresAt: string;
  autoRenew: boolean;
}

export interface MyMonetizationSummaryDto {
  effectivePlan: SubscriptionPlanDto;
  activeSubscription: UserSubscriptionSummaryDto | null;
  adFree: boolean;
}

export interface CheckoutSessionDto {
  transactionId: string;
  providerTxnRef: string;
  provider: PaymentProvider;
  planCode: SubscriptionPlanCode;
  billingCycle: BillingCycle;
  amountVnd: number;
  status: PaymentTransactionStatus;
  sandboxMode: true;
  paymentUrl: string | null;
  bankQrInfo: {
    bankBin: string;
    accountNo: string;
    accountName: string;
    transferContent: string;
    amountVnd: number;
    note: string;
  } | null;
  createdAt: string;
}

export interface PaymentTransactionItemDto {
  id: string;
  providerTxnRef: string;
  provider: PaymentProvider;
  planCode: SubscriptionPlanCode;
  planName: string;
  billingCycle: BillingCycle;
  amountVnd: number;
  status: PaymentTransactionStatus;
  paidAt: string | null;
  createdAt: string;
}

export interface FeatureQuotaItemDto {
  featureCode: QuotaFeatureCode;
  periodKey: string;
  usedCount: number;
  limit: number;
}

export interface LessonResourceCatalogItemDto {
  id: string;
  lessonId: string;
  lessonSlug: string;
  lessonTitle: string;
  gradeName: string;
  resourceType: LessonResourceType;
  accessTier: AccessTier;
  audience: ResourceAudience;
  title: string;
  fileSizeBytes: number | null;
  pageCount: number | null;
  downloadCount: number;
  isLockedByPremium: boolean;
  hasDownloadableFile: boolean;
  externalUrl: string | null;
}
