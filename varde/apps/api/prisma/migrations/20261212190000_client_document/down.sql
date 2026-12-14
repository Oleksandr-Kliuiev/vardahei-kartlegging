DELETE FROM "client_highlight" WHERE "document_id" IS NOT NULL;
ALTER TABLE "client_highlight" DROP CONSTRAINT "client_highlight_document_kind",
 DROP CONSTRAINT "client_highlight_document_id_client_id_fkey", DROP COLUMN "document_id";
DROP TABLE "client_document";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261212190000_client_document';
