-- 2.41: a client gets one report after the other. `number` says which one is being worked on; the items of a
-- report that is ended carry its number (`closed_in`) and keep their texts. A saved version keeps the sheet
-- the client was given (decision of 24.12), so it can be opened and printed again.
ALTER TABLE "client_report"
  ADD COLUMN "number" INTEGER NOT NULL DEFAULT 1 CHECK ("number" > 0),
  ADD COLUMN "endring" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "uvisst" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "vidare" BOOLEAN NOT NULL DEFAULT true,
  -- 2.43: the report as somebody has edited it; null: as the server composes it. `former_doc`: that of the report
  -- before, for «Gå tilbake».
  ADD COLUMN "doc" JSONB,
  ADD COLUMN "former_doc" JSONB;
-- 2.43: a saved report whose tick «Eg har lese gjennom» is taken away is still that version: `read_mark` stays until
-- somebody changes it.
ALTER TABLE "client_report" DROP CONSTRAINT "client_report_read_check",
  ADD CONSTRAINT "client_report_read_check"
  CHECK (("read_at" IS NULL) = ("read_by" IS NULL) AND ("read_at" IS NULL OR "read_mark" IS NOT NULL));
-- «Vegen vidare» is on every sheet that has it ticked: a report that is saved already stays the sheet it was.
UPDATE "client_report" SET "vidare" = false WHERE "exported_at" IS NOT NULL;
-- `position`: the order somebody has put the points in; null: as they were chosen.
ALTER TABLE "client_report_item"
  ADD COLUMN "closed_in" INTEGER CHECK ("closed_in" > 0),
  ADD COLUMN "position" INTEGER;
ALTER TABLE "client_report_export"
  ADD COLUMN "number" INTEGER NOT NULL DEFAULT 1 CHECK ("number" > 0),
  ADD COLUMN "sheet" JSONB;

-- 2.43: pictures somebody puts into a report. They go with the report; one that nothing shows any more, not a saved
-- version either, goes a week after it was taken out (`unused_at`).
CREATE TABLE "client_report_image" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "report_id" UUID NOT NULL,
  "format" TEXT NOT NULL CHECK ("format" IN ('png', 'jpeg', 'webp')),
  "bytes" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" TEXT NOT NULL,
  "unused_at" TIMESTAMPTZ(6),
  CONSTRAINT "client_report_image_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "client_report_image_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "client_report"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "client_report_image_report_id_idx" ON "client_report_image"("report_id");

-- What the client reads about a survey finding, beside the immutable rule versions: a row is Vardahei's own
-- words in place of the standard ones (findings/client-text.ts).
CREATE TABLE "finding_client_text" (
  "rule_key" TEXT NOT NULL,
  "area" TEXT NOT NULL,
  "action" JSONB NOT NULL,
  "why" JSONB NOT NULL,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by" TEXT NOT NULL,
  CONSTRAINT "finding_client_text_pkey" PRIMARY KEY ("rule_key")
);
