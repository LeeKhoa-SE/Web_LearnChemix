-- CreateEnum
CREATE TYPE "GameDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "GameLevelStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "GameStepType" AS ENUM ('VIDEO_INTRO', 'DRAG_DROP_REAGENT', 'DRAG_DROP_APPARATUS', 'MULTIPLE_CHOICE', 'PREDICT_PHENOMENON');

-- CreateEnum
CREATE TYPE "GameSessionMode" AS ENUM ('SOLO', 'GROUP');

-- CreateEnum
CREATE TYPE "GameSessionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ABANDONED', 'EXPIRED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAuditActionCode" ADD VALUE 'PUBLISH_GAME_LEVEL';
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'ARCHIVE_GAME_LEVEL';

-- CreateTable
CREATE TABLE "game_levels" (
    "id" UUID NOT NULL,
    "experiment_id" UUID,
    "topic_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "description" TEXT NOT NULL,
    "difficulty" "GameDifficulty" NOT NULL DEFAULT 'EASY',
    "unlock_order" INTEGER NOT NULL,
    "prerequisite_level_id" UUID,
    "base_xp" INTEGER NOT NULL DEFAULT 20,
    "time_limit_seconds" INTEGER,
    "status" "GameLevelStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "game_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_steps" (
    "id" UUID NOT NULL,
    "game_level_id" UUID NOT NULL,
    "step_order" INTEGER NOT NULL,
    "step_type" "GameStepType" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "instruction" TEXT NOT NULL,
    "hint_text" TEXT,
    "scene_config" JSONB NOT NULL DEFAULT '{}',
    "step_xp" INTEGER NOT NULL DEFAULT 20,

    CONSTRAINT "game_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_questions" (
    "id" UUID NOT NULL,
    "game_step_id" UUID NOT NULL,
    "prompt_text" TEXT NOT NULL,
    "explanation_after_answer" TEXT NOT NULL,
    "points_xp" INTEGER NOT NULL DEFAULT 20,

    CONSTRAINT "game_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_question_options" (
    "id" UUID NOT NULL,
    "game_question_id" UUID NOT NULL,
    "option_key" VARCHAR(32) NOT NULL,
    "label" VARCHAR(250) NOT NULL,
    "chemical_formula" VARCHAR(120),
    "target_zone" VARCHAR(64),
    "is_correct" BOOLEAN NOT NULL DEFAULT false,
    "feedback_text" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "game_question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game_level_id" UUID NOT NULL,
    "mode" "GameSessionMode" NOT NULL DEFAULT 'SOLO',
    "status" "GameSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "current_step_order" INTEGER NOT NULL DEFAULT 1,
    "hints_used" INTEGER NOT NULL DEFAULT 0,
    "wrong_attempts_count" INTEGER NOT NULL DEFAULT 0,
    "correct_count" INTEGER NOT NULL DEFAULT 0,
    "total_steps" INTEGER NOT NULL,
    "earned_xp" INTEGER NOT NULL DEFAULT 0,
    "total_xp_awarded" INTEGER NOT NULL DEFAULT 0,
    "stars_earned" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "game_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_session_answers" (
    "id" UUID NOT NULL,
    "game_session_id" UUID NOT NULL,
    "game_step_id" UUID NOT NULL,
    "selected_option_id" UUID,
    "client_request_id" VARCHAR(64),
    "attempt_number" INTEGER NOT NULL DEFAULT 1,
    "submitted_payload" JSONB NOT NULL DEFAULT '{}',
    "is_correct" BOOLEAN NOT NULL,
    "xp_awarded" INTEGER NOT NULL DEFAULT 0,
    "response_time_ms" INTEGER,
    "answered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_session_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_game_unlocks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "game_level_id" UUID NOT NULL,
    "is_unlocked" BOOLEAN NOT NULL DEFAULT true,
    "best_stars" INTEGER NOT NULL DEFAULT 0,
    "best_xp" INTEGER NOT NULL DEFAULT 0,
    "best_time_seconds" INTEGER,
    "attempts_count" INTEGER NOT NULL DEFAULT 0,
    "unlocked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_game_unlocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "game_levels_slug_key" ON "game_levels"("slug");

-- CreateIndex
CREATE INDEX "game_levels_status_unlock_order_idx" ON "game_levels"("status", "unlock_order");

-- CreateIndex
CREATE INDEX "game_levels_topic_id_status_idx" ON "game_levels"("topic_id", "status");

-- CreateIndex
CREATE INDEX "game_levels_prerequisite_level_id_idx" ON "game_levels"("prerequisite_level_id");

-- CreateIndex
CREATE INDEX "game_levels_author_id_idx" ON "game_levels"("author_id");

-- CreateIndex
CREATE INDEX "game_steps_game_level_id_idx" ON "game_steps"("game_level_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_steps_game_level_id_step_order_key" ON "game_steps"("game_level_id", "step_order");

-- CreateIndex
CREATE UNIQUE INDEX "game_questions_game_step_id_key" ON "game_questions"("game_step_id");

-- CreateIndex
CREATE INDEX "game_question_options_game_question_id_sort_order_idx" ON "game_question_options"("game_question_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "game_question_options_game_question_id_option_key_key" ON "game_question_options"("game_question_id", "option_key");

-- CreateIndex
CREATE INDEX "game_sessions_status_expires_at_idx" ON "game_sessions"("status", "expires_at");

-- CreateIndex
CREATE INDEX "game_sessions_user_id_game_level_id_started_at_idx" ON "game_sessions"("user_id", "game_level_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "game_session_answers_game_session_id_game_step_id_answered__idx" ON "game_session_answers"("game_session_id", "game_step_id", "answered_at");

-- CreateIndex
CREATE INDEX "user_game_unlocks_user_id_is_unlocked_idx" ON "user_game_unlocks"("user_id", "is_unlocked");

-- CreateIndex
CREATE UNIQUE INDEX "user_game_unlocks_user_id_game_level_id_key" ON "user_game_unlocks"("user_id", "game_level_id");

-- AddForeignKey
ALTER TABLE "game_levels" ADD CONSTRAINT "game_levels_experiment_id_fkey" FOREIGN KEY ("experiment_id") REFERENCES "experiments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_levels" ADD CONSTRAINT "game_levels_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_levels" ADD CONSTRAINT "game_levels_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_levels" ADD CONSTRAINT "game_levels_prerequisite_level_id_fkey" FOREIGN KEY ("prerequisite_level_id") REFERENCES "game_levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_steps" ADD CONSTRAINT "game_steps_game_level_id_fkey" FOREIGN KEY ("game_level_id") REFERENCES "game_levels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_questions" ADD CONSTRAINT "game_questions_game_step_id_fkey" FOREIGN KEY ("game_step_id") REFERENCES "game_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_question_options" ADD CONSTRAINT "game_question_options_game_question_id_fkey" FOREIGN KEY ("game_question_id") REFERENCES "game_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_game_level_id_fkey" FOREIGN KEY ("game_level_id") REFERENCES "game_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_session_answers" ADD CONSTRAINT "game_session_answers_game_session_id_fkey" FOREIGN KEY ("game_session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_session_answers" ADD CONSTRAINT "game_session_answers_game_step_id_fkey" FOREIGN KEY ("game_step_id") REFERENCES "game_steps"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_session_answers" ADD CONSTRAINT "game_session_answers_selected_option_id_fkey" FOREIGN KEY ("selected_option_id") REFERENCES "game_question_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_game_unlocks" ADD CONSTRAINT "user_game_unlocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_game_unlocks" ADD CONSTRAINT "user_game_unlocks_game_level_id_fkey" FOREIGN KEY ("game_level_id") REFERENCES "game_levels"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL (Lát 1.4 — QD-05, QD-06, QD-16 & Bảo mật RLS deny-all)
-- ============================================================================

-- Mỗi người dùng tối đa 1 phiên game IN_PROGRESS tại một thời điểm (QD-06)
CREATE UNIQUE INDEX "uq_game_sessions_one_active_per_user"
  ON "game_sessions" ("user_id")
  WHERE "status" = 'IN_PROGRESS';

-- Chống nộp lặp đáp án theo client_request_id trong cùng phiên chơi
CREATE UNIQUE INDEX "uq_game_session_answers_request"
  ON "game_session_answers" ("game_session_id", "client_request_id")
  WHERE "client_request_id" IS NOT NULL;

-- CHECK constraints bảo vệ tính toàn vẹn dữ liệu
ALTER TABLE "game_levels"
  ADD CONSTRAINT "chk_game_levels_unlock_order" CHECK ("unlock_order" >= 1),
  ADD CONSTRAINT "chk_game_levels_base_xp" CHECK ("base_xp" >= 0),
  ADD CONSTRAINT "chk_game_levels_time_limit" CHECK ("time_limit_seconds" IS NULL OR "time_limit_seconds" >= 30);

ALTER TABLE "game_steps"
  ADD CONSTRAINT "chk_game_steps_step_order" CHECK ("step_order" >= 1),
  ADD CONSTRAINT "chk_game_steps_step_xp" CHECK ("step_xp" >= 0);

ALTER TABLE "game_questions"
  ADD CONSTRAINT "chk_game_questions_points_xp" CHECK ("points_xp" >= 0);

ALTER TABLE "game_sessions"
  ADD CONSTRAINT "chk_game_sessions_non_negative" CHECK (
    "current_step_order" >= 1
    AND "hints_used" >= 0
    AND "wrong_attempts_count" >= 0
    AND "correct_count" >= 0
    AND "total_steps" >= 1
    AND "earned_xp" >= 0
    AND "total_xp_awarded" >= 0
    AND "stars_earned" BETWEEN 0 AND 3
  ),
  ADD CONSTRAINT "chk_game_sessions_expires_after_start" CHECK ("expires_at" > "started_at");

ALTER TABLE "game_session_answers"
  ADD CONSTRAINT "chk_game_session_answers_attempt_xp" CHECK (
    "attempt_number" >= 1 AND "xp_awarded" >= 0
  );

ALTER TABLE "user_game_unlocks"
  ADD CONSTRAINT "chk_user_game_unlocks_stats" CHECK (
    "best_stars" BETWEEN 0 AND 3
    AND "best_xp" >= 0
    AND "attempts_count" >= 0
  );

-- Bật RLS deny-all mặc định trên toàn bộ 7 bảng Game mới (01-bao-mat-va-tre-em.md)
ALTER TABLE "game_levels" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_steps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_question_options" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "game_session_answers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_game_unlocks" ENABLE ROW LEVEL SECURITY;
