-- Staff profiles (CONTEXT.md).

-- CreateTable
CREATE TABLE "staff_profile" (
    "membership_id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "employee_number" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_profile_pkey" PRIMARY KEY ("membership_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_profile_school_id_membership_id_key" ON "staff_profile"("school_id", "membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profile_school_id_employee_number_key" ON "staff_profile"("school_id", "employee_number");

-- AddForeignKey
ALTER TABLE "staff_profile" ADD CONSTRAINT "staff_profile_school_id_membership_id_fkey" FOREIGN KEY ("school_id", "membership_id") REFERENCES "school_membership"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "staff_profile" ADD CONSTRAINT staff_profile_employee_number_format
  CHECK (employee_number IS NULL OR employee_number ~ '^[A-Za-z0-9][A-Za-z0-9/-]{0,29}$');

ALTER TABLE "staff_profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "staff_profile" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "staff_profile"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "staff_profile" TO dugsiye_app;
