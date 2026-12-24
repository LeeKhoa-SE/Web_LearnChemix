-- CreateEnum
CREATE TYPE "QuestionDifficulty" AS ENUM ('RECOGNITION', 'UNDERSTANDING', 'APPLICATION', 'HIGH_APPLICATION');

-- CreateEnum
CREATE TYPE "QuizOptionKey" AS ENUM ('A', 'B', 'C', 'D');

-- CreateEnum
CREATE TYPE "QuizSource" AS ENUM ('RANDOM_GENERATED', 'CUSTOM_USER', 'TEACHER_CURATED');

-- CreateEnum
CREATE TYPE "QuizDifficultyFilter" AS ENUM ('MIXED', 'RECOGNITION', 'UNDERSTANDING', 'APPLICATION', 'HIGH_APPLICATION');

-- CreateEnum
CREATE TYPE "QuizVisibility" AS ENUM ('PRIVATE', 'GROUP_ONLY', 'PUBLIC');

-- CreateEnum
CREATE TYPE "QuizStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "QuizAttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAuditActionCode" ADD VALUE 'APPROVE_QUESTION_BANK';
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'SUPERSEDE_QUESTION_BANK';
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'DEACTIVATE_QUESTION_BANK';
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'MODERATE_PUBLIC_QUIZ';

-- AlterEnum
ALTER TYPE "AiBlockReason" ADD VALUE 'ACTIVE_QUIZ_ATTEMPT';

-- CreateTable
CREATE TABLE "question_bank" (
    "id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "topic_id" UUID NOT NULL,
    "difficulty" "QuestionDifficulty" NOT NULL,
    "access_tier" "AccessTier" NOT NULL DEFAULT 'FREE',
    "prompt_markdown" TEXT NOT NULL,
    "explanation_markdown" TEXT NOT NULL,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "superseded_by_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_bank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_bank_options" (
    "id" UUID NOT NULL,
    "bank_question_id" UUID NOT NULL,
    "option_key" "QuizOptionKey" NOT NULL,
    "content_text" TEXT NOT NULL,
    "is_correct" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "question_bank_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quizzes" (
    "id" UUID NOT NULL,
    "creator_id" UUID NOT NULL,
    "quiz_source" "QuizSource" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "grade_id" UUID NOT NULL,
    "topic_ids" JSONB NOT NULL DEFAULT '[]',
    "difficulty_filter" "QuizDifficultyFilter" NOT NULL DEFAULT 'MIXED',
    "visibility" "QuizVisibility" NOT NULL DEFAULT 'PRIVATE',
    "time_limit_minutes" INTEGER,
    "question_count" INTEGER NOT NULL DEFAULT 0,
    "status" "QuizStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_questions" (
    "id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "order_index" INTEGER NOT NULL,
    "bank_question_id" UUID,
    "custom_prompt" TEXT,
    "custom_explanation" TEXT,
    "difficulty" "QuestionDifficulty" NOT NULL DEFAULT 'UNDERSTANDING',
    "points" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "quiz_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_question_options" (
    "id" UUID NOT NULL,
    "quiz_question_id" UUID NOT NULL,
    "option_key" "QuizOptionKey" NOT NULL,
    "content_text" TEXT NOT NULL,
    "is_correct" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "quiz_question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "QuizAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "correct_count" INTEGER NOT NULL DEFAULT 0,
    "total_questions" INTEGER NOT NULL,
    "score_10" DECIMAL(4,2) NOT NULL DEFAULT 0,
    "xp_awarded" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "submitted_at" TIMESTAMPTZ(6),

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempt_answers" (
    "id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "quiz_question_id" UUID NOT NULL,
    "selected_option_key" "QuizOptionKey" NOT NULL,
    "is_correct" BOOLEAN NOT NULL,
    "answered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_attempt_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_question_bank_generate" ON "question_bank"("grade_id", "topic_id", "difficulty", "is_approved", "is_active");

-- CreateIndex
CREATE INDEX "question_bank_is_approved_is_active_created_at_idx" ON "question_bank"("is_approved", "is_active", "created_at" DESC);

-- CreateIndex
CREATE INDEX "question_bank_superseded_by_id_idx" ON "question_bank"("superseded_by_id");

-- CreateIndex
CREATE INDEX "question_bank_created_by_idx" ON "question_bank"("created_by");

-- CreateIndex
CREATE INDEX "question_bank_options_bank_question_id_sort_order_idx" ON "question_bank_options"("bank_question_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "question_bank_options_bank_question_id_option_key_key" ON "question_bank_options"("bank_question_id", "option_key");

-- CreateIndex
CREATE INDEX "quizzes_creator_id_quiz_source_created_at_idx" ON "quizzes"("creator_id", "quiz_source", "created_at" DESC);

-- CreateIndex
CREATE INDEX "quizzes_visibility_status_grade_id_idx" ON "quizzes"("visibility", "status", "grade_id");

-- CreateIndex
CREATE INDEX "quizzes_status_updated_at_idx" ON "quizzes"("status", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "quiz_questions_quiz_id_idx" ON "quiz_questions"("quiz_id");

-- CreateIndex
CREATE INDEX "quiz_questions_bank_question_id_idx" ON "quiz_questions"("bank_question_id");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_questions_quiz_id_order_index_key" ON "quiz_questions"("quiz_id", "order_index");

-- CreateIndex
CREATE INDEX "quiz_question_options_quiz_question_id_sort_order_idx" ON "quiz_question_options"("quiz_question_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_question_options_quiz_question_id_option_key_key" ON "quiz_question_options"("quiz_question_id", "option_key");

-- CreateIndex
CREATE INDEX "quiz_attempts_status_expires_at_idx" ON "quiz_attempts"("status", "expires_at");

-- CreateIndex
CREATE INDEX "quiz_attempts_user_id_quiz_id_started_at_idx" ON "quiz_attempts"("user_id", "quiz_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "quiz_attempts_quiz_id_idx" ON "quiz_attempts"("quiz_id");

-- CreateIndex
CREATE INDEX "quiz_attempt_answers_attempt_id_idx" ON "quiz_attempt_answers"("attempt_id");

-- CreateIndex
CREATE INDEX "quiz_attempt_answers_quiz_question_id_idx" ON "quiz_attempt_answers"("quiz_question_id");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempt_answers_attempt_id_quiz_question_id_key" ON "quiz_attempt_answers"("attempt_id", "quiz_question_id");

-- AddForeignKey
ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_superseded_by_id_fkey" FOREIGN KEY ("superseded_by_id") REFERENCES "question_bank"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_options" ADD CONSTRAINT "question_bank_options_bank_question_id_fkey" FOREIGN KEY ("bank_question_id") REFERENCES "question_bank"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_bank_question_id_fkey" FOREIGN KEY ("bank_question_id") REFERENCES "question_bank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_question_options" ADD CONSTRAINT "quiz_question_options_quiz_question_id_fkey" FOREIGN KEY ("quiz_question_id") REFERENCES "quiz_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempt_answers" ADD CONSTRAINT "quiz_attempt_answers_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempt_answers" ADD CONSTRAINT "quiz_attempt_answers_quiz_question_id_fkey" FOREIGN KEY ("quiz_question_id") REFERENCES "quiz_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL (Lát 2.1 — Partial index QD-06, CHECK constraints QD-13 & RLS deny-all)
-- ============================================================================

-- 1. Partial index kiểm tra nhanh phiên làm bài Quiz IN_PROGRESS cho ActiveGameGuard (< 1ms, QD-06)
CREATE INDEX "idx_quiz_attempts_active_user"
ON "quiz_attempts" ("user_id")
WHERE "status" = 'IN_PROGRESS';

-- 2. Ràng buộc CHECK cho tính toàn vẹn dữ liệu & bất biến câu hỏi (QD-13)
ALTER TABLE "question_bank"
  ADD CONSTRAINT "chk_question_bank_no_self_supersede" CHECK (
    "superseded_by_id" IS NULL OR "superseded_by_id" <> "id"
  );

ALTER TABLE "quizzes"
  ADD CONSTRAINT "chk_quizzes_bounds" CHECK (
    "question_count" >= 0
    AND ("time_limit_minutes" IS NULL OR ("time_limit_minutes" >= 1 AND "time_limit_minutes" <= 180))
  );

ALTER TABLE "quiz_questions"
  ADD CONSTRAINT "chk_quiz_questions_xor_source" CHECK (
    ("bank_question_id" IS NOT NULL AND "custom_prompt" IS NULL)
    OR
    ("bank_question_id" IS NULL AND "custom_prompt" IS NOT NULL)
  );

ALTER TABLE "quiz_questions"
  ADD CONSTRAINT "chk_quiz_questions_positive" CHECK (
    "order_index" >= 1 AND "points" >= 1
  );

ALTER TABLE "quiz_attempts"
  ADD CONSTRAINT "chk_quiz_attempts_bounds" CHECK (
    "correct_count" >= 0
    AND "total_questions" >= 1
    AND "score_10" >= 0
    AND "score_10" <= 10
    AND "xp_awarded" >= 0
    AND "expires_at" > "started_at"
  );

-- 3. Bật RLS deny-all mặc định trên toàn bộ 7 bảng mới (01-bao-mat-va-tre-em.md)
ALTER TABLE "question_bank" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_bank_options" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quizzes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quiz_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quiz_question_options" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quiz_attempts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "quiz_attempt_answers" ENABLE ROW LEVEL SECURITY;
