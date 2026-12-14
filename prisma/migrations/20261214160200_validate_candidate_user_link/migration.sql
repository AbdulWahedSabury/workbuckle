-- Candidate ↔ User, step 3 of 3: verify the unique index and validate the foreign key.
--
-- The guard stops the deploy if step 2 left a missing or INVALID index, because then
-- "one profile per user" is not guaranteed. It changes nothing. To recover:
--   1. DROP INDEX CONCURRENTLY IF EXISTS "candidates_user_id_key";
--   2. npx prisma migrate resolve --rolled-back 20261214160200_validate_candidate_user_link
--   3. Run the CREATE UNIQUE INDEX CONCURRENTLY statement from step 2 by hand.
--   4. npx prisma migrate deploy
--
-- VALIDATE CONSTRAINT scans candidates without blocking reads or writes.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index
    WHERE indexrelid = to_regclass('"candidates_user_id_key"') AND indisunique AND indisvalid AND indisready
  ) THEN
    RAISE EXCEPTION 'candidates_user_id_key is missing or INVALID (failed concurrent build)'
      USING HINT = 'Nothing was changed by this check. See the recovery steps in this migration file.';
  END IF;
END
$$;

ALTER TABLE "candidates" VALIDATE CONSTRAINT "candidates_user_id_fkey";
