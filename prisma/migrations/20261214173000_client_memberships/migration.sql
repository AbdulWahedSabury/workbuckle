-- Client memberships: a user can belong to several clients, with a role in each.
-- Plan and later steps: prisma/CLIENT_MEMBERSHIPS.md.
--
-- What this does, in one transaction:
--   1. Creates the client_memberships table (new and empty, so plain CREATE INDEX is
--      instant; CONCURRENTLY is neither needed nor allowed inside this transaction).
--   2. Adds trigger users_sync_client_membership, which mirrors every later change of
--      users.client_id into client_memberships. It covers app instances still running
--      the previous release during the deploy, scripts, and seeds, so the two never drift.
--   3. Backfills one MANAGER membership per user with users.client_id set (MANAGER is
--      exactly what a client user could do before). Idempotent: ON CONFLICT DO NOTHING.
--   4. Stops the deploy (and rolls all of this back) if any users.client_id is left
--      without its membership.
--
-- Nothing is deleted or changed in existing tables: users.client_id stays as it is.
-- The trigger is created before the backfill and holds a lock on users until COMMIT,
-- so a user saved during the migration can't be missed.
--
-- Rollback (before the app depends on it):
--   DROP TRIGGER IF EXISTS users_sync_client_membership ON "users";
--   DROP FUNCTION IF EXISTS sync_client_membership();
--   DROP TABLE IF EXISTS "client_memberships";
--   DROP TYPE IF EXISTS "ClientMembershipRole";
--   npx prisma migrate resolve --rolled-back 20261214173000_client_memberships

BEGIN;

-- Give up instead of queueing behind a long query: a waiting lock request on users
-- would block every sign-in while it waits.
SET LOCAL lock_timeout = '5s';

CREATE TYPE "ClientMembershipRole" AS ENUM ('MANAGER', 'VIEWER');

CREATE TABLE "client_memberships" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "ClientMembershipRole" NOT NULL DEFAULT 'MANAGER',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_memberships_pkey" PRIMARY KEY ("id")
);

-- One membership per user per client; its leading column serves lookups by client.
CREATE UNIQUE INDEX "client_memberships_client_id_user_id_key" ON "client_memberships"("client_id", "user_id");
-- The signed-in user's clients, read on every panel request; also the user FK's index.
CREATE INDEX "client_memberships_user_id_idx" ON "client_memberships"("user_id");

ALTER TABLE "client_memberships" ADD CONSTRAINT "client_memberships_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_memberships" ADD CONSTRAINT "client_memberships_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Like every table: blocks Supabase's REST roles (see 20261104120000_enable_rls).
ALTER TABLE "client_memberships" ENABLE ROW LEVEL SECURITY;

-- Transitional dual-write, removed in phase 3 of prisma/CLIENT_MEMBERSHIPS.md.
-- Only acts when client_id actually changes:
--   set    -> add a MANAGER membership for the new client (kept as is if one exists)
--   moved  -> also remove the membership of the previous client (moving a user away
--             from a client revokes that client, as it did before)
--   null   -> remove the membership of the previous client
CREATE FUNCTION sync_client_membership() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.client_id IS NOT DISTINCT FROM NEW.client_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.client_id IS NOT NULL THEN
    DELETE FROM "client_memberships" WHERE client_id = OLD.client_id AND user_id = NEW.id;
  END IF;
  IF NEW.client_id IS NOT NULL THEN
    INSERT INTO "client_memberships" (id, client_id, user_id, role)
    VALUES (gen_random_uuid(), NEW.client_id, NEW.id, 'MANAGER')
    ON CONFLICT (client_id, user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER users_sync_client_membership
  AFTER INSERT OR UPDATE OF client_id ON "users"
  FOR EACH ROW EXECUTE FUNCTION sync_client_membership();

-- Backfill. created_at is when the membership row was made, not when the user was
-- linked (that was never recorded).
INSERT INTO "client_memberships" (id, client_id, user_id, role)
SELECT gen_random_uuid(), u.client_id, u.id, 'MANAGER'
FROM "users" u
WHERE u.client_id IS NOT NULL
ON CONFLICT (client_id, user_id) DO NOTHING;

-- Guard: every legacy link must now be a membership, or nothing above is kept.
DO $$
DECLARE
  missing BIGINT;
BEGIN
  SELECT count(*) INTO missing
  FROM "users" u
  WHERE u.client_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "client_memberships" m WHERE m.client_id = u.client_id AND m.user_id = u.id
    );
  IF missing > 0 THEN
    RAISE EXCEPTION 'client_memberships backfill incomplete: % user(s) with client_id have no membership', missing
      USING HINT = 'The whole migration was rolled back. Run prisma/diagnostics/client-memberships.sql.';
  END IF;
END
$$;

COMMIT;
