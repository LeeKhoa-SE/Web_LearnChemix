-- CreateEnum
CREATE TYPE "AiMessageSenderRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AiBlockReason" AS ENUM ('ACTIVE_GAME_SESSION', 'SAFETY_FILTER', 'SELF_HARM_SUPPORT', 'OUT_OF_SCOPE');

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID,
    "topic_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_role" "AiMessageSenderRole" NOT NULL,
    "content" TEXT NOT NULL,
    "cited_chunk_ids" JSONB NOT NULL DEFAULT '[]',
    "model_name" VARCHAR(80),
    "tokens_in" INTEGER NOT NULL DEFAULT 0,
    "tokens_out" INTEGER NOT NULL DEFAULT 0,
    "was_blocked" BOOLEAN NOT NULL DEFAULT false,
    "block_reason" "AiBlockReason",
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_quotas" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "usage_date" DATE NOT NULL,
    "request_count" INTEGER NOT NULL DEFAULT 0,
    "token_count" INTEGER NOT NULL DEFAULT 0,
    "daily_limit" INTEGER NOT NULL DEFAULT 15,

    CONSTRAINT "ai_usage_quotas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_updated_at_idx" ON "ai_conversations"("user_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "ai_conversations_lesson_id_idx" ON "ai_conversations"("lesson_id");

-- CreateIndex
CREATE INDEX "ai_conversations_topic_id_idx" ON "ai_conversations"("topic_id");

-- CreateIndex
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at" ASC);

-- CreateIndex
CREATE INDEX "ai_messages_was_blocked_block_reason_created_at_idx" ON "ai_messages"("was_blocked", "block_reason", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_usage_quotas_usage_date_idx" ON "ai_usage_quotas"("usage_date");

-- CreateIndex
CREATE UNIQUE INDEX "ai_usage_quotas_user_id_usage_date_key" ON "ai_usage_quotas"("user_id", "usage_date");

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_quotas" ADD CONSTRAINT "ai_usage_quotas_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL (Lát 1.6 — CHECK constraints & RLS deny-all cho 3 bảng AI Tutor)
-- ============================================================================

ALTER TABLE "ai_messages"
  ADD CONSTRAINT "chk_ai_messages_tokens_non_negative" CHECK (
    "tokens_in" >= 0 AND "tokens_out" >= 0
  );

ALTER TABLE "ai_usage_quotas"
  ADD CONSTRAINT "chk_ai_usage_quotas_non_negative" CHECK (
    "request_count" >= 0
    AND "token_count" >= 0
    AND "daily_limit" >= 0
  );

-- Bật RLS deny-all mặc định trên 3 bảng mới (01-bao-mat-va-tre-em.md)
ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage_quotas" ENABLE ROW LEVEL SECURITY;
