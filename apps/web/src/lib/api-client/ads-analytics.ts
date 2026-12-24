import type {
  AdCampaignDto,
  AdPlacementDto,
  AdSlotCode,
  AdminAnalyticsSummaryDto,
  AdminRevenueSummaryDto,
  AnalyticsDailyPointDto,
  PaymentTransactionItemDto,
  ServedAdBannerDto,
} from "@learnchemix/api-contracts";
import type {
  AdminConfirmBankQrRequest,
  AdminCreateAdCampaignRequest,
  AdminRefundPaymentRequest,
  AdminUpdateAdCampaignRequest,
  AdminUpdateAdPlacementRequest,
  RecordAdEventRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export interface AdminPaymentTransactionItemDto
  extends PaymentTransactionItemDto {
  userId: string;
  userDisplayName: string;
}

export function fetchServedAdPlacement(
  accessToken: string,
  slotCode: AdSlotCode,
): Promise<ApiResult<ServedAdBannerDto | null>> {
  return apiRequest<ServedAdBannerDto | null>(`/ads/placement/${slotCode}`, {
    accessToken,
  });
}

export function recordAdEvent(
  accessToken: string,
  body: RecordAdEventRequest,
): Promise<ApiResult<{ counted: boolean }>> {
  return apiRequest<{ counted: boolean }>("/ads/events", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchAdminRevenueSummary(
  accessToken: string,
  days = 30,
): Promise<ApiResult<AdminRevenueSummaryDto>> {
  return apiRequest<AdminRevenueSummaryDto>("/admin/revenue/summary", {
    accessToken,
    query: { days },
  });
}

export function updateAdminAdPlacement(
  accessToken: string,
  placementId: string,
  body: AdminUpdateAdPlacementRequest,
): Promise<ApiResult<AdPlacementDto>> {
  return apiRequest<AdPlacementDto>(`/admin/ad-placements/${placementId}`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function createAdminAdCampaign(
  accessToken: string,
  body: AdminCreateAdCampaignRequest,
): Promise<ApiResult<AdCampaignDto>> {
  return apiRequest<AdCampaignDto>("/admin/ad-campaigns", {
    method: "POST",
    accessToken,
    body,
  });
}

export function updateAdminAdCampaign(
  accessToken: string,
  campaignId: string,
  body: AdminUpdateAdCampaignRequest,
): Promise<ApiResult<AdCampaignDto>> {
  return apiRequest<AdCampaignDto>(`/admin/ad-campaigns/${campaignId}`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function fetchAdminAnalyticsSummary(
  accessToken: string,
  days = 30,
): Promise<ApiResult<AdminAnalyticsSummaryDto>> {
  return apiRequest<AdminAnalyticsSummaryDto>("/admin/analytics/summary", {
    accessToken,
    query: { days },
  });
}

export function recomputeAdminAnalyticsToday(
  accessToken: string,
): Promise<ApiResult<AnalyticsDailyPointDto>> {
  return apiRequest<AnalyticsDailyPointDto>("/admin/analytics/recompute", {
    method: "POST",
    accessToken,
  });
}

export function exportAdminAnalyticsCsv(
  accessToken: string,
  days = 30,
): Promise<ApiResult<{ filename: string; csv: string }>> {
  return apiRequest<{ filename: string; csv: string }>(
    "/admin/analytics/export",
    {
      accessToken,
      query: { days },
    },
  );
}

export function fetchAdminPayments(
  accessToken: string,
  page = 1,
  limit = 20,
): Promise<ApiResult<AdminPaymentTransactionItemDto[]>> {
  return apiRequest<AdminPaymentTransactionItemDto[]>("/admin/payments", {
    accessToken,
    query: { page, limit },
  });
}

export function confirmAdminBankQrPayment(
  accessToken: string,
  txId: string,
  body: AdminConfirmBankQrRequest,
): Promise<ApiResult<PaymentTransactionItemDto>> {
  return apiRequest<PaymentTransactionItemDto>(
    `/admin/payments/${txId}/confirm-bank-qr`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function refundAdminPayment(
  accessToken: string,
  txId: string,
  body: AdminRefundPaymentRequest,
): Promise<ApiResult<PaymentTransactionItemDto>> {
  return apiRequest<PaymentTransactionItemDto>(
    `/admin/payments/${txId}/refund`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}
