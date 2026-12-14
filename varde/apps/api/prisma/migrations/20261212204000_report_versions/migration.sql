CREATE TABLE "client_report_export" (
  "report_id" UUID NOT NULL REFERENCES "client_report"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "version" INTEGER NOT NULL CHECK ("version" >= 0),
  "mark" TEXT,
  "parts" JSONB NOT NULL,
  "exported_at" TIMESTAMPTZ(6) NOT NULL,
  "exported_by" TEXT,
  "sent_at" TIMESTAMPTZ(6),
  "sent_by" TEXT,
  CONSTRAINT "client_report_export_pkey" PRIMARY KEY ("report_id", "version"),
  CHECK (("version" = 0) = ("mark" IS NULL))
);
-- An earlier export cannot be proven to match today's report. Retain its dates and author.
INSERT INTO "client_report_export" ("report_id", "version", "parts", "exported_at", "exported_by", "sent_at", "sent_by")
SELECT "id", 0, '{}'::jsonb, "exported_at", "exported_by", "sent_at", "sent_by"
FROM "client_report" WHERE "exported_at" IS NOT NULL;
