-- CreateEnum
CREATE TYPE "world" AS ENUM ('verbal_reasoning', 'science', 'math');

-- CreateEnum
CREATE TYPE "exercise_type" AS ENUM ('analogy', 'odd_one_out', 'connector', 'sentence_elimination', 'short_inference', 'contextual_meaning', 'context_shift', 'explain_phenomenon', 'predict_change', 'spot_misconception', 'justify_step', 'spot_error', 'pattern_rule');

-- CreateEnum
CREATE TYPE "avatar" AS ENUM ('cat', 'dog', 'rabbit');

-- CreateEnum
CREATE TYPE "source_type" AS ENUM ('original', 'exam');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "attempt_context" AS ENUM ('placement', 'level');

-- CreateEnum
CREATE TYPE "attempt_status" AS ENUM ('graded', 'failed');

-- CreateEnum
CREATE TYPE "verdict" AS ENUM ('meets', 'partial', 'missing');

-- CreateEnum
CREATE TYPE "band" AS ENUM ('correct', 'partial', 'incorrect');

-- CreateTable
CREATE TABLE "students" (
    "id" UUID NOT NULL,
    "nickname" TEXT NOT NULL,
    "avatar" "avatar" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercises" (
    "id" TEXT NOT NULL,
    "world" "world" NOT NULL,
    "level" SMALLINT NOT NULL,
    "type" "exercise_type" NOT NULL,
    "current_version_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise_versions" (
    "id" TEXT NOT NULL,
    "exercise_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "stimulus" TEXT NOT NULL,
    "altered_premise" TEXT,
    "question" TEXT NOT NULL,
    "reference_answer" TEXT NOT NULL,
    "source_type" "source_type" NOT NULL,
    "source_reference" TEXT,
    "review_status" "review_status" NOT NULL DEFAULT 'pending',
    "reviewer" TEXT,
    "reviewed_at" DATE,
    "review_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exercise_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise_criteria" (
    "version_id" TEXT NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "position" SMALLINT NOT NULL,
    "description" TEXT NOT NULL,
    "weight" SMALLINT NOT NULL,

    CONSTRAINT "exercise_criteria_pkey" PRIMARY KEY ("version_id","criterion_id")
);

-- CreateTable
CREATE TABLE "exercise_common_mistakes" (
    "version_id" TEXT NOT NULL,
    "position" SMALLINT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "exercise_common_mistakes_pkey" PRIMARY KEY ("version_id","position")
);

-- CreateTable
CREATE TABLE "placement_tests" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "world" "world" NOT NULL,
    "current_exercise_id" TEXT,
    "assigned_level" SMALLINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "placement_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "level_sessions" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "world" "world" NOT NULL,
    "level" SMALLINT NOT NULL,
    "average" SMALLINT,
    "passed" BOOLEAN,
    "unlocked_level" SMALLINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "level_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "level_session_exercises" (
    "session_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "exercise_id" TEXT NOT NULL,

    CONSTRAINT "level_session_exercises_pkey" PRIMARY KEY ("session_id","position")
);

-- CreateTable
CREATE TABLE "level_progress" (
    "student_id" UUID NOT NULL,
    "world" "world" NOT NULL,
    "level" SMALLINT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "best_score" SMALLINT,
    "session_count" SMALLINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "level_progress_pkey" PRIMARY KEY ("student_id","world","level")
);

-- CreateTable
CREATE TABLE "attempts" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "exercise_version_id" TEXT NOT NULL,
    "context" "attempt_context" NOT NULL,
    "session_id" UUID,
    "placement_test_id" UUID,
    "answer" TEXT NOT NULL,
    "status" "attempt_status" NOT NULL,
    "score" SMALLINT,
    "band" "band",
    "feedback" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "latency_ms" INTEGER NOT NULL,
    "writing_time_ms" INTEGER NOT NULL,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attempt_verdicts" (
    "attempt_id" UUID NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "verdict" "verdict" NOT NULL,
    "evidence" TEXT NOT NULL,

    CONSTRAINT "attempt_verdicts_pkey" PRIMARY KEY ("attempt_id","criterion_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "students_token_hash_key" ON "students"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "exercises_current_version_id_key" ON "exercises"("current_version_id");

-- CreateIndex
CREATE INDEX "exercises_world_level_idx" ON "exercises"("world", "level");

-- CreateIndex
CREATE INDEX "exercise_versions_exercise_id_idx" ON "exercise_versions"("exercise_id");

-- CreateIndex
CREATE UNIQUE INDEX "exercise_criteria_version_id_position_key" ON "exercise_criteria"("version_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "placement_tests_student_id_world_key" ON "placement_tests"("student_id", "world");

-- CreateIndex
CREATE INDEX "level_sessions_student_id_world_level_idx" ON "level_sessions"("student_id", "world", "level");

-- CreateIndex
CREATE UNIQUE INDEX "level_session_exercises_session_id_exercise_id_key" ON "level_session_exercises"("session_id", "exercise_id");

-- CreateIndex
CREATE INDEX "attempts_student_id_exercise_version_id_idx" ON "attempts"("student_id", "exercise_version_id");

-- CreateIndex
CREATE INDEX "attempts_session_id_idx" ON "attempts"("session_id");

-- CreateIndex
CREATE INDEX "attempts_placement_test_id_idx" ON "attempts"("placement_test_id");

-- CreateIndex
CREATE INDEX "attempts_created_at_idx" ON "attempts"("created_at");

-- AddForeignKey
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "exercise_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_versions" ADD CONSTRAINT "exercise_versions_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_criteria" ADD CONSTRAINT "exercise_criteria_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "exercise_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_common_mistakes" ADD CONSTRAINT "exercise_common_mistakes_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "exercise_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_tests" ADD CONSTRAINT "placement_tests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_tests" ADD CONSTRAINT "placement_tests_current_exercise_id_fkey" FOREIGN KEY ("current_exercise_id") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "level_sessions" ADD CONSTRAINT "level_sessions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "level_session_exercises" ADD CONSTRAINT "level_session_exercises_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "level_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "level_session_exercises" ADD CONSTRAINT "level_session_exercises_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "level_progress" ADD CONSTRAINT "level_progress_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_exercise_version_id_fkey" FOREIGN KEY ("exercise_version_id") REFERENCES "exercise_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "level_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_placement_test_id_fkey" FOREIGN KEY ("placement_test_id") REFERENCES "placement_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempt_verdicts" ADD CONSTRAINT "attempt_verdicts_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity rules Prisma cannot express in the schema.

ALTER TABLE "exercises" ADD CONSTRAINT "exercises_level_check" CHECK ("level" BETWEEN 1 AND 4);
ALTER TABLE "exercise_criteria" ADD CONSTRAINT "exercise_criteria_weight_check" CHECK ("weight" > 0 AND "weight" <= 100);
ALTER TABLE "exercise_criteria" ADD CONSTRAINT "exercise_criteria_position_check" CHECK ("position" > 0);
ALTER TABLE "exercise_common_mistakes" ADD CONSTRAINT "exercise_common_mistakes_position_check" CHECK ("position" > 0);
ALTER TABLE "placement_tests" ADD CONSTRAINT "placement_tests_assigned_level_check" CHECK ("assigned_level" BETWEEN 1 AND 4);
ALTER TABLE "level_sessions" ADD CONSTRAINT "level_sessions_level_check" CHECK ("level" BETWEEN 1 AND 4);
ALTER TABLE "level_sessions" ADD CONSTRAINT "level_sessions_unlocked_level_check" CHECK ("unlocked_level" BETWEEN 1 AND 4);
ALTER TABLE "level_sessions" ADD CONSTRAINT "level_sessions_average_check" CHECK ("average" BETWEEN 0 AND 100);
ALTER TABLE "level_session_exercises" ADD CONSTRAINT "level_session_exercises_position_check" CHECK ("position" > 0);
ALTER TABLE "level_progress" ADD CONSTRAINT "level_progress_level_check" CHECK ("level" BETWEEN 1 AND 4);
ALTER TABLE "level_progress" ADD CONSTRAINT "level_progress_best_score_check" CHECK ("best_score" BETWEEN 0 AND 100);
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_score_check" CHECK ("score" BETWEEN 0 AND 100);

-- An attempt belongs to exactly one placement test or one level session, matching its context.
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_context_check" CHECK (
  ("context" = 'placement' AND "placement_test_id" IS NOT NULL AND "session_id" IS NULL) OR
  ("context" = 'level' AND "session_id" IS NOT NULL AND "placement_test_id" IS NULL)
);

-- A graded attempt has a score and a band; a failed one has neither.
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_status_check" CHECK (
  ("status" = 'graded' AND "score" IS NOT NULL AND "band" IS NOT NULL) OR
  ("status" = 'failed' AND "score" IS NULL AND "band" IS NULL)
);
