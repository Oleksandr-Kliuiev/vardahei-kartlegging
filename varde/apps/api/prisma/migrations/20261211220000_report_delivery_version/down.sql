ALTER TABLE "client_report" DROP COLUMN "sent_mark", DROP COLUMN "exported_mark";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261211220000_report_delivery_version';
