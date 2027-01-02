-- Down migration for 20270102120000_report_templates_and_decks (hand-written; test databases and rollback only):
-- the presentations of the clients and Vardahei's own templates go. Take a copy of the database first: nothing else
-- holds them. A report with a chart, columns or a front page in it keeps them as they are in `client_report.doc`; the
-- version before this one cannot draw them and says so («Rapporten kan ikkje visast i denne utgåva av Varde»).
DROP TABLE IF EXISTS "client_deck";
DROP TABLE IF EXISTS "report_template";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20270102120000_report_templates_and_decks';
