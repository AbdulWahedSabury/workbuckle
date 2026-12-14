-- Client memberships diagnostics. READ-ONLY: every statement is a SELECT.
--
-- Run before deploying 20261214173000_client_memberships (sections 1-2 show what the
-- backfill will create), after it (sections 3-5 must return no rows), and before each
-- phase of prisma/CLIENT_MEMBERSHIPS.md. Output is ids, emails of panel logins, roles
-- and counts only.
--
--   psql "$DATABASE_URL" -X -f prisma/diagnostics/client-memberships.sql
--
-- The read-only transaction makes the server refuse any write, should this file
-- ever be edited by mistake.

BEGIN READ ONLY;

-- ─── 1. Legacy links the backfill turns into memberships ───────────────────────
-- One row per role. Expected: only EMPLOYER. Other roles with a client_id are data
-- drift (the user form clears client_id for them); they get a membership too, which
-- grants nothing, because only EMPLOYER users are scoped by membership.
SELECT u.role, count(*) AS users_with_client_id
FROM users u
WHERE u.client_id IS NOT NULL
GROUP BY u.role
ORDER BY u.role;

-- ─── 2. EMPLOYER logins with no legacy client ──────────────────────────────────
-- They see nothing before the migration and get no membership from it. Link them in
-- the user form or set them to "No access". (After the migration, section 3b lists
-- client logins without any membership.)
SELECT u.id, u.email, u.created_at
FROM users u
WHERE u.role = 'EMPLOYER' AND u.client_id IS NULL
ORDER BY u.created_at;

-- Sections 3-6 need the table; before the migration they stop with "relation does not
-- exist", which is expected.

-- ─── 3. Drift: a legacy link without its membership ────────────────────────────
-- Expected: no rows (the trigger and the migration guard keep it so). If rows appear,
-- the trigger is missing or disabled: check section 6, then re-add the memberships with
-- the remediation statement in prisma/CLIENT_MEMBERSHIPS.md ("Drift").
SELECT u.id AS user_id, u.email, u.role, u.client_id
FROM users u
WHERE u.client_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM client_memberships m WHERE m.user_id = u.id AND m.client_id = u.client_id);

-- ─── 3b. Client logins without any membership (they see nothing) ──────────────
SELECT u.id, u.email, u.created_at
FROM users u
WHERE u.role = 'EMPLOYER'
  AND NOT EXISTS (SELECT 1 FROM client_memberships m WHERE m.user_id = u.id)
ORDER BY u.created_at;

-- ─── 4. Duplicates (the unique index forbids them; checked anyway) ─────────────
SELECT client_id, user_id, count(*) FROM client_memberships GROUP BY 1, 2 HAVING count(*) > 1;

-- ─── 5. Memberships of non-client accounts ─────────────────────────────────────
-- Harmless (staff are not scoped by membership), but review before phase 2.
SELECT m.user_id, u.email, u.role, m.client_id, m.role AS membership_role
FROM client_memberships m JOIN users u ON u.id = m.user_id
WHERE u.role <> 'EMPLOYER'
ORDER BY u.email;

-- ─── 6. Summary, and the sync trigger's state ──────────────────────────────────
-- users_per_client > 1 and clients_per_user > 1 are both allowed.
SELECT
  (SELECT count(*) FROM client_memberships) AS memberships,
  (SELECT count(*) FROM client_memberships WHERE role = 'MANAGER') AS managers,
  (SELECT count(*) FROM client_memberships WHERE role = 'VIEWER') AS viewers,
  (SELECT count(*) FROM (SELECT user_id FROM client_memberships GROUP BY 1 HAVING count(*) > 1) s) AS users_in_several_clients;

-- Expected after the migration, until phase 3: one row, enabled = 'O' (origin, i.e. on).
SELECT tgname, tgenabled AS enabled FROM pg_trigger WHERE tgname = 'users_sync_client_membership';

COMMIT;
