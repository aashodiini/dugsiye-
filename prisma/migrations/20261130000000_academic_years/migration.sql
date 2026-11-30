-- Academic years and terms (CONTEXT.md: Academic year and term).

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateTable
CREATE TABLE "academic_year" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "name" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academic_year_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "term" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL DEFAULT app_current_school(),
    "academic_year_id" UUID NOT NULL,
    "name_so" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "term_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "academic_year_school_id_id_key" ON "academic_year"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "academic_year_school_id_name_key" ON "academic_year"("school_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "term_school_id_id_key" ON "term"("school_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "term_academic_year_id_name_so_key" ON "term"("academic_year_id", "name_so");

-- CreateIndex
CREATE UNIQUE INDEX "term_academic_year_id_name_en_key" ON "term"("academic_year_id", "name_en");

-- AddForeignKey
ALTER TABLE "academic_year" ADD CONSTRAINT "academic_year_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "term" ADD CONSTRAINT "term_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "term" ADD CONSTRAINT "term_school_id_academic_year_id_fkey" FOREIGN KEY ("school_id", "academic_year_id") REFERENCES "academic_year"("school_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Date rules
-- ---------------------------------------------------------------------------

ALTER TABLE "academic_year" ADD CONSTRAINT academic_year_dates CHECK (start_date <= end_date);
ALTER TABLE "term" ADD CONSTRAINT term_dates CHECK (start_date <= end_date);

-- A School's years never overlap; a year's terms never overlap.
ALTER TABLE "academic_year" ADD CONSTRAINT academic_year_no_overlap
  EXCLUDE USING gist (school_id WITH =, daterange(start_date, end_date, '[]') WITH &&);
ALTER TABLE "term" ADD CONSTRAINT term_no_overlap
  EXCLUDE USING gist (academic_year_id WITH =, daterange(start_date, end_date, '[]') WITH &&);

-- Every term lies inside its year, checked from both sides: adding or moving a
-- term, and shortening a year.
CREATE FUNCTION term_inside_year() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'term' THEN
    IF NOT EXISTS (
      SELECT 1 FROM academic_year y
      WHERE y.id = NEW.academic_year_id
        AND NEW.start_date >= y.start_date AND NEW.end_date <= y.end_date
    ) THEN
      RAISE EXCEPTION 'TERM_OUTSIDE_YEAR' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM term t
    WHERE t.academic_year_id = NEW.id
      AND (t.start_date < NEW.start_date OR t.end_date > NEW.end_date)
  ) THEN
    RAISE EXCEPTION 'TERM_OUTSIDE_YEAR' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER term_inside_year BEFORE INSERT OR UPDATE ON "term"
  FOR EACH ROW EXECUTE FUNCTION term_inside_year();
CREATE TRIGGER year_contains_terms BEFORE UPDATE OF start_date, end_date ON "academic_year"
  FOR EACH ROW EXECUTE FUNCTION term_inside_year();

-- ---------------------------------------------------------------------------
-- Row-level security and privileges
-- ---------------------------------------------------------------------------

ALTER TABLE "academic_year" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "academic_year" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "academic_year"
  USING (school_id = app_current_school())
  WITH CHECK (school_id = app_current_school());

ALTER TABLE "term" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "term" FORCE ROW LEVEL SECURITY;
CREATE POLICY school_isolation ON "term"
  USING (school_id = app_current_school())
  WITH CHECK (school_id = app_current_school());

GRANT SELECT, INSERT, UPDATE, DELETE ON "academic_year", "term" TO dugsiye_app;
