CREATE TABLE "client_document" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "name" TEXT NOT NULL,
    "format" TEXT NOT NULL CHECK ("format" IN ('docx','pdf')),
    "bytes" BYTEA NOT NULL,
    "size" INTEGER NOT NULL CHECK ("size" BETWEEN 1 AND 20971520 AND octet_length("bytes") = "size"),
    "digest" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    CONSTRAINT "client_document_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "client_document_client_id_digest_key" ON "client_document"("client_id", "digest");
CREATE UNIQUE INDEX "client_document_id_client_id_key" ON "client_document"("id", "client_id");
ALTER TABLE "client_highlight" ADD COLUMN "document_id" UUID;
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_document_id_client_id_fkey"
 FOREIGN KEY ("document_id","client_id") REFERENCES "client_document"("id","client_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_document_kind"
 CHECK (("kind" = 'document') = ("document_id" IS NOT NULL));
