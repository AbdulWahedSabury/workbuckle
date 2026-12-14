-- Structured salary, step 2 of 2: validate the CHECKs from 20261214140000.
--
-- The columns were added empty, so no existing row can fail. VALIDATE takes a
-- SHARE UPDATE EXCLUSIVE lock (reads and writes continue). Nothing is changed.

ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_range_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_currency_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_period_check";
ALTER TABLE "jobs" VALIDATE CONSTRAINT "jobs_salary_amount_context_check";
