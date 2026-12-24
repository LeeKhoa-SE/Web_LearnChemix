-- CreateEnum
CREATE TYPE "ExperimentMode" AS ENUM ('SIMULATION_2D', 'YOUTUBE_REAL', 'HYBRID');

-- CreateEnum
CREATE TYPE "ExperimentStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ExperimentMediaType" AS ENUM ('YOUTUBE_EMBED', 'ANIMATION_2D_JSON', 'THUMBNAIL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAuditActionCode" ADD VALUE 'PUBLISH_EXPERIMENT';
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'ARCHIVE_EXPERIMENT';

-- CreateTable
CREATE TABLE "experiments" (
    "id" UUID NOT NULL,
    "topic_id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "description" TEXT NOT NULL,
    "chemical_equation" VARCHAR(300) NOT NULL,
    "mode" "ExperimentMode" NOT NULL DEFAULT 'HYBRID',
    "safety_warning" TEXT,
    "duration_seconds" INTEGER NOT NULL DEFAULT 180,
    "status" "ExperimentStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "experiments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_media" (
    "id" UUID NOT NULL,
    "experiment_id" UUID NOT NULL,
    "media_type" "ExperimentMediaType" NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "channel_name" VARCHAR(150),
    "duration_seconds" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "experiment_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_steps" (
    "id" UUID NOT NULL,
    "experiment_id" UUID NOT NULL,
    "step_order" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "instruction" TEXT NOT NULL,
    "phenomenon_note" TEXT NOT NULL,
    "visual_state_key" VARCHAR(64) NOT NULL,
    "quick_question_json" JSONB,

    CONSTRAINT "experiment_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_experiment_views" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "experiment_id" UUID NOT NULL,
    "last_step_order" INTEGER NOT NULL DEFAULT 0,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "watch_seconds" INTEGER NOT NULL DEFAULT 0,
    "last_viewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_experiment_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "experiments_slug_key" ON "experiments"("slug");

-- CreateIndex
CREATE INDEX "experiments_grade_id_mode_status_idx" ON "experiments"("grade_id", "mode", "status");

-- CreateIndex
CREATE INDEX "experiments_topic_id_status_idx" ON "experiments"("topic_id", "status");

-- CreateIndex
CREATE INDEX "experiments_author_id_idx" ON "experiments"("author_id");

-- CreateIndex
CREATE INDEX "experiment_media_experiment_id_sort_order_idx" ON "experiment_media"("experiment_id", "sort_order");

-- CreateIndex
CREATE INDEX "experiment_steps_experiment_id_idx" ON "experiment_steps"("experiment_id");

-- CreateIndex
CREATE UNIQUE INDEX "experiment_steps_experiment_id_step_order_key" ON "experiment_steps"("experiment_id", "step_order");

-- CreateIndex
CREATE INDEX "user_experiment_views_user_id_is_completed_idx" ON "user_experiment_views"("user_id", "is_completed");

-- CreateIndex
CREATE INDEX "user_experiment_views_experiment_id_idx" ON "user_experiment_views"("experiment_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_experiment_views_user_id_experiment_id_key" ON "user_experiment_views"("user_id", "experiment_id");

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_media" ADD CONSTRAINT "experiment_media_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiment_steps" ADD CONSTRAINT "experiment_steps_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_experiment_views" ADD CONSTRAINT "user_experiment_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_experiment_views" ADD CONSTRAINT "user_experiment_views_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- SQL thủ công (LearnChemix Lát 1.3)
-- 1. Ràng buộc CHECK cho experiments, experiment_steps, user_experiment_views
-- 2. Bật RLS deny-all trên 4 bảng mới (nâng tổng lên 18/18 bảng)
-- ============================================================================

ALTER TABLE "experiments"
ADD CONSTRAINT "chk_experiments_duration_positive"
CHECK ("duration_seconds" > 0);

ALTER TABLE "experiment_steps"
ADD CONSTRAINT "chk_experiment_steps_order_positive"
CHECK ("step_order" >= 1);

ALTER TABLE "user_experiment_views"
ADD CONSTRAINT "chk_user_experiment_views_non_negative"
CHECK ("watch_seconds" >= 0 AND "last_step_order" >= 0);

ALTER TABLE "experiments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "experiment_media" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "experiment_steps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_experiment_views" ENABLE ROW LEVEL SECURITY;
