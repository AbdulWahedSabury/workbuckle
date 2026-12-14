-- Data integrity, step 1 of 2: CHECK constraints added NOT VALID.
--
-- NOT VALID means Postgres enforces them on every INSERT and UPDATE from now on,
-- but does not scan the rows already there. Each ALTER needs only a brief
-- ACCESS EXCLUSIVE lock (no table scan, no rewrite). Existing rows are checked
-- and validated in the next migration (20261214120100), which fails safely with
-- a count of offending rows instead of changing or deleting anything.
--
-- No data is modified. Prisma's schema language cannot express CHECK
-- constraints; they live only in SQL and are documented in prisma/CONSTRAINTS.md.
--
-- Allowed values mirror schemas/AdminSchemas.ts (JOB_STATUSES,
-- APPLICATION_STATUSES, INTERVIEW_STATUSES). Change both together.

BEGIN;

-- Give up instead of queueing behind a long query: a waiting ACCESS EXCLUSIVE
-- request would block every other query on the table while it waits.
SET LOCAL lock_timeout = '5s';

-- Case-insensitive email uniqueness: every email is stored lower-case and trimmed
-- (the app already normalises in Zod), so the existing unique indexes
-- users_email_key and candidates_email_key also reject "A@x.com" next to "a@x.com".
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_normalized_check"
  CHECK ("email" = lower(btrim("email"))) NOT VALID;

ALTER TABLE "candidates"
  ADD CONSTRAINT "candidates_email_normalized_check"
  CHECK ("email" = lower(btrim("email"))) NOT VALID;

-- Job status: draft | published | closed.
ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_status_check"
  CHECK ("status" IN ('draft', 'published', 'closed')) NOT VALID;

-- Hiring capacity: at least one opening, never negative, never over-filled.
ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_positions_check"
  CHECK ("total_positions" >= 1 AND "filled_positions" >= 0 AND "filled_positions" <= "total_positions") NOT VALID;

-- Application pipeline stage.
ALTER TABLE "job_applications"
  ADD CONSTRAINT "job_applications_status_check"
  CHECK ("status" IN ('pending', 'under_review', 'shortlisted', 'submitted', 'interview', 'rejected', 'hired', 'cancelled')) NOT VALID;

-- Employer interview state.
ALTER TABLE "job_applications"
  ADD CONSTRAINT "job_applications_interview_status_check"
  CHECK ("interview_status" IN ('not_scheduled', 'scheduled', 'completed', 'passed', 'failed', 'cancelled')) NOT VALID;

COMMIT;
