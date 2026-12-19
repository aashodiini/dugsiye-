-- School calendar (CONTEXT.md): weekly days off and closures.

-- CreateTable
CREATE TABLE "school_week" (
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "days_off" INTEGER[],
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_week_pkey" PRIMARY KEY ("school_id")
);

-- CreateTable
CREATE TABLE "closure" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "branch_id" UUID,
    "name_so" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "closure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "closure_school_id_start_date_idx" ON "closure"("school_id", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "closure_school_id_id_key" ON "closure"("school_id", "id");

-- AddForeignKey
ALTER TABLE "school_week" ADD CONSTRAINT "school_week_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closure" ADD CONSTRAINT "closure_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closure" ADD CONSTRAINT "closure_school_id_branch_id_fkey" FOREIGN KEY ("school_id", "branch_id") REFERENCES "branch"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ISO weekdays 1 (Monday) to 7 (Sunday); a School is open at least one day.
ALTER TABLE "school_week" ALTER COLUMN "days_off" SET NOT NULL;
ALTER TABLE "school_week" ADD CONSTRAINT school_week_days
  CHECK (days_off <@ ARRAY[1,2,3,4,5,6,7] AND cardinality(days_off) < 7);

ALTER TABLE "closure" ADD CONSTRAINT closure_dates CHECK (start_date <= end_date);

ALTER TABLE "school_week" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "school_week" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "school_week"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "closure" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "closure" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "closure"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "school_week", "closure" TO dugsiye_app;
