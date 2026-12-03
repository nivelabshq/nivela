-- AlterTable
ALTER TABLE "room_rounds" ADD COLUMN     "turn_deadline" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "rooms" ADD COLUMN     "host_plays" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "second_turn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "show_names" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "timed" BOOLEAN NOT NULL DEFAULT false;
