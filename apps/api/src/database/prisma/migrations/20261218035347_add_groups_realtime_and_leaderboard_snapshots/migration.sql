-- CreateEnum
CREATE TYPE "GroupSharedItemType" AS ENUM ('LESSON', 'GAME_LEVEL', 'WEEKLY_CHALLENGE');

-- CreateEnum
CREATE TYPE "GroupGameRoomStatus" AS ENUM ('WAITING', 'PLAYING', 'FINISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LeaderboardScope" AS ENUM ('GLOBAL', 'GROUP', 'GRADE');

-- AlterTable
ALTER TABLE "game_sessions" ADD COLUMN     "group_room_id" UUID;

-- AlterTable
ALTER TABLE "xp_transactions" ADD COLUMN     "group_id" UUID;

-- CreateTable
CREATE TABLE "group_shared_items" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "item_type" "GroupSharedItemType" NOT NULL,
    "target_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "goal_target_count" INTEGER,
    "deadline_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_shared_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_game_rooms" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "game_level_id" UUID NOT NULL,
    "room_code" VARCHAR(24) NOT NULL,
    "host_user_id" UUID NOT NULL,
    "status" "GroupGameRoomStatus" NOT NULL DEFAULT 'WAITING',
    "current_step_order" INTEGER NOT NULL DEFAULT 0,
    "step_started_at" TIMESTAMPTZ(6),
    "state_version" INTEGER NOT NULL DEFAULT 1,
    "team_xp" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6),
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_game_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_room_votes" (
    "id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "game_step_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "selected_option_id" UUID NOT NULL,
    "voted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_room_votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_messages" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "room_id" UUID,
    "sender_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "is_hidden_by_mod" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leaderboard_snapshots" (
    "id" UUID NOT NULL,
    "scope" "LeaderboardScope" NOT NULL,
    "scope_ref_id" UUID,
    "period_key" VARCHAR(32) NOT NULL,
    "user_id" UUID NOT NULL,
    "rank_position" INTEGER NOT NULL,
    "xp_score" INTEGER NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leaderboard_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_shared_items_group_id_created_at_idx" ON "group_shared_items"("group_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "group_shared_items_created_by_idx" ON "group_shared_items"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "group_game_rooms_room_code_key" ON "group_game_rooms"("room_code");

-- CreateIndex
CREATE INDEX "group_game_rooms_group_id_status_created_at_idx" ON "group_game_rooms"("group_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "group_game_rooms_status_last_activity_at_idx" ON "group_game_rooms"("status", "last_activity_at");

-- CreateIndex
CREATE INDEX "group_game_rooms_host_user_id_idx" ON "group_game_rooms"("host_user_id");

-- CreateIndex
CREATE INDEX "group_game_rooms_game_level_id_idx" ON "group_game_rooms"("game_level_id");

-- CreateIndex
CREATE INDEX "group_room_votes_room_id_game_step_id_idx" ON "group_room_votes"("room_id", "game_step_id");

-- CreateIndex
CREATE INDEX "group_room_votes_user_id_idx" ON "group_room_votes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_room_votes_room_id_game_step_id_user_id_key" ON "group_room_votes"("room_id", "game_step_id", "user_id");

-- CreateIndex
CREATE INDEX "group_messages_group_id_room_id_created_at_idx" ON "group_messages"("group_id", "room_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "group_messages_sender_id_idx" ON "group_messages"("sender_id");

-- CreateIndex
CREATE INDEX "leaderboard_snapshots_scope_scope_ref_id_period_key_rank_po_idx" ON "leaderboard_snapshots"("scope", "scope_ref_id", "period_key", "rank_position");

-- CreateIndex
CREATE INDEX "leaderboard_snapshots_user_id_idx" ON "leaderboard_snapshots"("user_id");

-- CreateIndex
CREATE INDEX "game_sessions_group_room_id_idx" ON "game_sessions"("group_room_id");

-- CreateIndex
CREATE INDEX "xp_transactions_group_id_created_at_idx" ON "xp_transactions"("group_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_group_room_id_fkey" FOREIGN KEY ("group_room_id") REFERENCES "group_game_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_transactions" ADD CONSTRAINT "xp_transactions_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_shared_items" ADD CONSTRAINT "group_shared_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_shared_items" ADD CONSTRAINT "group_shared_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_game_rooms" ADD CONSTRAINT "group_game_rooms_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_game_rooms" ADD CONSTRAINT "group_game_rooms_game_level_id_fkey" FOREIGN KEY ("game_level_id") REFERENCES "game_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_game_rooms" ADD CONSTRAINT "group_game_rooms_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_room_votes" ADD CONSTRAINT "group_room_votes_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "group_game_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_room_votes" ADD CONSTRAINT "group_room_votes_game_step_id_fkey" FOREIGN KEY ("game_step_id") REFERENCES "game_steps"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_room_votes" ADD CONSTRAINT "group_room_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_room_votes" ADD CONSTRAINT "group_room_votes_selected_option_id_fkey" FOREIGN KEY ("selected_option_id") REFERENCES "game_question_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_messages" ADD CONSTRAINT "group_messages_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_messages" ADD CONSTRAINT "group_messages_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "group_game_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_messages" ADD CONSTRAINT "group_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leaderboard_snapshots" ADD CONSTRAINT "leaderboard_snapshots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL — Lát 3.1 (QD-02, QD-17, RLS deny-all 51/58 bảng)
-- ============================================================================

-- Chống nhân đôi snapshot idempotent (kể cả scope = GLOBAL khi scope_ref_id IS NULL)
CREATE UNIQUE INDEX "uq_leaderboard_snapshots_scope_period_user"
ON "leaderboard_snapshots" ("scope", "scope_ref_id", "period_key", "user_id") NULLS NOT DISTINCT;

-- Ràng buộc miền giá trị
ALTER TABLE "group_game_rooms"
  ADD CONSTRAINT "chk_group_game_rooms_non_negative"
  CHECK ("current_step_order" >= 0 AND "state_version" >= 1 AND "team_xp" >= 0);

ALTER TABLE "leaderboard_snapshots"
  ADD CONSTRAINT "chk_leaderboard_snapshots_valid_rank"
  CHECK ("rank_position" >= 1 AND "xp_score" >= 0);

ALTER TABLE "group_shared_items"
  ADD CONSTRAINT "chk_group_shared_items_goal"
  CHECK ("goal_target_count" IS NULL OR "goal_target_count" >= 1);

-- Bật RLS deny-all (chặn hoàn toàn truy cập qua Supabase Data API bằng anon key)
ALTER TABLE "group_shared_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_game_rooms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_room_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leaderboard_snapshots" ENABLE ROW LEVEL SECURITY;
