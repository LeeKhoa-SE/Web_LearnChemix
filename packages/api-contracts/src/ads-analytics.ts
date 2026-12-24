export type AdSlotCode =
  | "LESSON_LIBRARY_BOTTOM"
  | "EXPERIMENT_LIBRARY_BOTTOM"
  | "GAME_HUB_BOTTOM";
export type AdRevenueType = "DISPLAY_AD" | "CONTENT_SPONSORSHIP" | "OTHER";
export type AdCampaignStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";

export interface ServedAdBannerDto {
  campaignId: string;
  placementId: string;
  slotCode: AdSlotCode;
  sponsorName: string;
  bannerTitle: string;
  bannerSubtitle: string | null;
  targetUrl: string | null;
}

export interface AdPlacementDto {
  id: string;
  slotCode: AdSlotCode;
  name: string;
  description: string | null;
  isEnabled: boolean;
  blockedInActiveStudy: true;
  activeCampaignCount: number;
}

export interface AdCampaignDto {
  id: string;
  placementId: string;
  slotCode: AdSlotCode;
  sponsorName: string;
  revenueType: AdRevenueType;
  bannerTitle: string;
  bannerSubtitle: string | null;
  targetUrl: string | null;
  startDate: string;
  endDate: string;
  cpmVnd: number;
  status: AdCampaignStatus;
  totalImpressions: number;
  totalClicks: number;
  estimatedRevenueVnd: number;
}

export interface RevenueDailyPointDto {
  metricDate: string;
  subscriptionRevenueVnd: number;
  adRevenueVnd: number;
  impressions: number;
  clicks: number;
}

export interface AdminRevenueSummaryDto {
  days: number;
  totalSubscriptionRevenueVnd: number;
  totalAdRevenueVnd: number;
  succeededTransactionsCount: number;
  studentPremiumRevenueVnd: number;
  teacherProRevenueVnd: number;
  dailySeries: RevenueDailyPointDto[];
  placements: AdPlacementDto[];
  campaigns: AdCampaignDto[];
  canManageAdsAndPayments: boolean;
}

export interface AnalyticsDailyPointDto {
  metricDate: string;
  activeUsersCount: number;
  newUsersCount: number;
  lessonsCompletedCount: number;
  gamesCompletedCount: number;
  avgSessionMinutes: number;
  aiRequestsCount: number;
  subscriptionRevenueVnd: number;
  adRevenueVnd: number;
  computedAt: string;
}

export interface AdminAnalyticsSummaryDto {
  days: number;
  lastComputedAt: string | null;
  totals: {
    activeUsersSum: number;
    newUsersSum: number;
    lessonsCompletedSum: number;
    gamesCompletedSum: number;
    aiRequestsSum: number;
    avgSessionMinutes: number;
    subscriptionRevenueVnd: number;
    adRevenueVnd: number;
  };
  dailySeries: AnalyticsDailyPointDto[];
}
