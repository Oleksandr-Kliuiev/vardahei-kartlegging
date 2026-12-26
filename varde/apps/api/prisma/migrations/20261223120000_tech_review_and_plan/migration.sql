-- 2.30 «Teknisk», 2.31 «Tiltaksplan» and 2.32 «Opplegg» (data class innsikt): the technical review of a client
-- with its own control points and findings, the lists of points to start from, the client's action plan, and
-- what is done for a client once or again and again. A finding becomes a highlight of kind `tech` (so it
-- reaches the client report the way every other fact does) and a measure of the plan.
-- CreateTable
CREATE TABLE "tech_review" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "document_id" UUID,
    "name" TEXT NOT NULL,
    "held_on" DATE,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scope" TEXT NOT NULL DEFAULT '',
    "summary" TEXT NOT NULL DEFAULT '',
    "in_order" TEXT NOT NULL DEFAULT '',
    "unchecked" TEXT NOT NULL DEFAULT '',
    "points" JSONB NOT NULL DEFAULT '[]',
    "done_at" TIMESTAMPTZ(6),
    "done_by" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    CONSTRAINT "tech_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tech_finding" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "review_id" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'funn',
    "position" INTEGER NOT NULL,
    "priority" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT 'anna',
    "title" TEXT NOT NULL,
    "place" TEXT NOT NULL DEFAULT '',
    "detail" TEXT NOT NULL DEFAULT '',
    "advice" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    CONSTRAINT "tech_finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_plan" (
    "client_id" UUID NOT NULL,
    "agreed_on" DATE,
    "agreed_with" TEXT NOT NULL DEFAULT '',
    "next_review_on" DATE,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    CONSTRAINT "client_plan_pkey" PRIMARY KEY ("client_id")
);

-- CreateTable
CREATE TABLE "plan_action" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "finding_id" UUID,
    "highlight_id" UUID,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "priority" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT 'anna',
    "party" TEXT NOT NULL DEFAULT 'vardahei',
    "person" TEXT NOT NULL DEFAULT '',
    "due_on" DATE,
    "status" TEXT NOT NULL DEFAULT 'open',
    "outcome" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "done_on" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    CONSTRAINT "plan_action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "check_list" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    CONSTRAINT "check_list_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_activity" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "template_id" UUID,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "every_months" INTEGER,
    "next_on" DATE,
    "last_on" DATE,
    "planned_on" DATE NOT NULL DEFAULT CURRENT_DATE,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    CONSTRAINT "client_activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tech_review_client_id_idx" ON "tech_review"("client_id");

-- CreateIndex
CREATE INDEX "tech_finding_review_id_position_idx" ON "tech_finding"("review_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "plan_action_finding_id_key" ON "plan_action"("finding_id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_action_highlight_id_key" ON "plan_action"("highlight_id");

-- CreateIndex
CREATE INDEX "plan_action_client_id_idx" ON "plan_action"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "check_list_name_key" ON "check_list"("name");

-- CreateIndex
CREATE INDEX "client_activity_client_id_idx" ON "client_activity"("client_id");

-- AddForeignKey
ALTER TABLE "tech_review" ADD CONSTRAINT "tech_review_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tech_review" ADD CONSTRAINT "tech_review_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "client_document"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tech_finding" ADD CONSTRAINT "tech_finding_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "tech_review"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_plan" ADD CONSTRAINT "client_plan_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_action" ADD CONSTRAINT "plan_action_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_action" ADD CONSTRAINT "plan_action_finding_id_fkey" FOREIGN KEY ("finding_id") REFERENCES "tech_finding"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_action" ADD CONSTRAINT "plan_action_highlight_id_fkey" FOREIGN KEY ("highlight_id") REFERENCES "client_highlight"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_activity" ADD CONSTRAINT "client_activity_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_activity" ADD CONSTRAINT "client_activity_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "survey_template"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A finding of a done technical review can be marked for the client report, as the facts of the rounds are.
ALTER TABLE "client_highlight" DROP CONSTRAINT "client_highlight_kind_check";
ALTER TABLE "client_highlight" ADD CONSTRAINT "client_highlight_kind_check"
  CHECK ("kind" IN ('theme', 'finding', 'interview', 'document', 'manual', 'tech'));

-- An area is one of the seven of the report or a name of its own: a client may need one nobody thought of.
ALTER TABLE "client_report_item" DROP CONSTRAINT "client_report_item_area_check";
ALTER TABLE "client_report_item" ADD CONSTRAINT "client_report_item_area_check"
  CHECK (length(btrim("area")) BETWEEN 1 AND 60);

-- The states and words of the API (modules/plans), so no other writer can leave them.
ALTER TABLE "tech_review" ADD CONSTRAINT "tech_review_status_check"
  CHECK ("status" IN ('draft', 'done') AND ("status" = 'done') = ("done_at" IS NOT NULL) AND ("done_at" IS NULL) = ("done_by" IS NULL));
ALTER TABLE "tech_review" ADD CONSTRAINT "tech_review_points_check"
  CHECK (jsonb_typeof("points") = 'array' AND length(btrim("name")) > 0);
ALTER TABLE "tech_finding" ADD CONSTRAINT "tech_finding_kind_check"
  CHECK ("kind" IN ('funn', 'steg') AND length(btrim("title")) > 0);
ALTER TABLE "tech_finding" ADD CONSTRAINT "tech_finding_priority_check"
  CHECK ("priority" IN ('hog', 'middels', 'lag') AND length(btrim("area")) BETWEEN 1 AND 60);
ALTER TABLE "check_list" ADD CONSTRAINT "check_list_name_check"
  CHECK (length(btrim("name")) > 0);
ALTER TABLE "plan_action" ADD CONSTRAINT "plan_action_priority_check"
  CHECK ("priority" IN ('hog', 'middels', 'lag') AND length(btrim("title")) > 0 AND length(btrim("area")) BETWEEN 1 AND 60);
ALTER TABLE "plan_action" ADD CONSTRAINT "plan_action_party_check"
  CHECK ("party" IN ('vardahei', 'kunde', 'leverandor'));
-- A measure that is done says when; a risk that is accepted and a measure that is dropped say why.
ALTER TABLE "plan_action" ADD CONSTRAINT "plan_action_status_check"
  CHECK ("status" IN ('open', 'doing', 'done', 'accepted', 'dropped')
    AND ("status" = 'done') = ("done_on" IS NOT NULL)
    AND ("status" NOT IN ('accepted', 'dropped') OR length(btrim("outcome")) > 0));
ALTER TABLE "client_activity" ADD CONSTRAINT "client_activity_kind_check"
  CHECK ("kind" IN ('runde', 'samtale', 'teknisk', 'rapport', 'plan', 'anna') AND length(btrim("title")) > 0
    AND ("every_months" IS NULL OR "every_months" BETWEEN 1 AND 120));
