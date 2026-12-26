-- Down migration for 20261223120000_tech_review_and_plan (hand-written; test databases and rollback only):
-- the technical reviews, their findings, the lists, the action plans and what is planned for the clients go,
-- with the highlights (and report items) made from the findings; an area with a name of its own becomes
-- «Anna». Take a copy of the database first: nothing else holds these texts.
DROP TABLE IF EXISTS "client_activity";
DROP TABLE IF EXISTS "plan_action";
DROP TABLE IF EXISTS "client_plan";
DROP TABLE IF EXISTS "tech_finding";
DROP TABLE IF EXISTS "tech_review";
DROP TABLE IF EXISTS "check_list";
DELETE FROM "client_highlight" WHERE "kind" = 'tech';
ALTER TABLE "client_highlight" DROP CONSTRAINT "client_highlight_kind_check";
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_kind_check"
  CHECK ("kind" IN ('theme', 'finding', 'interview', 'document', 'manual'));
UPDATE "client_report_item" SET "area" = 'anna'
  WHERE "area" NOT IN ('innlogging', 'nett', 'einingar', 'backup', 'folk', 'program', 'anna');
ALTER TABLE "client_report_item" DROP CONSTRAINT "client_report_item_area_check";
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_area_check"
  CHECK ("area" IN ('innlogging', 'nett', 'einingar', 'backup', 'folk', 'program', 'anna'));
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261223120000_tech_review_and_plan';
