-- Sections (CONTEXT.md: Section).

-- CreateTable
CREATE TABLE "section" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "branch_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "class_level_id" UUID NOT NULL,
    "letter" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "section_school_id_academic_year_id_idx" ON "section"("school_id", "academic_year_id");

-- CreateIndex
CREATE UNIQUE INDEX "section_school_id_id_key" ON "section"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "section_branch_id_academic_year_id_class_level_id_letter_key" ON "section"("branch_id", "academic_year_id", "class_level_id", "letter");

-- AddForeignKey
ALTER TABLE "section" ADD CONSTRAINT "section_school_id_branch_id_fkey" FOREIGN KEY ("school_id", "branch_id") REFERENCES "branch"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section" ADD CONSTRAINT "section_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_year"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section" ADD CONSTRAINT "section_school_id_class_level_id_fkey" FOREIGN KEY ("school_id", "class_level_id") REFERENCES "class_level"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Sections are lettered A to Z.
ALTER TABLE "section" ADD CONSTRAINT section_letter_format CHECK (letter ~ '^[A-Z]$');

ALTER TABLE "section" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "section" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "section"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "section" TO dugsiye_app;
