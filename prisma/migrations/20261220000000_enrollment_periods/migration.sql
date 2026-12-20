-- Enrollment periods (CONTEXT.md): when new students are admitted.

-- CreateTable
CREATE TABLE "enrollment_period" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrollment_period_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "enrollment_period_school_id_id_key" ON "enrollment_period"("school_id", "id");

-- AddForeignKey
ALTER TABLE "enrollment_period" ADD CONSTRAINT "enrollment_period_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "enrollment_period" ADD CONSTRAINT enrollment_period_dates CHECK (start_date <= end_date);
ALTER TABLE "enrollment_period" ADD CONSTRAINT enrollment_period_no_overlap
  EXCLUDE USING gist (uuidrange(school_id, school_id, '[]') WITH &&, daterange(start_date, end_date, '[]') WITH &&);

ALTER TABLE "enrollment_period" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enrollment_period" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "enrollment_period"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "enrollment_period" TO dugsiye_app;
