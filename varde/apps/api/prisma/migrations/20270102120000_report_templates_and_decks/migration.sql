-- CreateTable
CREATE TABLE "client_deck" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "doc" JSONB NOT NULL,
    "rev" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT NOT NULL,

    CONSTRAINT "client_deck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_template" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "doc" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT NOT NULL,

    CONSTRAINT "report_template_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_deck_client_id_idx" ON "client_deck"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "report_template_kind_name_key" ON "report_template"("kind", "name");

-- AddForeignKey
ALTER TABLE "client_deck" ADD CONSTRAINT "client_deck_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2.46, 2.47: a template is of one of the two kinds and has a name; a presentation has one too.
ALTER TABLE "report_template" ADD CONSTRAINT "report_template_kind_check"
  CHECK ("kind" IN ('rapport', 'presentasjon') AND length(btrim("name")) > 0 AND jsonb_typeof("doc") = 'object');
ALTER TABLE "client_deck" ADD CONSTRAINT "client_deck_title_check"
  CHECK (length(btrim("title")) > 0 AND jsonb_typeof("doc") = 'object');
