-- Fee structure, one-off charges, and monthly invoices (CONTEXT.md).

-- CreateEnum
CREATE TYPE "FeeKind" AS ENUM ('MONTHLY', 'ONE_OFF');

-- CreateTable
CREATE TABLE "fee_category" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "kind" "FeeKind" NOT NULL,
    "name_so" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fee_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_price" (
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "academic_year_id" UUID NOT NULL,
    "class_level_id" UUID NOT NULL,
    "fee_category_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_price_pkey" PRIMARY KEY ("academic_year_id","class_level_id","fee_category_id")
);

-- CreateTable
CREATE TABLE "student_charge" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "student_id" UUID NOT NULL,
    "fee_category_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_charge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_counter" (
    "branch_id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "last_invoice_number" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "branch_counter_pkey" PRIMARY KEY ("branch_id")
);

-- CreateTable
CREATE TABLE "student_invoice" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "branch_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "billing_month" DATE NOT NULL,
    "number" INTEGER NOT NULL,
    "issued_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "issued_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_line" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "invoice_id" UUID NOT NULL,
    "fee_category_id" UUID NOT NULL,
    "charge_id" UUID,
    "name_so" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,

    CONSTRAINT "invoice_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fee_category_school_id_id_key" ON "fee_category"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fee_category_school_id_name_so_key" ON "fee_category"("school_id", "name_so");

-- CreateIndex
CREATE UNIQUE INDEX "fee_category_school_id_name_en_key" ON "fee_category"("school_id", "name_en");

-- CreateIndex
CREATE INDEX "student_charge_school_id_student_id_idx" ON "student_charge"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_charge_school_id_id_key" ON "student_charge"("school_id", "id");

-- CreateIndex
CREATE INDEX "student_invoice_school_id_branch_id_billing_month_idx" ON "student_invoice"("school_id", "branch_id", "billing_month");

-- CreateIndex
CREATE UNIQUE INDEX "student_invoice_school_id_id_key" ON "student_invoice"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_invoice_student_id_billing_month_key" ON "student_invoice"("student_id", "billing_month");

-- CreateIndex
CREATE UNIQUE INDEX "student_invoice_branch_id_number_key" ON "student_invoice"("branch_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_line_charge_id_key" ON "invoice_line"("charge_id");

-- CreateIndex
CREATE INDEX "invoice_line_school_id_invoice_id_idx" ON "invoice_line"("school_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_line_school_id_id_key" ON "invoice_line"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_line_school_id_charge_id_key" ON "invoice_line"("school_id", "charge_id");

-- AddForeignKey
ALTER TABLE "fee_category" ADD CONSTRAINT "fee_category_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_price" ADD CONSTRAINT "fee_price_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_year"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_price" ADD CONSTRAINT "fee_price_school_id_class_level_id_fkey" FOREIGN KEY ("school_id", "class_level_id") REFERENCES "class_level"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_price" ADD CONSTRAINT "fee_price_school_id_fee_category_id_fkey" FOREIGN KEY ("school_id", "fee_category_id") REFERENCES "fee_category"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_charge" ADD CONSTRAINT "student_charge_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "student"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_charge" ADD CONSTRAINT "student_charge_school_id_fee_category_id_fkey" FOREIGN KEY ("school_id", "fee_category_id") REFERENCES "fee_category"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_charge" ADD CONSTRAINT "student_charge_school_id_created_by_id_fkey" FOREIGN KEY ("school_id", "created_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_invoice" ADD CONSTRAINT "student_invoice_school_id_branch_id_fkey" FOREIGN KEY ("school_id", "branch_id") REFERENCES "branch"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_invoice" ADD CONSTRAINT "student_invoice_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "student"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_invoice" ADD CONSTRAINT "student_invoice_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_year"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_invoice" ADD CONSTRAINT "student_invoice_school_id_issued_by_id_fkey" FOREIGN KEY ("school_id", "issued_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_school_id_invoice_id_fkey" FOREIGN KEY ("school_id", "invoice_id") REFERENCES "student_invoice"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_school_id_fee_category_id_fkey" FOREIGN KEY ("school_id", "fee_category_id") REFERENCES "fee_category"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_school_id_charge_id_fkey" FOREIGN KEY ("school_id", "charge_id") REFERENCES "student_charge"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------

ALTER TABLE "fee_price" ADD CONSTRAINT fee_price_positive CHECK (amount_cents > 0);
ALTER TABLE "student_charge" ADD CONSTRAINT student_charge_positive CHECK (amount_cents > 0);
ALTER TABLE "invoice_line" ADD CONSTRAINT invoice_line_positive CHECK (amount_cents > 0);
ALTER TABLE "student_invoice" ADD CONSTRAINT student_invoice_month
  CHECK (extract(day FROM billing_month) = 1);
ALTER TABLE "student_invoice" ADD CONSTRAINT student_invoice_due CHECK (due_on >= issued_on);

-- ---------------------------------------------------------------------------
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

ALTER TABLE "fee_category" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_category" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "fee_category"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "fee_price" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fee_price" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "fee_price"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "student_charge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "student_charge" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "student_charge"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "branch_counter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "branch_counter" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "branch_counter"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "student_invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "student_invoice" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "student_invoice"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "invoice_line" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invoice_line" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "invoice_line"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "fee_category", "fee_price" TO dugsiye_app;
GRANT SELECT, INSERT, DELETE ON "student_charge" TO dugsiye_app;
GRANT SELECT, INSERT, UPDATE ON "branch_counter" TO dugsiye_app;

-- Issued invoices are never edited or deleted, by anyone (CONTEXT.md: Issued invoice).
GRANT SELECT, INSERT ON "student_invoice", "invoice_line" TO dugsiye_app;
REVOKE UPDATE, DELETE, TRUNCATE ON "student_invoice", "invoice_line" FROM dugsiye_platform;
