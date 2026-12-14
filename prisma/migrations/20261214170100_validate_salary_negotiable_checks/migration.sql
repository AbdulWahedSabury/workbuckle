-- Structured salary, step 4: validate the CHECKs from 20261214170000.
--
-- VALIDATE takes a SHARE UPDATE EXCLUSIVE lock: reads and writes continue while
-- it scans. Nothing is changed. If it fails, a row was written by something other
-- than the app between the two migrations: find it with prisma/diagnostics/salary.sql
-- (section 2) and fix it by hand, then run `prisma migrate deploy` again.

ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_period_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_negotiable_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_shape_check";
