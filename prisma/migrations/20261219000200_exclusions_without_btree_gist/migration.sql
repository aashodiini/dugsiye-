-- Keep the "no overlapping dates" rules without the btree_gist extension.
-- Its library is unsigned, and Windows Smart App Control blocks it, which made
-- every insert into these tables fail. Range types have built-in GiST support,
-- so a range holding a single uuid does the job of "same id" exactly.
CREATE TYPE uuidrange AS RANGE (subtype = uuid);

ALTER TABLE "academic_year" DROP CONSTRAINT academic_year_no_overlap;
ALTER TABLE "term" DROP CONSTRAINT term_no_overlap;

ALTER TABLE "academic_year" ADD CONSTRAINT academic_year_no_overlap
  EXCLUDE USING gist (uuidrange(school_id, school_id, '[]') WITH &&, daterange(start_date, end_date, '[]') WITH &&);
ALTER TABLE "term" ADD CONSTRAINT term_no_overlap
  EXCLUDE USING gist (uuidrange(academic_year_id, academic_year_id, '[]') WITH &&, daterange(start_date, end_date, '[]') WITH &&);

DROP EXTENSION btree_gist;
