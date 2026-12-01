-- CreateEnum
CREATE TYPE "room_phase" AS ENUM ('lobby', 'answering', 'revealed', 'second', 'results', 'finished');

-- CreateEnum
CREATE TYPE "room_mode" AS ENUM ('classic', 'tournament');

-- AlterEnum
ALTER TYPE "attempt_context" ADD VALUE 'room';

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "host_id" UUID NOT NULL,
    "worlds" "world"[],
    "level" SMALLINT NOT NULL,
    "mode" "room_mode" NOT NULL,
    "round_count" SMALLINT NOT NULL,
    "phase" "room_phase" NOT NULL DEFAULT 'lobby',
    "current_round" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_participants" (
    "room_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminated_after_round" SMALLINT,

    CONSTRAINT "room_participants_pkey" PRIMARY KEY ("room_id","student_id")
);

-- CreateTable
CREATE TABLE "room_rounds" (
    "room_id" UUID NOT NULL,
    "number" SMALLINT NOT NULL,
    "world" "world" NOT NULL,
    "exercise_id" TEXT NOT NULL,
    "distribution" JSONB,
    "second_turn_skipped" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "room_rounds_pkey" PRIMARY KEY ("room_id","number")
);

-- CreateTable
CREATE TABLE "room_answers" (
    "room_id" UUID NOT NULL,
    "round_number" SMALLINT NOT NULL,
    "student_id" UUID NOT NULL,
    "turn" SMALLINT NOT NULL,
    "attempt_id" UUID NOT NULL,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "writing_time_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_answers_pkey" PRIMARY KEY ("room_id","round_number","student_id","turn")
);

-- CreateIndex
CREATE UNIQUE INDEX "rooms_code_key" ON "rooms"("code");

-- CreateIndex
CREATE INDEX "room_answers_attempt_id_idx" ON "room_answers"("attempt_id");

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_participants" ADD CONSTRAINT "room_participants_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_participants" ADD CONSTRAINT "room_participants_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_rounds" ADD CONSTRAINT "room_rounds_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_rounds" ADD CONSTRAINT "room_rounds_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_answers" ADD CONSTRAINT "room_answers_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_answers" ADD CONSTRAINT "room_answers_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_answers" ADD CONSTRAINT "room_answers_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Integrity rules Prisma cannot express in the schema.
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_level_check" CHECK ("level" BETWEEN 1 AND 4);
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_round_count_check" CHECK ("round_count" BETWEEN 1 AND 8);
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_current_round_check" CHECK ("current_round" BETWEEN 0 AND "round_count");
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_worlds_check" CHECK (cardinality("worlds") >= 1);
ALTER TABLE "room_rounds" ADD CONSTRAINT "room_rounds_number_check" CHECK ("number" > 0);
ALTER TABLE "room_answers" ADD CONSTRAINT "room_answers_turn_check" CHECK ("turn" IN (1, 2));
ALTER TABLE "room_answers" ADD CONSTRAINT "room_answers_confirmed_check" CHECK (NOT "confirmed" OR "turn" = 2);

-- Room attempts belong to neither a placement test nor a level session.
ALTER TABLE "attempts" DROP CONSTRAINT "attempts_context_check";
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_context_check" CHECK (
  ("context" = 'placement' AND "placement_test_id" IS NOT NULL AND "session_id" IS NULL) OR
  ("context" = 'level' AND "session_id" IS NOT NULL AND "placement_test_id" IS NULL) OR
  ("context" = 'room' AND "session_id" IS NULL AND "placement_test_id" IS NULL)
);
