-- Down migration for 20261208120000_client_highlight (hand-written; test databases and rollback
-- only): the highlights go; their sources (rounds, findings, conversations) are not touched.
DROP TABLE IF EXISTS "client_highlight";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261208120000_client_highlight';
