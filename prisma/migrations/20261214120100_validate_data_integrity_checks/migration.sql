-- Data integrity, step 2 of 2: validate the CHECK constraints from
-- 20261214120000 against the rows that already exist.
--
-- VALIDATE CONSTRAINT scans the table under a SHARE UPDATE EXCLUSIVE lock, which
-- does not block reads or writes. Nothing is changed or deleted here.
--
-- If any existing row breaks a rule, the guard below stops the migration before
-- validating anything and reports how many rows break each rule. The constraints
-- from step 1 stay in place (still enforcing new writes). To continue:
--   1. Run prisma/diagnostics/data-integrity.sql (read-only) to list the rows.
--   2. Fix them by hand, following prisma/CONSTRAINTS.md. Never delete automatically.
--   3. npx prisma migrate resolve --rolled-back 20261214120100_validate_data_integrity_checks
--   4. npx prisma migrate deploy
--
-- No explicit BEGIN/COMMIT: the guard only reads, and each VALIDATE changes no
-- data and is a no-op when re-run. A wrapping transaction would also replace the
-- guard's message with "current transaction is aborted" in Prisma's output.

DO $$
DECLARE
  problems TEXT := '';
  n BIGINT;
BEGIN
  SELECT count(*) INTO n FROM "users" WHERE "email" <> lower(btrim("email"));
  IF n > 0 THEN problems := problems || format(E'\n  users_email_normalized_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "candidates" WHERE "email" <> lower(btrim("email"));
  IF n > 0 THEN problems := problems || format(E'\n  candidates_email_normalized_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "jobs" WHERE "status" NOT IN ('draft', 'published', 'closed');
  IF n > 0 THEN problems := problems || format(E'\n  jobs_status_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "jobs"
  WHERE NOT ("total_positions" >= 1 AND "filled_positions" >= 0 AND "filled_positions" <= "total_positions");
  IF n > 0 THEN problems := problems || format(E'\n  jobs_positions_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "job_applications"
  WHERE "status" NOT IN ('pending', 'under_review', 'shortlisted', 'submitted', 'interview', 'rejected', 'hired', 'cancelled');
  IF n > 0 THEN problems := problems || format(E'\n  job_applications_status_check: %s rows', n); END IF;

  SELECT count(*) INTO n FROM "job_applications"
  WHERE "interview_status" NOT IN ('not_scheduled', 'scheduled', 'completed', 'passed', 'failed', 'cancelled');
  IF n > 0 THEN problems := problems || format(E'\n  job_applications_interview_status_check: %s rows', n); END IF;

  IF problems <> '' THEN
    RAISE EXCEPTION 'Migration stopped: existing rows break these rules:%', problems
      USING HINT = 'Nothing was changed. Run prisma/diagnostics/data-integrity.sql and follow prisma/CONSTRAINTS.md.';
  END IF;
END $$;

ALTER TABLE "users" VALIDATE CONSTRAINT "users_email_normalized_check";
ALTER TABLE "candidates" VALIDATE CONSTRAINT "candidates_email_normalized_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_status_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_positions_check";
ALTER TABLE "job_applications" VALIDATE CONSTRAINT "job_applications_status_check";
ALTER TABLE "job_applications" VALIDATE CONSTRAINT "job_applications_interview_status_check";
