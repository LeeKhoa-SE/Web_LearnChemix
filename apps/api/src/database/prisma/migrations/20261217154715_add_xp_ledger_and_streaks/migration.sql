-- CreateEnum
CREATE TYPE "XpSourceType" AS ENUM ('LESSON_COMPLETE', 'GAME_SESSION', 'QUIZ_ATTEMPT', 'GROUP_ROOM', 'STREAK_BONUS', 'ADMIN_ADJUST');

-- CreateTable
CREATE TABLE "xp_transactions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "source_type" "XpSourceType" NOT NULL,
    "source_id" UUID NOT NULL,
    "xp_delta" INTEGER NOT NULL,
    "note" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "xp_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_streaks" (
    "user_id" UUID NOT NULL,
    "total_xp" INTEGER NOT NULL DEFAULT 0,
    "current_streak_days" INTEGER NOT NULL DEFAULT 0,
    "longest_streak_days" INTEGER NOT NULL DEFAULT 0,
    "last_study_date" DATE,
    "weekly_study_minutes" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_streaks_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE INDEX "xp_transactions_user_id_created_at_idx" ON "xp_transactions"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "xp_transactions_created_at_idx" ON "xp_transactions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "xp_transactions_user_id_source_type_source_id_key" ON "xp_transactions"("user_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "user_streaks_total_xp_updated_at_idx" ON "user_streaks"("total_xp" DESC, "updated_at" ASC);

-- AddForeignKey
ALTER TABLE "xp_transactions" ADD CONSTRAINT "xp_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_streaks" ADD CONSTRAINT "user_streaks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL (Lát 1.5 — Sổ cái XP bất biến, CHECK constraints & RLS deny-all)
-- ============================================================================

-- Chặn tuyệt đối UPDATE/DELETE trên sổ cái xp_transactions (Bất biến 4, QD-05)
CREATE TRIGGER "trg_xp_transactions_immutable"
BEFORE UPDATE OR DELETE ON "xp_transactions"
FOR EACH ROW EXECUTE FUNCTION "prevent_immutable_mutation"();

-- Ràng buộc toàn vẹn dữ liệu
ALTER TABLE "xp_transactions"
  ADD CONSTRAINT "chk_xp_transactions_nonzero_delta" CHECK ("xp_delta" <> 0);

ALTER TABLE "user_streaks"
  ADD CONSTRAINT "chk_user_streaks_valid_stats" CHECK (
    "total_xp" >= 0
    AND "current_streak_days" >= 0
    AND "longest_streak_days" >= "current_streak_days"
    AND "weekly_study_minutes" >= 0
  );

-- Bật RLS deny-all mặc định (01-bao-mat-va-tre-em.md)
ALTER TABLE "xp_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_streaks" ENABLE ROW LEVEL SECURITY;
