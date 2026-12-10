-- AlterTable
ALTER TABLE "client_report" ADD COLUMN     "sent_at" TIMESTAMPTZ(6),
ADD COLUMN     "sent_by" TEXT;

-- AlterTable
ALTER TABLE "interview" ADD COLUMN     "referat_sent_at" TIMESTAMPTZ(6),
ADD COLUMN     "referat_sent_by" TEXT;
