-- Down migration for 20261209100000_client_report (hand-written; test databases and rollback only): the
-- reports and their items go; the highlights they were built on are not touched.
DROP TABLE IF EXISTS "client_report_item";
DROP TABLE IF EXISTS "client_report";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261209100000_client_report';
