-- CreateEnum
CREATE TYPE "AdSlotCode" AS ENUM ('LESSON_LIBRARY_BOTTOM', 'EXPERIMENT_LIBRARY_BOTTOM', 'GAME_HUB_BOTTOM');

-- CreateEnum
CREATE TYPE "AdRevenueType" AS ENUM ('DISPLAY_AD', 'CONTENT_SPONSORSHIP', 'OTHER');

-- CreateEnum
CREATE TYPE "AdCampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAuditActionCode" ADD VALUE 'UPDATE_AD_PLACEMENT';
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'MANAGE_AD_CAMPAIGN';

-- CreateTable
CREATE TABLE "ad_placements" (
    "id" UUID NOT NULL,
    "slot_code" "AdSlotCode" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(300),
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "blocked_in_active_study" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ad_placements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_campaigns" (
    "id" UUID NOT NULL,
    "placement_id" UUID NOT NULL,
    "sponsor_name" VARCHAR(150) NOT NULL,
    "revenue_type" "AdRevenueType" NOT NULL DEFAULT 'CONTENT_SPONSORSHIP',
    "banner_title" VARCHAR(200) NOT NULL,
    "banner_subtitle" VARCHAR(300),
    "target_url" VARCHAR(500),
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "cpm_vnd" INTEGER NOT NULL DEFAULT 0,
    "status" "AdCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ad_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revenue_daily_metrics" (
    "id" UUID NOT NULL,
    "metric_date" DATE NOT NULL,
    "campaign_id" UUID NOT NULL,
    "placement_id" UUID NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "estimated_revenue_vnd" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "revenue_daily_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_daily_summary" (
    "metric_date" DATE NOT NULL,
    "active_users_count" INTEGER NOT NULL DEFAULT 0,
    "new_users_count" INTEGER NOT NULL DEFAULT 0,
    "lessons_completed_count" INTEGER NOT NULL DEFAULT 0,
    "games_completed_count" INTEGER NOT NULL DEFAULT 0,
    "avg_session_minutes" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "ai_requests_count" INTEGER NOT NULL DEFAULT 0,
    "subscription_revenue_vnd" INTEGER NOT NULL DEFAULT 0,
    "ad_revenue_vnd" INTEGER NOT NULL DEFAULT 0,
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_daily_summary_pkey" PRIMARY KEY ("metric_date")
);

-- CreateIndex
CREATE UNIQUE INDEX "ad_placements_slot_code_key" ON "ad_placements"("slot_code");

-- CreateIndex
CREATE INDEX "ad_campaigns_placement_id_status_start_date_end_date_idx" ON "ad_campaigns"("placement_id", "status", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "revenue_daily_metrics_metric_date_idx" ON "revenue_daily_metrics"("metric_date" DESC);

-- CreateIndex
CREATE INDEX "revenue_daily_metrics_placement_id_metric_date_idx" ON "revenue_daily_metrics"("placement_id", "metric_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "revenue_daily_metrics_metric_date_campaign_id_placement_id_key" ON "revenue_daily_metrics"("metric_date", "campaign_id", "placement_id");

-- AddForeignKey
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "ad_placements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_daily_metrics" ADD CONSTRAINT "revenue_daily_metrics_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "ad_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revenue_daily_metrics" ADD CONSTRAINT "revenue_daily_metrics_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "ad_placements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Manual SQL — Lát 3.3 (QD-23 khóa c?ng qu?ng cáo trong lúc h?c/choi + RLS deny-all d? 58/58 b?ng)
ALTER TABLE "ad_placements" ADD CONSTRAINT "chk_ad_placements_blocked_in_study" CHECK ("blocked_in_active_study" = true);
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "chk_ad_campaigns_dates_cpm" CHECK ("end_date" >= "start_date" AND "cpm_vnd" >= 0);
ALTER TABLE "revenue_daily_metrics" ADD CONSTRAINT "chk_revenue_daily_metrics_non_negative" CHECK ("impressions" >= 0 AND "clicks" >= 0 AND "estimated_revenue_vnd" >= 0);
ALTER TABLE "ad_placements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ad_campaigns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "revenue_daily_metrics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "analytics_daily_summary" ENABLE ROW LEVEL SECURITY;
