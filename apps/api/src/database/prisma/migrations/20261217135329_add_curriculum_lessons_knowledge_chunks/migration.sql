-- CreateEnum
CREATE TYPE "LessonStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "LessonResourceType" AS ENUM ('YOUTUBE_VIDEO', 'PDF_DOCUMENT', 'DOCX_WORKSHEET', 'SLIDE', 'LESSON_PLAN', 'TEACHER_ANSWER_KEY', 'EXTERNAL_LINK');

-- CreateEnum
CREATE TYPE "AccessTier" AS ENUM ('FREE', 'PREMIUM');

-- CreateEnum
CREATE TYPE "ResourceAudience" AS ENUM ('ALL', 'TEACHER_ONLY');

-- CreateEnum
CREATE TYPE "LessonProgressStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "KnowledgeSourceType" AS ENUM ('LESSON_SECTION', 'EXPERIMENT');

-- AlterEnum
ALTER TYPE "AdminAuditActionCode" ADD VALUE 'ARCHIVE_LESSON';

-- CreateTable
CREATE TABLE "topics" (
    "id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "molecule_icon_code" VARCHAR(32),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" UUID NOT NULL,
    "topic_id" UUID NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "summary" TEXT NOT NULL,
    "learning_objectives" JSONB NOT NULL DEFAULT '[]',
    "estimated_minutes" INTEGER NOT NULL DEFAULT 15,
    "xp_reward" INTEGER NOT NULL DEFAULT 30,
    "status" "LessonStatus" NOT NULL DEFAULT 'DRAFT',
    "author_id" UUID NOT NULL,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_sections" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "order_index" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content_markdown" TEXT NOT NULL,
    "chemical_equations" JSONB NOT NULL DEFAULT '[]',
    "quick_tip" TEXT,
    "quick_check_question" JSONB,

    CONSTRAINT "lesson_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_resources" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "resource_type" "LessonResourceType" NOT NULL,
    "access_tier" "AccessTier" NOT NULL DEFAULT 'FREE',
    "audience" "ResourceAudience" NOT NULL DEFAULT 'ALL',
    "title" VARCHAR(250) NOT NULL,
    "storage_key" VARCHAR(500),
    "external_url" VARCHAR(500),
    "file_size_bytes" INTEGER,
    "page_count" INTEGER,
    "duration_seconds" INTEGER,
    "provider_channel" VARCHAR(150),
    "download_count" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "lesson_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_lesson_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "last_section_id" UUID,
    "completed_section_ids" JSONB NOT NULL DEFAULT '[]',
    "progress_percent" INTEGER NOT NULL DEFAULT 0,
    "status" "LessonProgressStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "completed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_lesson_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" UUID NOT NULL,
    "source_type" "KnowledgeSourceType" NOT NULL,
    "source_id" UUID NOT NULL,
    "grade_id" UUID NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "chunk_text" TEXT NOT NULL,
    "search_tsv" tsvector,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "topics_slug_key" ON "topics"("slug");

-- CreateIndex
CREATE INDEX "topics_grade_id_sort_order_idx" ON "topics"("grade_id", "sort_order");

-- CreateIndex
CREATE INDEX "topics_grade_id_is_active_idx" ON "topics"("grade_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "lessons_slug_key" ON "lessons"("slug");

-- CreateIndex
CREATE INDEX "lessons_topic_id_status_idx" ON "lessons"("topic_id", "status");

-- CreateIndex
CREATE INDEX "lessons_status_published_at_idx" ON "lessons"("status", "published_at" DESC);

-- CreateIndex
CREATE INDEX "lessons_author_id_idx" ON "lessons"("author_id");

-- CreateIndex
CREATE INDEX "lesson_sections_lesson_id_idx" ON "lesson_sections"("lesson_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_sections_lesson_id_order_index_key" ON "lesson_sections"("lesson_id", "order_index");

-- CreateIndex
CREATE INDEX "lesson_resources_lesson_id_sort_order_idx" ON "lesson_resources"("lesson_id", "sort_order");

-- CreateIndex
CREATE INDEX "lesson_resources_lesson_id_access_tier_audience_idx" ON "lesson_resources"("lesson_id", "access_tier", "audience");

-- CreateIndex
CREATE INDEX "user_lesson_progress_user_id_status_idx" ON "user_lesson_progress"("user_id", "status");

-- CreateIndex
CREATE INDEX "user_lesson_progress_lesson_id_idx" ON "user_lesson_progress"("lesson_id");

-- CreateIndex
CREATE INDEX "user_lesson_progress_last_section_id_idx" ON "user_lesson_progress"("last_section_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_lesson_progress_user_id_lesson_id_key" ON "user_lesson_progress"("user_id", "lesson_id");

-- CreateIndex
CREATE INDEX "knowledge_chunks_grade_id_is_approved_idx" ON "knowledge_chunks"("grade_id", "is_approved");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_chunks_source_type_source_id_key" ON "knowledge_chunks"("source_type", "source_id");

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_sections" ADD CONSTRAINT "lesson_sections_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_resources" ADD CONSTRAINT "lesson_resources_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "user_lesson_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "user_lesson_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "user_lesson_progress_last_section_id_fkey" FOREIGN KEY ("last_section_id") REFERENCES "lesson_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- SQL thủ công (LearnChemix Lát 1.2)
-- 1. Ràng buộc CHECK cho lesson_resources và user_lesson_progress
-- 2. Trigger FTS tiếng Việt (simple + unaccent + chuẩn hóa chỉ số dưới) & GIN Index trên knowledge_chunks
-- 3. Bật RLS deny-all trên 6 bảng mới theo 01-bao-mat-va-tre-em.md
-- ============================================================================

ALTER TABLE "lesson_resources"
ADD CONSTRAINT "chk_lesson_resources_has_source"
CHECK ("storage_key" IS NOT NULL OR "external_url" IS NOT NULL);

ALTER TABLE "user_lesson_progress"
ADD CONSTRAINT "chk_user_lesson_progress_percent_range"
CHECK ("progress_percent" >= 0 AND "progress_percent" <= 100);

CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION "update_knowledge_chunk_search_tsv"()
RETURNS TRIGGER AS $$
BEGIN
  NEW."search_tsv" := to_tsvector(
    'simple',
    unaccent(
      translate(
        COALESCE(NEW."title", '') || ' ' || COALESCE(NEW."chunk_text", ''),
        '₀₁₂₃₄₅₆₇₈₉',
        '0123456789'
      )
    )
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_knowledge_chunks_tsv"
BEFORE INSERT OR UPDATE OF "title", "chunk_text" ON "knowledge_chunks"
FOR EACH ROW EXECUTE FUNCTION "update_knowledge_chunk_search_tsv"();

CREATE INDEX "idx_knowledge_chunks_search_tsv_gin"
ON "knowledge_chunks" USING GIN ("search_tsv");

ALTER TABLE "topics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lessons" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lesson_sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lesson_resources" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_lesson_progress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "knowledge_chunks" ENABLE ROW LEVEL SECURITY;
