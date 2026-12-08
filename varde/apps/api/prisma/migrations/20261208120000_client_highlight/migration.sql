-- 2.23 Kundeinnsikt: highlights on the client page (data class innsikt). A highlight keeps the
-- reference to its source (a theme or a saved finding of a released round, a rated question of a
-- conversation; 2.25: a passage of a document, one written by hand), never a copy of numbers or texts.
-- CreateTable
CREATE TABLE "client_highlight" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "ref" JSONB NOT NULL,
    "level" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_highlight_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_highlight_client_id_kind_source_key" ON "client_highlight"("client_id", "kind", "source");

-- AddForeignKey
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The kinds of 2.23 and the two reserved for 2.25; the three levels of the concept; a reference is
-- an object and its key is never empty.
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_kind_check"
  CHECK ("kind" IN ('theme', 'finding', 'interview', 'document', 'manual'));
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_level_check"
  CHECK ("level" IN ('kritisk', 'bor', 'ok'));
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_ref_check"
  CHECK (jsonb_typeof("ref") = 'object' AND length("source") > 0);
