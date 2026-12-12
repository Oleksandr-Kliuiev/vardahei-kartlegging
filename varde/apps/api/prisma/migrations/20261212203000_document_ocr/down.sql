ALTER TABLE "client_document" DROP COLUMN "ocr_pages", DROP COLUMN "empty_pages";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261212203000_document_ocr';
