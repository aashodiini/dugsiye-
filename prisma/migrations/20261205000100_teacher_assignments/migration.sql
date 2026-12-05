-- Teacher assignments (CONTEXT.md: Teacher assignment).

-- CreateTable
CREATE TABLE "teacher_assignment" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "membership_id" UUID NOT NULL,
    "role" "SchoolRole" NOT NULL DEFAULT 'TEACHER',
    "section_id" UUID NOT NULL,
    "class_level_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teacher_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "teacher_assignment_school_id_membership_id_idx" ON "teacher_assignment"("school_id", "membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_assignment_school_id_id_key" ON "teacher_assignment"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "teacher_assignment_section_id_subject_id_key" ON "teacher_assignment"("section_id", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "class_level_subject_school_id_class_level_id_subject_id_key" ON "class_level_subject"("school_id", "class_level_id", "subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "school_membership_school_id_id_role_key" ON "school_membership"("school_id", "id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "section_school_id_id_class_level_id_key" ON "section"("school_id", "id", "class_level_id");

-- AddForeignKey
ALTER TABLE "teacher_assignment" ADD CONSTRAINT "teacher_assignment_school_id_membership_id_role_fkey" FOREIGN KEY ("school_id", "membership_id", "role") REFERENCES "school_membership"("school_id", "id", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "teacher_assignment" ADD CONSTRAINT "teacher_assignment_school_id_section_id_class_level_id_fkey" FOREIGN KEY ("school_id", "section_id", "class_level_id") REFERENCES "section"("school_id", "id", "class_level_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "teacher_assignment" ADD CONSTRAINT "teacher_assignment_school_id_class_level_id_subject_id_fkey" FOREIGN KEY ("school_id", "class_level_id", "subject_id") REFERENCES "class_level_subject"("school_id", "class_level_id", "subject_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- The stored role is always TEACHER, so the composite foreign key to the
-- membership only matches TEACHER memberships (ADR 0004, question 9).
ALTER TABLE "teacher_assignment" ADD CONSTRAINT teacher_assignment_teachers_only CHECK (role = 'TEACHER');

ALTER TABLE "teacher_assignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "teacher_assignment" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "teacher_assignment"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "teacher_assignment" TO dugsiye_app;
