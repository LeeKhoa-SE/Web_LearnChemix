import type {
  CheckoutSessionDto,
  FeatureQuotaItemDto,
  LessonResourceCatalogItemDto,
  MyMonetizationSummaryDto,
  PaymentTransactionItemDto,
  SignedDownloadUrlDto,
  SubscriptionPlanDto,
} from "@learnchemix/api-contracts";
import type {
  CreateCheckoutRequest,
  LessonResourcesCatalogQuery,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function fetchSubscriptionPlans(): Promise<
  ApiResult<SubscriptionPlanDto[]>
> {
  return apiRequest<SubscriptionPlanDto[]>("/monetization/plans");
}

export function fetchMyMonetization(
  accessToken: string,
): Promise<ApiResult<MyMonetizationSummaryDto>> {
  return apiRequest<MyMonetizationSummaryDto>("/monetization/me", {
    accessToken,
  });
}

export function fetchMyFeatureQuotas(
  accessToken: string,
): Promise<ApiResult<FeatureQuotaItemDto[]>> {
  return apiRequest<FeatureQuotaItemDto[]>("/monetization/quotas", {
    accessToken,
  });
}

export function fetchMyPaymentTransactions(
  accessToken: string,
  page = 1,
  limit = 10,
): Promise<ApiResult<PaymentTransactionItemDto[]>> {
  return apiRequest<PaymentTransactionItemDto[]>("/monetization/transactions", {
    accessToken,
    query: { page, limit },
  });
}

export function fetchTransactionByRef(
  accessToken: string,
  txnRef: string,
): Promise<ApiResult<PaymentTransactionItemDto>> {
  return apiRequest<PaymentTransactionItemDto>(
    `/monetization/transactions/${encodeURIComponent(txnRef)}`,
    { accessToken },
  );
}

export function createCheckoutSession(
  accessToken: string,
  body: CreateCheckoutRequest,
): Promise<ApiResult<CheckoutSessionDto>> {
  return apiRequest<CheckoutSessionDto>("/monetization/checkout", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchLessonResourcesCatalog(
  accessToken: string,
  query: Partial<LessonResourcesCatalogQuery> = {},
): Promise<ApiResult<LessonResourceCatalogItemDto[]>> {
  return apiRequest<LessonResourceCatalogItemDto[]>("/lessons/resources", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      gradeId: query.gradeId,
      accessTier: query.accessTier,
      audience: query.audience,
      search: query.search,
    },
  });
}

export function requestResourceSignedDownloadUrl(
  accessToken: string,
  resourceId: string,
): Promise<ApiResult<SignedDownloadUrlDto>> {
  return apiRequest<SignedDownloadUrlDto>(
    `/lessons/resources/${resourceId}/signed-url`,
    {
      method: "POST",
      accessToken,
    },
  );
}
