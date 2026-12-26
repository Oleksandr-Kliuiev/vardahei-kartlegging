-- Down migration for 20261224100000_report_periods (hand-written; test databases and rollback only): the
-- saved sheets, the introduction and Vardahei's own words to the client go. An item of a report that is ended
-- has no place in the older app, which knows one report per client: it is there again, not ticked. Take a copy
-- of the database first: nothing else holds the sheets.
UPDATE "client_report_item" SET "included" = false WHERE "closed_in" IS NOT NULL;
DROP TABLE IF EXISTS "finding_client_text";
ALTER TABLE "client_report_export" DROP COLUMN "sheet", DROP COLUMN "number";
ALTER TABLE "client_report_item" DROP COLUMN "position", DROP COLUMN "closed_in";
ALTER TABLE "client_report"
  DROP COLUMN "vidare", DROP COLUMN "uvisst", DROP COLUMN "endring", DROP COLUMN "former_intro", DROP COLUMN "intro", DROP COLUMN "number";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261224100000_report_periods';
