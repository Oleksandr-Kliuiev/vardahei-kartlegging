-- Down migration for 20261224100000_report_periods (hand-written; test databases and rollback only): the
-- saved sheets, what was edited in the reports, the pictures and Vardahei's own words to the client go. An item of a
-- report that is ended has no place in the older app, which knows one report per client: it is there again, not ticked. Take a copy
-- of the database first: nothing else holds the sheets.
UPDATE "client_report_item" SET "included" = false WHERE "closed_in" IS NOT NULL;
DROP TABLE IF EXISTS "client_report_image";
DROP TABLE IF EXISTS "finding_client_text";
ALTER TABLE "client_report_export" DROP COLUMN "sheet", DROP COLUMN "number";
ALTER TABLE "client_report_item" DROP COLUMN "position", DROP COLUMN "closed_in";
ALTER TABLE "client_report"
  DROP COLUMN "vidare", DROP COLUMN "uvisst", DROP COLUMN "endring", DROP COLUMN "former_doc", DROP COLUMN "doc", DROP COLUMN "number";
UPDATE "client_report" SET "read_mark" = NULL WHERE "read_at" IS NULL;
ALTER TABLE "client_report" DROP CONSTRAINT "client_report_read_check",
  ADD CONSTRAINT "client_report_read_check"
  CHECK (("read_at" IS NULL) = ("read_by" IS NULL) AND ("read_at" IS NULL) = ("read_mark" IS NULL));
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261224100000_report_periods';
