-- Students, guardians, and enrollments (CONTEXT.md: Students).

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'WITHDRAWN', 'GRADUATED');

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'WITHDRAWN', 'TRANSFERRED');

-- CreateEnum
CREATE TYPE "Relationship" AS ENUM ('FATHER', 'MOTHER', 'GRANDPARENT', 'UNCLE', 'AUNT', 'SIBLING', 'OTHER');

-- CreateTable
CREATE TABLE "student" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "branch_id" UUID NOT NULL,
    "admission_number" TEXT NOT NULL,
    "given_name" TEXT NOT NULL,
    "father_name" TEXT NOT NULL,
    "grandfather_name" TEXT NOT NULL,
    "great_grandfather_name" TEXT,
    "mother_full_name" TEXT,
    "gender" "Gender" NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "left_on" DATE,
    "left_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admission_counter" (
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "admission_counter_pkey" PRIMARY KEY ("school_id")
);

-- CreateTable
CREATE TABLE "guardian" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "full_name" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "preferred_locale" "Locale" NOT NULL DEFAULT 'so',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guardian_student" (
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "student_id" UUID NOT NULL,
    "guardian_id" UUID NOT NULL,
    "relationship" "Relationship" NOT NULL,
    "is_primary_contact" BOOLEAN NOT NULL DEFAULT false,
    "is_fee_payer" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guardian_student_pkey" PRIMARY KEY ("student_id","guardian_id")
);

-- CreateTable
CREATE TABLE "enrollment" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "student_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "started_on" DATE NOT NULL,
    "ended_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_school_id_branch_id_status_idx" ON "student"("school_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "student_school_id_father_name_grandfather_name_idx" ON "student"("school_id", "father_name", "grandfather_name");

-- CreateIndex
CREATE UNIQUE INDEX "student_school_id_id_key" ON "student"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_school_id_admission_number_key" ON "student"("school_id", "admission_number");

-- CreateIndex
CREATE INDEX "guardian_school_id_phone_number_idx" ON "guardian"("school_id", "phone_number");

-- CreateIndex
CREATE UNIQUE INDEX "guardian_school_id_id_key" ON "guardian"("school_id", "id");

-- CreateIndex
CREATE INDEX "guardian_student_school_id_guardian_id_idx" ON "guardian_student"("school_id", "guardian_id");

-- CreateIndex
CREATE INDEX "enrollment_school_id_section_id_status_idx" ON "enrollment"("school_id", "section_id", "status");

-- CreateIndex
CREATE INDEX "enrollment_school_id_student_id_idx" ON "enrollment"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "enrollment_school_id_id_key" ON "enrollment"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "section_school_id_id_academic_year_id_key" ON "section"("school_id", "id", "academic_year_id");

-- AddForeignKey
ALTER TABLE "student" ADD CONSTRAINT "student_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student" ADD CONSTRAINT "student_school_id_branch_id_fkey" FOREIGN KEY ("school_id", "branch_id") REFERENCES "branch"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardian_student" ADD CONSTRAINT "guardian_student_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "student"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardian_student" ADD CONSTRAINT "guardian_student_school_id_guardian_id_fkey" FOREIGN KEY ("school_id", "guardian_id") REFERENCES "guardian"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment" ADD CONSTRAINT "enrollment_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "student"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment" ADD CONSTRAINT "enrollment_school_id_section_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "section_id", "academic_year_id") REFERENCES "section"("school_id", "id", "academic_year_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------

ALTER TABLE "student" ADD CONSTRAINT student_admission_number_format
  CHECK (admission_number ~ '^[A-Z0-9][A-Z0-9/-]{0,29}$');
-- A student who has left has a date and a reason; one who hasn't has neither.
ALTER TABLE "student" ADD CONSTRAINT student_withdrawn_fields
  CHECK (CASE status
    WHEN 'ACTIVE' THEN left_on IS NULL AND left_reason IS NULL
    WHEN 'WITHDRAWN' THEN left_on IS NOT NULL AND left_reason IS NOT NULL
    ELSE true END);

ALTER TABLE "guardian" ADD CONSTRAINT guardian_phone_e164
  CHECK (phone_number ~ '^\+[1-9][0-9]{7,14}$');

CREATE UNIQUE INDEX one_primary_contact ON "guardian_student" (student_id) WHERE is_primary_contact;
CREATE UNIQUE INDEX one_fee_payer ON "guardian_student" (student_id) WHERE is_fee_payer;

CREATE UNIQUE INDEX one_active_enrollment_per_year
  ON "enrollment" (student_id, academic_year_id) WHERE status = 'ACTIVE';
ALTER TABLE "enrollment" ADD CONSTRAINT enrollment_ended
  CHECK ((status = 'ACTIVE') = (ended_on IS NULL));

-- ---------------------------------------------------------------------------
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

ALTER TABLE "student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "student" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "student"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "admission_counter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "admission_counter" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "admission_counter"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "guardian" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "guardian" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "guardian"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "guardian_student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "guardian_student" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "guardian_student"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "enrollment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enrollment" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "enrollment"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE
  ON "student", "admission_counter", "guardian", "guardian_student", "enrollment" TO dugsiye_app;
