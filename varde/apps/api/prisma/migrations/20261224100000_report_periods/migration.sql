-- 2.41: a client gets one report after the other. `number` says which one is being worked on; the items of a
-- report that is ended carry its number (`closed_in`) and keep their texts. A saved version keeps the sheet
-- the client was given (decision of 24.12), so it can be opened and printed again.
ALTER TABLE "client_report"
  ADD COLUMN "number" INTEGER NOT NULL DEFAULT 1 CHECK ("number" > 0),
  ADD COLUMN "intro" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "former_intro" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "endring" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "uvisst" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "vidare" BOOLEAN NOT NULL DEFAULT true;
-- «Vegen vidare» is on every sheet that has it ticked: a report that is saved already stays the sheet it was.
UPDATE "client_report" SET "vidare" = false WHERE "exported_at" IS NOT NULL;
-- `position`: the order somebody has put the points in; null: as they were chosen.
ALTER TABLE "client_report_item"
  ADD COLUMN "closed_in" INTEGER CHECK ("closed_in" > 0),
  ADD COLUMN "position" INTEGER;
ALTER TABLE "client_report_export"
  ADD COLUMN "number" INTEGER NOT NULL DEFAULT 1 CHECK ("number" > 0),
  ADD COLUMN "sheet" JSONB;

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
