-- Candidate ↔ User, step 1 of 3: the optional link column and its foreign key.
--
-- Every existing candidate stays a guest (user_id NULL). No account is created, no
-- other column is touched, and job_applications is not involved.
--
-- A nullable column without a default only changes the catalog (no table rewrite).
-- NOT VALID skips scanning the rows already there; new writes are checked at once.
-- Step 2 (20261214160100) adds the unique index, step 3 (20261214160200) validates.
--
-- ON DELETE RESTRICT: a user who owns a candidate profile can't be deleted, so an
-- account removal never silently orphans or deletes a person's applications.

BEGIN;

-- Give up instead of queueing behind a long query: a waiting ACCESS EXCLUSIVE
-- request would block every other query on the table while it waits.
SET LOCAL lock_timeout = '5s';

ALTER TABLE "candidates" ADD COLUMN "user_id" UUID;

ALTER TABLE "candidates"
  ADD CONSTRAINT "candidates_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

COMMIT;
