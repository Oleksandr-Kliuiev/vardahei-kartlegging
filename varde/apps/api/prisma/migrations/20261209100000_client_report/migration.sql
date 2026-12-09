-- 2.24 Kundeinnsikt «Rapport»: the working report of a client (data class innsikt) and one item per
-- highlight: included or not, area, due, the texts the client reads (title override, action line,
-- comment with its status) and the note for Vardahei that never reaches the sheet.
-- CreateTable
CREATE TABLE "client_report" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "samandrag" BOOLEAN NOT NULL DEFAULT true,
    "tal" BOOLEAN NOT NULL DEFAULT true,
    "tiltak" BOOLEAN NOT NULL DEFAULT true,
    "funn" BOOLEAN NOT NULL DEFAULT true,
    "bra" BOOLEAN NOT NULL DEFAULT true,
    "grunnlag" BOOLEAN NOT NULL DEFAULT true,
    "tone" TEXT NOT NULL DEFAULT 'kort',
    "read_by" TEXT,
    "read_at" TIMESTAMPTZ(6),
    "read_mark" TEXT,
    "exported_by" TEXT,
    "exported_at" TIMESTAMPTZ(6),
    "rev" INTEGER NOT NULL DEFAULT 0,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_report_item" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_id" UUID NOT NULL,
    "highlight_id" UUID NOT NULL,
    "included" BOOLEAN NOT NULL DEFAULT true,
    "area" TEXT NOT NULL DEFAULT 'anna',
    "due" TEXT,
    "title" TEXT,
    "action" TEXT NOT NULL DEFAULT '',
    "comment" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "comment_status" TEXT NOT NULL DEFAULT 'tom',
    "origin" TEXT NOT NULL DEFAULT 'eige',
    "draft_length" TEXT,
    "approved_by" TEXT,
    "approved_at" TIMESTAMPTZ(6),
    "approved_mark" TEXT,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_report_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_report_client_id_key" ON "client_report"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_report_item_highlight_id_key" ON "client_report_item"("highlight_id");

-- CreateIndex
CREATE INDEX "client_report_item_report_id_idx" ON "client_report_item"("report_id");

-- AddForeignKey
ALTER TABLE "client_report" ADD CONSTRAINT "client_report_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "client_report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_highlight_id_fkey" FOREIGN KEY ("highlight_id") REFERENCES "client_highlight"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The two lengths of the drafts; the comment's three states and where it comes from (written by hand or
-- assembled from the portal's texts); the six areas of the concept and «Anna»; the three dues.
ALTER TABLE "client_report" ADD CONSTRAINT "client_report_tone_check"
  CHECK ("tone" IN ('kort', 'lang'));
ALTER TABLE "client_report" ADD CONSTRAINT "client_report_read_check"
  CHECK (("read_at" IS NULL) = ("read_by" IS NULL) AND ("read_at" IS NULL) = ("read_mark" IS NULL));
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_status_check"
  CHECK ("comment_status" IN ('tom', 'utkast', 'godkjend'));
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_origin_check"
  CHECK ("origin" IN ('eige', 'mal'));
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_area_check"
  CHECK ("area" IN ('innlogging', 'nett', 'einingar', 'backup', 'folk', 'program', 'anna'));
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_due_check"
  CHECK ("due" IS NULL OR "due" IN ('no', 'tre', 'seks'));
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_length_check"
  CHECK ("draft_length" IS NULL OR "draft_length" IN ('kort', 'lang'));
-- An approved comment is never empty and always says who approved it. `read_mark` and `approved_mark`
-- are fingerprints: of the print sheet that was read through, and of what the source said at approval.
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_approved_check"
  CHECK ("comment_status" <> 'godkjend' OR (length(btrim("comment")) > 0 AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL));
