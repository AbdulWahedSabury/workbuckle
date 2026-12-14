-- Preserve application history while allowing exact before/after snapshots for
-- nullable notes, feedback, and interview dates. Existing values are unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "application_events"
  ALTER COLUMN "from_value" TYPE TEXT,
  ALTER COLUMN "to_value" TYPE TEXT,
  ALTER COLUMN "to_value" DROP NOT NULL;
COMMIT;
