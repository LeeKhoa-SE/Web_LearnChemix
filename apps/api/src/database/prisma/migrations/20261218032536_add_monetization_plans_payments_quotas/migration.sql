-- CreateEnum
CREATE TYPE "SubscriptionPlanCode" AS ENUM ('FREE', 'STUDENT_PREMIUM', 'TEACHER_PRO');

-- CreateEnum
CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELLED', 'PENDING_PAYMENT');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('VNPAY', 'MOMO', 'BANK_QR');

-- CreateEnum
CREATE TYPE "PaymentTransactionStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "QuotaFeatureCode" AS ENUM ('RANDOM_QUIZ_WEEKLY', 'CUSTOM_QUIZ_TOTAL', 'ADVANCED_DOC_DOWNLOAD');

-- AlterEnum
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'CONFIRM_BANK_QR_PAYMENT';

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" UUID NOT NULL,
    "code" "SubscriptionPlanCode" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "price_monthly_vnd" INTEGER NOT NULL,
    "price_yearly_vnd" INTEGER NOT NULL,
    "can_download_advanced_docs" BOOLEAN NOT NULL DEFAULT false,
    "can_use_high_difficulty_quiz" BOOLEAN NOT NULL DEFAULT false,
    "ad_free" BOOLEAN NOT NULL DEFAULT false,
    "max_random_quizzes_per_week" INTEGER NOT NULL DEFAULT 3,
    "max_questions_per_random_quiz" INTEGER NOT NULL DEFAULT 20,
    "max_custom_quizzes_total" INTEGER NOT NULL DEFAULT 5,
    "max_questions_per_custom_quiz" INTEGER NOT NULL DEFAULT 20,
    "daily_ai_requests_limit" INTEGER NOT NULL DEFAULT 15,
    "max_teacher_classes" INTEGER NOT NULL DEFAULT 2,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "billing_cycle" "BillingCycle" NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "auto_renew" BOOLEAN NOT NULL DEFAULT false,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "provider_txn_ref" VARCHAR(120) NOT NULL,
    "amount_vnd" INTEGER NOT NULL,
    "status" "PaymentTransactionStatus" NOT NULL DEFAULT 'PENDING',
    "paid_at" TIMESTAMPTZ(6),
    "raw_webhook_payload" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_usage_quotas" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "feature_code" "QuotaFeatureCode" NOT NULL,
    "period_key" VARCHAR(32) NOT NULL,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "feature_usage_quotas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_download_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "access_tier_at_download" "AccessTier" NOT NULL,
    "ip_address" VARCHAR(64),
    "downloaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resource_download_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plans_code_key" ON "subscription_plans"("code");

-- CreateIndex
CREATE INDEX "user_subscriptions_user_id_status_idx" ON "user_subscriptions"("user_id", "status");

-- CreateIndex
CREATE INDEX "user_subscriptions_status_expires_at_idx" ON "user_subscriptions"("status", "expires_at");

-- CreateIndex
CREATE INDEX "user_subscriptions_plan_id_idx" ON "user_subscriptions"("plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_provider_txn_ref_key" ON "payment_transactions"("provider_txn_ref");

-- CreateIndex
CREATE INDEX "payment_transactions_user_id_created_at_idx" ON "payment_transactions"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_transactions_subscription_id_idx" ON "payment_transactions"("subscription_id");

-- CreateIndex
CREATE INDEX "payment_transactions_status_created_at_idx" ON "payment_transactions"("status", "created_at");

-- CreateIndex
CREATE INDEX "feature_usage_quotas_user_id_feature_code_idx" ON "feature_usage_quotas"("user_id", "feature_code");

-- CreateIndex
CREATE UNIQUE INDEX "feature_usage_quotas_user_id_feature_code_period_key_key" ON "feature_usage_quotas"("user_id", "feature_code", "period_key");

-- CreateIndex
CREATE INDEX "resource_download_logs_user_id_downloaded_at_idx" ON "resource_download_logs"("user_id", "downloaded_at" DESC);

-- CreateIndex
CREATE INDEX "resource_download_logs_resource_id_downloaded_at_idx" ON "resource_download_logs"("resource_id", "downloaded_at" DESC);

-- AddForeignKey
ALTER TABLE "user_subscriptions" ADD CONSTRAINT "user_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_subscriptions" ADD CONSTRAINT "user_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "user_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_usage_quotas" ADD CONSTRAINT "feature_usage_quotas_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_download_logs" ADD CONSTRAINT "resource_download_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_download_logs" ADD CONSTRAINT "resource_download_logs_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "lesson_resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL (Lát 2.3 — Partial index Premium Guard, CHECK constraints & RLS deny-all)
-- ============================================================================

-- Partial index bắt buộc kiểm tra gói ACTIVE trong < 1ms (lc-database-migration)
CREATE INDEX "idx_user_subscriptions_active_user"
ON "user_subscriptions" ("user_id")
WHERE "status" = 'ACTIVE';

ALTER TABLE "subscription_plans"
  ADD CONSTRAINT "chk_subscription_plans_prices_non_negative" CHECK (
    "price_monthly_vnd" >= 0 AND "price_yearly_vnd" >= 0
  );

ALTER TABLE "user_subscriptions"
  ADD CONSTRAINT "chk_user_subscriptions_period" CHECK (
    "expires_at" > "starts_at"
  );

ALTER TABLE "payment_transactions"
  ADD CONSTRAINT "chk_payment_transactions_amount_positive" CHECK (
    "amount_vnd" > 0
  );

ALTER TABLE "feature_usage_quotas"
  ADD CONSTRAINT "chk_feature_usage_quotas_non_negative" CHECK (
    "used_count" >= 0
  );

-- Bật RLS deny-all trên cả 5 bảng mới (đủ 46/46 bảng)
ALTER TABLE "subscription_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feature_usage_quotas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resource_download_logs" ENABLE ROW LEVEL SECURITY;
