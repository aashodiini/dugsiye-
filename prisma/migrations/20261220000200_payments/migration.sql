-- Payments, receipts, arrangements, adjustments, and balances (CONTEXT.md).

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'MOBILE_MONEY', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "MobileMoneyProvider" AS ENUM ('EVC_PLUS', 'ZAAD', 'SAHAL', 'EDAHAB');

-- AlterTable
ALTER TABLE "branch_counter" ADD COLUMN     "last_receipt_number" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payment" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "branch_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "receipt_number" INTEGER NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "mobile_provider" "MobileMoneyProvider",
    "reference" TEXT,
    "received_on" DATE NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversed_on" DATE,
    "reversed_at" TIMESTAMP(3),
    "reversed_by_id" UUID,
    "reversal_reason" TEXT,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocation" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "payment_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "arrangement_id" UUID,

    CONSTRAINT "payment_allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_adjustment" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "invoice_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "made_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_arrangement" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "student_id" UUID NOT NULL,
    "from_month" DATE NOT NULL,
    "until_month" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "approved_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" UUID,

    CONSTRAINT "payment_arrangement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_school_id_branch_id_received_on_idx" ON "payment"("school_id", "branch_id", "received_on");

-- CreateIndex
CREATE INDEX "payment_school_id_student_id_idx" ON "payment"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_school_id_id_key" ON "payment"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_branch_id_receipt_number_key" ON "payment"("branch_id", "receipt_number");

-- CreateIndex
CREATE INDEX "payment_allocation_school_id_invoice_id_idx" ON "payment_allocation"("school_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocation_payment_id_invoice_id_key" ON "payment_allocation"("payment_id", "invoice_id");

-- CreateIndex
CREATE INDEX "financial_adjustment_school_id_invoice_id_idx" ON "financial_adjustment"("school_id", "invoice_id");

-- CreateIndex
CREATE INDEX "payment_arrangement_school_id_student_id_idx" ON "payment_arrangement"("school_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_arrangement_school_id_id_key" ON "payment_arrangement"("school_id", "id");

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_school_id_branch_id_fkey" FOREIGN KEY ("school_id", "branch_id") REFERENCES "branch"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "student"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_school_id_recorded_by_id_fkey" FOREIGN KEY ("school_id", "recorded_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_school_id_reversed_by_id_fkey" FOREIGN KEY ("school_id", "reversed_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_school_id_payment_id_fkey" FOREIGN KEY ("school_id", "payment_id") REFERENCES "payment"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_school_id_invoice_id_fkey" FOREIGN KEY ("school_id", "invoice_id") REFERENCES "student_invoice"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_school_id_arrangement_id_fkey" FOREIGN KEY ("school_id", "arrangement_id") REFERENCES "payment_arrangement"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_adjustment" ADD CONSTRAINT "financial_adjustment_school_id_invoice_id_fkey" FOREIGN KEY ("school_id", "invoice_id") REFERENCES "student_invoice"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_adjustment" ADD CONSTRAINT "financial_adjustment_school_id_made_by_id_fkey" FOREIGN KEY ("school_id", "made_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_arrangement" ADD CONSTRAINT "payment_arrangement_school_id_student_id_fkey" FOREIGN KEY ("school_id", "student_id") REFERENCES "student"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_arrangement" ADD CONSTRAINT "payment_arrangement_school_id_approved_by_id_fkey" FOREIGN KEY ("school_id", "approved_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_arrangement" ADD CONSTRAINT "payment_arrangement_school_id_revoked_by_id_fkey" FOREIGN KEY ("school_id", "revoked_by_id") REFERENCES "school_membership"("school_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------

ALTER TABLE "payment" ADD CONSTRAINT payment_positive CHECK (amount_cents > 0);
ALTER TABLE "payment" ADD CONSTRAINT payment_provider
  CHECK ((method = 'MOBILE_MONEY') = (mobile_provider IS NOT NULL));
ALTER TABLE "payment" ADD CONSTRAINT payment_reference
  CHECK ((method = 'CASH') = (reference IS NULL));
ALTER TABLE "payment" ADD CONSTRAINT payment_reversal_complete
  CHECK (num_nonnulls(reversed_on, reversed_at, reversed_by_id, reversal_reason) IN (0, 4));
ALTER TABLE "payment_allocation" ADD CONSTRAINT payment_allocation_positive CHECK (amount_cents > 0);
ALTER TABLE "financial_adjustment" ADD CONSTRAINT financial_adjustment_not_zero CHECK (amount_cents <> 0);

-- The same transaction can't be entered twice. A reversed payment frees its
-- reference, so a mistyped one can be entered again correctly.
CREATE UNIQUE INDEX one_payment_per_mobile_reference ON "payment" (school_id, mobile_provider, reference)
  WHERE method = 'MOBILE_MONEY' AND reversed_on IS NULL;
CREATE UNIQUE INDEX one_payment_per_bank_reference ON "payment" (school_id, reference)
  WHERE method = 'BANK_TRANSFER' AND reversed_on IS NULL;

ALTER TABLE "payment_arrangement" ADD CONSTRAINT payment_arrangement_months CHECK (
  extract(day FROM from_month) = 1 AND extract(day FROM until_month) = 1 AND from_month <= until_month);
ALTER TABLE "payment_arrangement" ADD CONSTRAINT payment_arrangement_revoked
  CHECK ((revoked_at IS NULL) = (revoked_by_id IS NULL));
ALTER TABLE "payment_arrangement" ADD CONSTRAINT payment_arrangement_no_overlap
  EXCLUDE USING gist (uuidrange(student_id, student_id, '[]') WITH &&, daterange(from_month, until_month, '[]') WITH &&)
  WHERE (revoked_at IS NULL);

-- A reversal is final.
CREATE FUNCTION payment_reversal_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.reversed_on IS NOT NULL THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_REVERSED' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_reversal_is_final BEFORE UPDATE ON "payment"
  FOR EACH ROW EXECUTE FUNCTION payment_reversal_is_final();

-- ---------------------------------------------------------------------------
-- Balances (CONTEXT.md: Outstanding balance): always calculated, never stored.
-- security_invoker: the reader's row-level security applies.
-- ---------------------------------------------------------------------------

CREATE VIEW "invoice_balance" WITH (security_invoker = true) AS
SELECT i.id AS invoice_id, i.school_id, i.branch_id, i.student_id, i.billing_month, i.due_on,
       (l.cents + a.cents)::int AS billed_cents,
       p.cents::int AS paid_cents,
       (l.cents + a.cents - p.cents)::int AS outstanding_cents
FROM "student_invoice" i
CROSS JOIN LATERAL (SELECT coalesce(sum(amount_cents), 0) AS cents FROM "invoice_line" x
                    WHERE x.school_id = i.school_id AND x.invoice_id = i.id) l
CROSS JOIN LATERAL (SELECT coalesce(sum(amount_cents), 0) AS cents FROM "financial_adjustment" x
                    WHERE x.school_id = i.school_id AND x.invoice_id = i.id) a
CROSS JOIN LATERAL (SELECT coalesce(sum(x.amount_cents), 0) AS cents FROM "payment_allocation" x
                    JOIN "payment" pay ON pay.id = x.payment_id AND pay.reversed_on IS NULL
                    WHERE x.school_id = i.school_id AND x.invoice_id = i.id) p;

-- Checked when the transaction ends: every payment is matched in full to
-- invoices, and no invoice is paid or adjusted below zero.
CREATE FUNCTION payment_is_fully_allocated() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid uuid := CASE WHEN TG_TABLE_NAME = 'payment' THEN (to_jsonb(NEW)->>'id')::uuid
                         ELSE (to_jsonb(NEW)->>'payment_id')::uuid END;
BEGIN
  IF (SELECT amount_cents FROM payment WHERE id = pid)
     IS DISTINCT FROM (SELECT sum(amount_cents) FROM payment_allocation WHERE payment_id = pid) THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FULLY_ALLOCATED' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_is_fully_allocated AFTER INSERT ON "payment"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payment_is_fully_allocated();
CREATE CONSTRAINT TRIGGER payment_is_fully_allocated AFTER INSERT ON "payment_allocation"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payment_is_fully_allocated();

CREATE FUNCTION invoice_not_below_zero() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM invoice_balance WHERE invoice_id = NEW.invoice_id AND outstanding_cents < 0) THEN
    RAISE EXCEPTION 'INVOICE_BELOW_ZERO' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER invoice_not_below_zero AFTER INSERT ON "payment_allocation"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_not_below_zero();
CREATE CONSTRAINT TRIGGER invoice_not_below_zero AFTER INSERT ON "financial_adjustment"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION invoice_not_below_zero();

-- ---------------------------------------------------------------------------
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

ALTER TABLE "payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "payment"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "payment_allocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment_allocation" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "payment_allocation"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "financial_adjustment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "financial_adjustment" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "financial_adjustment"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

ALTER TABLE "payment_arrangement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment_arrangement" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "payment_arrangement"
  USING (school_id = app_current_school()) WITH CHECK (school_id = app_current_school());

GRANT SELECT ON "invoice_balance" TO dugsiye_app;
GRANT SELECT, INSERT ON "payment", "payment_allocation", "financial_adjustment", "payment_arrangement" TO dugsiye_app;
-- The only changes ever made: reversing a payment and revoking an arrangement.
GRANT UPDATE (reversed_on, reversed_at, reversed_by_id, reversal_reason) ON "payment" TO dugsiye_app;
GRANT UPDATE (revoked_at, revoked_by_id) ON "payment_arrangement" TO dugsiye_app;
REVOKE UPDATE, DELETE, TRUNCATE
  ON "payment", "payment_allocation", "financial_adjustment", "payment_arrangement" FROM dugsiye_platform;
REVOKE INSERT, UPDATE, DELETE ON "invoice_balance" FROM dugsiye_platform;
