-- Class levels, subjects, and the subjects each class level takes (CONTEXT.md).

-- CreateTable
CREATE TABLE "class_level" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "name_so" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "level_order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_level_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "code" TEXT NOT NULL,
    "name_so" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_level_subject" (
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "class_level_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,

    CONSTRAINT "class_level_subject_pkey" PRIMARY KEY ("class_level_id","subject_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "class_level_school_id_id_key" ON "class_level"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "class_level_school_id_level_order_key" ON "class_level"("school_id", "level_order");

-- CreateIndex
CREATE UNIQUE INDEX "class_level_school_id_name_so_key" ON "class_level"("school_id", "name_so");

-- CreateIndex
CREATE UNIQUE INDEX "class_level_school_id_name_en_key" ON "class_level"("school_id", "name_en");

-- CreateIndex
CREATE UNIQUE INDEX "subject_school_id_id_key" ON "subject"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subject_school_id_code_key" ON "subject"("school_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "subject_school_id_name_so_key" ON "subject"("school_id", "name_so");

-- CreateIndex
CREATE UNIQUE INDEX "subject_school_id_name_en_key" ON "subject"("school_id", "name_en");

-- AddForeignKey
ALTER TABLE "class_level" ADD CONSTRAINT "class_level_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject" ADD CONSTRAINT "subject_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_level_subject" ADD CONSTRAINT "class_level_subject_school_id_class_level_id_fkey" FOREIGN KEY ("school_id", "class_level_id") REFERENCES "class_level"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_level_subject" ADD CONSTRAINT "class_level_subject_school_id_subject_id_fkey" FOREIGN KEY ("school_id", "subject_id") REFERENCES "subject"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Subject codes are short, uppercase identifiers used in Excel templates.
ALTER TABLE "subject" ADD CONSTRAINT subject_code_format CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');

-- ---------------------------------------------------------------------------
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

ALTER TABLE "class_level" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "class_level" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "class_level"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "subject" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subject" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "subject"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "class_level_subject" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "class_level_subject" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "class_level_subject"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "class_level", "subject", "class_level_subject" TO dugsiye_app;
