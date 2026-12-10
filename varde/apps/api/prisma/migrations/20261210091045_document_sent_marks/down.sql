-- Down migration for 20261210091045_document_sent_marks (hand-written; test databases and rollback
-- only): the sent marks of conversation notes and client reports go; nothing else is touched.
ALTER TABLE "interview" DROP COLUMN IF EXISTS "referat_sent_at", DROP COLUMN IF EXISTS "referat_sent_by";
ALTER TABLE "client_report" DROP COLUMN IF EXISTS "sent_at", DROP COLUMN IF EXISTS "sent_by";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261210091045_document_sent_marks';
