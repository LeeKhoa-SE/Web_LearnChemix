-- CreateEnum
CREATE TYPE "StudyGroupStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'LOCKED');

-- CreateEnum
CREATE TYPE "GroupMemberRole" AS ENUM ('OWNER', 'MODERATOR', 'MEMBER');

-- CreateEnum
CREATE TYPE "GroupMembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED', 'LEFT');

-- CreateEnum
CREATE TYPE "AssignmentType" AS ENUM ('QUIZ', 'LESSON', 'GAME_LEVEL', 'EXPERIMENT');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "AssignmentSubmissionStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'LATE');

-- AlterTable
ALTER TABLE "quiz_attempts" ADD COLUMN     "assignment_id" UUID;

-- CreateTable
CREATE TABLE "study_groups" (
    "id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "code_badge" VARCHAR(16) NOT NULL,
    "grade_id" UUID NOT NULL,
    "focus_topic_id" UUID,
    "invite_code" VARCHAR(32) NOT NULL,
    "is_private" BOOLEAN NOT NULL DEFAULT true,
    "max_members" INTEGER NOT NULL DEFAULT 50,
    "is_chat_locked" BOOLEAN NOT NULL DEFAULT false,
    "require_member_approval" BOOLEAN NOT NULL DEFAULT false,
    "auto_remind_due" BOOLEAN NOT NULL DEFAULT true,
    "owner_id" UUID NOT NULL,
    "status" "StudyGroupStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_members" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "member_role" "GroupMemberRole" NOT NULL DEFAULT 'MEMBER',
    "membership_status" "GroupMembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "group_xp" INTEGER NOT NULL DEFAULT 0,
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(6),

    CONSTRAINT "group_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_assignments" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "assignment_type" "AssignmentType" NOT NULL,
    "target_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "instructions" TEXT,
    "max_attempts" INTEGER NOT NULL DEFAULT 1,
    "shuffle_questions" BOOLEAN NOT NULL DEFAULT false,
    "shuffle_options" BOOLEAN NOT NULL DEFAULT false,
    "due_at" TIMESTAMPTZ(6),
    "show_answers_after_due" BOOLEAN NOT NULL DEFAULT false,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_submissions" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "quiz_attempt_id" UUID,
    "game_session_id" UUID,
    "lesson_progress_id" UUID,
    "experiment_view_id" UUID,
    "status" "AssignmentSubmissionStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "score_10" DECIMAL(4,2),
    "submitted_at" TIMESTAMPTZ(6),
    "teacher_feedback" TEXT,

    CONSTRAINT "assignment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "study_groups_invite_code_key" ON "study_groups"("invite_code");

-- CreateIndex
CREATE INDEX "study_groups_owner_id_status_idx" ON "study_groups"("owner_id", "status");

-- CreateIndex
CREATE INDEX "study_groups_grade_id_status_idx" ON "study_groups"("grade_id", "status");

-- CreateIndex
CREATE INDEX "study_groups_focus_topic_id_idx" ON "study_groups"("focus_topic_id");

-- CreateIndex
CREATE INDEX "group_members_user_id_membership_status_idx" ON "group_members"("user_id", "membership_status");

-- CreateIndex
CREATE INDEX "group_members_group_id_membership_status_idx" ON "group_members"("group_id", "membership_status");

-- CreateIndex
CREATE UNIQUE INDEX "group_members_group_id_user_id_key" ON "group_members"("group_id", "user_id");

-- CreateIndex
CREATE INDEX "group_assignments_group_id_status_due_at_idx" ON "group_assignments"("group_id", "status", "due_at");

-- CreateIndex
CREATE INDEX "group_assignments_teacher_id_created_at_idx" ON "group_assignments"("teacher_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "group_assignments_assignment_type_target_id_idx" ON "group_assignments"("assignment_type", "target_id");

-- CreateIndex
CREATE INDEX "assignment_submissions_student_id_status_idx" ON "assignment_submissions"("student_id", "status");

-- CreateIndex
CREATE INDEX "assignment_submissions_assignment_id_status_idx" ON "assignment_submissions"("assignment_id", "status");

-- CreateIndex
CREATE INDEX "assignment_submissions_quiz_attempt_id_idx" ON "assignment_submissions"("quiz_attempt_id");

-- CreateIndex
CREATE INDEX "assignment_submissions_game_session_id_idx" ON "assignment_submissions"("game_session_id");

-- CreateIndex
CREATE INDEX "assignment_submissions_lesson_progress_id_idx" ON "assignment_submissions"("lesson_progress_id");

-- CreateIndex
CREATE INDEX "assignment_submissions_experiment_view_id_idx" ON "assignment_submissions"("experiment_view_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_submissions_assignment_id_student_id_key" ON "assignment_submissions"("assignment_id", "student_id");

-- CreateIndex
CREATE INDEX "quiz_attempts_assignment_id_user_id_idx" ON "quiz_attempts"("assignment_id", "user_id");

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "group_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_groups" ADD CONSTRAINT "study_groups_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "grades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_groups" ADD CONSTRAINT "study_groups_focus_topic_id_fkey" FOREIGN KEY ("focus_topic_id") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_groups" ADD CONSTRAINT "study_groups_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_assignments" ADD CONSTRAINT "group_assignments_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_assignments" ADD CONSTRAINT "group_assignments_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "group_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_quiz_attempt_id_fkey" FOREIGN KEY ("quiz_attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_game_session_id_fkey" FOREIGN KEY ("game_session_id") REFERENCES "game_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_lesson_progress_id_fkey" FOREIGN KEY ("lesson_progress_id") REFERENCES "user_lesson_progress"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_experiment_view_id_fkey" FOREIGN KEY ("experiment_view_id") REFERENCES "user_experiment_views"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- Manual SQL (Lát 2.2 — CHECK constraints & RLS deny-all cho 4 bảng mới)
-- ============================================================================

ALTER TABLE "study_groups"
  ADD CONSTRAINT "chk_study_groups_max_members" CHECK (
    "max_members" >= 2 AND "max_members" <= 200
  );

ALTER TABLE "group_members"
  ADD CONSTRAINT "chk_group_members_xp_non_negative" CHECK (
    "group_xp" >= 0
  );

ALTER TABLE "group_assignments"
  ADD CONSTRAINT "chk_group_assignments_max_attempts" CHECK (
    "max_attempts" >= 1 AND "max_attempts" <= 50
  );

ALTER TABLE "assignment_submissions"
  ADD CONSTRAINT "chk_assignment_submissions_score_bounds" CHECK (
    "score_10" IS NULL OR ("score_10" >= 0 AND "score_10" <= 10)
  );

ALTER TABLE "study_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assignment_submissions" ENABLE ROW LEVEL SECURITY;
