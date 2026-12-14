# Client memberships and the removal of `users.client_id`

A user can belong to several clients, with a role in each (`client_memberships`).
`users.client_id` (one client per user) is deprecated and removed in four phases.
Each phase ships on its own, and each can be rolled back.

## How access works now (phase 1)

- **Agency staff** (`ADMIN`, `VIEWER`) see every client. Memberships don't apply to them.
- **Client logins** (`EMPLOYER`) see only the clients they have a membership of. They see
  those clients' jobs, and only the applications already submitted to them.
- **Per-client role:**
  - `MANAGER` can record interviews, hire and reject.
  - `VIEWER` can only read.
  - Every membership created from `users.client_id` is `MANAGER`, which is exactly
    what a client login could do before.
- **The only source of access is `client_memberships`.** It is loaded fresh on every
  request by `loadPanelUser` (`lib/admin/panel-user.ts`) and applied in
  `lib/admin/scope.ts`:
  - `jobScope` and `applicationScope` filter every client-visible query.
  - `canManageForClient` checks the role.
  - `requireApplicationManager` guards every client-side write.
- **`users.client_id` is never read for access.** `PanelUser` doesn't load it.
  `tests/integration/tenant-isolation.test.ts` checks that the column on its own
  grants nothing.

### Records each kind of user can see

| Data | Client login | Enforced by |
|---|---|---|
| Jobs | Their clients' jobs only | `jobScope` |
| Job applications | Their clients' jobs, once submitted | `applicationScope`, `requireApplicationManager` |
| Candidates | Only through a visible application. Never the talent pool, and never their other applications | `getApplication`, section rules in `lib/auth/roles.ts` |
| Clients, users, site settings | No access | `requireView` / `requireAdmin` |
| Notifications (agency-wide feed) | No access | Section rule, checked in both API routes |

Filters such as `?job=<id>` or a search only narrow a scoped query. They can't widen it,
because every query passes through `scoped()`.

### Keeping `users.client_id` and memberships in sync (phase 1 only)

The user form still saves one client into `users.client_id`. The trigger
`users_sync_client_membership` mirrors every change of that column into memberships:

- **Client set:** adds a `MANAGER` membership for the new client. If the user already
  has a membership there, it is kept with its role.
- **Client changed:** also removes the membership of the previous client, as before.
- **Client cleared:** removes the membership of the previous client.

This also covers app instances still on the previous release during a deploy, scripts,
seeds, and the e2e fixtures.

## Phase 1: deploy (this change)

1. **Before deploying.** Run `prisma/diagnostics/client-memberships.sql` sections 1 and 2
   against production. It is read-only. It shows how many memberships the backfill will
   create, and which client logins have no client.
2. **HUMAN GATE.** Someone approves applying `20261214173000_client_memberships` to
   production. It creates the table, the trigger and the backfill in one transaction,
   with `lock_timeout = 5s` on `users`. It rolls back by itself if any legacy link is
   left without a membership.
3. **Deploy the app.** The order is safe both ways:
   - The previous release keeps reading `users.client_id`, which is unchanged.
   - The new release reads memberships, which are filled before it starts.
4. **After deploying.** Run the diagnostics again. Sections 3 and 4 must return no rows,
   and the trigger must show `enabled = O`.

**Rollback.**
- To roll back the app only: redeploy the previous release. Nothing else is needed,
  because the column is untouched.
- To roll back the database as well: use the statements in the migration's header.

### Drift

If diagnostics section 3 ever returns rows (the trigger was disabled or dropped by
hand), re-create the missing memberships. The statement only adds rows, and is safe to
run again:

```sql
INSERT INTO client_memberships (id, client_id, user_id, role)
SELECT gen_random_uuid(), u.client_id, u.id, 'MANAGER'
FROM users u
WHERE u.client_id IS NOT NULL
ON CONFLICT (client_id, user_id) DO NOTHING;
```

## Phase 2: manage memberships directly (needs a product decision)

**Goal:** stop writing `users.client_id`.

1. Replace the single "Client" select in the user form (`components/admin/UserForm.tsx`,
   `schemas/AdminSchemas.ts`, `lib/admin/actions/users.ts`) with a list of memberships:
   a client and a role for each.
   - The actions write `client_memberships` inside a transaction.
   - The actions set `users.client_id` to null.
2. Switch the remaining readers of the `Client.users` / `User.client` relations to
   memberships. At the time of writing:
   - `lib/admin/queries.ts` `userListSelect`: the Users list shows the legacy client.
   - `app/(admin)/admin/(panel)/users/[id]/edit/page.tsx`
3. Decide whether a client login needs a "current client" switcher in the panel. Until
   then, a user who belongs to several clients sees all of them together.
4. Check before moving on:
   - `grep -rn "clientId\|\.client\b\|users:" lib app components`: nothing that reads
     the legacy relation.
   - Diagnostics section 1 still counts the old links. They stay until phase 4.

**Rollback:** redeploy phase 1. The trigger is still in place.

## Phase 3: drop the trigger (one release after phase 2)

**Precondition:** no deployed code writes `users.client_id`. In production, check that
`n_tup_upd` on `users` doesn't increase while nobody edits `client_id`. Also confirm the
deploy history.

Run this migration:

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS users_sync_client_membership ON "users";
DROP FUNCTION IF EXISTS sync_client_membership();
COMMIT;
```

**Rollback:** re-create the function and trigger from `20261214173000`.

## Phase 4: drop the column (one release after phase 3)

**Preconditions:**
- Diagnostics sections 3 and 3b return no rows.
- Every client login has the memberships the business expects. Review this with the
  agency.
- A database backup has been taken, and is recent enough to restore from.

1. **HUMAN GATE.** Someone approves the archive and drop below.
2. **Archive the old values.** They are small (one uuid per linked user):
   ```sql
   CREATE TABLE users_client_id_archive AS
     SELECT id AS user_id, client_id, now() AS archived_at FROM users WHERE client_id IS NOT NULL;
   ALTER TABLE users_client_id_archive ENABLE ROW LEVEL SECURITY;
   ```
3. **Migration A** (the only statement in its file, because CONCURRENTLY can't run in a
   transaction):
   `DROP INDEX CONCURRENTLY IF EXISTS "users_client_id_idx";`
4. **Migration B.** This changes only the catalog: there is no table rewrite, and the
   brief lock is bounded by the timeout.
   ```sql
   BEGIN;
   SET LOCAL lock_timeout = '5s';
   ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_client_id_fkey";
   ALTER TABLE "users" DROP COLUMN IF EXISTS "client_id";
   COMMIT;
   ```
5. **Remove the code that used the column:**
   - `clientId` and `client` from `User`, and `users` from `Client`, in `schema.prisma`.
   - The `clientId` field from forms, schemas and tests.
   - The `client_id` reference in `prisma/diagnostics/client-memberships.sql`.
6. Drop `users_client_id_archive` after an agreed retention period.

**Rollback:**
1. Re-add the column: `ALTER TABLE users ADD COLUMN client_id UUID`. It is nullable,
   so no rewrite happens.
2. Re-add the foreign key `NOT VALID`.
3. Repopulate the column from the archive.
4. Validate the foreign key.

## Known limits (phase 1)

- **No UI for several memberships yet.** A second membership, or a `VIEWER` role, can
  only be set in the database until phase 2 ships.
- **A user who belongs to several clients sees them in one combined list.** The jobs
  list shows the client name on each row.
- **Changing the client in the user form removes the previous client's membership**,
  including a role set by hand. This matches the old one-client behaviour.
- **A client login reading a submitted application also gets the candidate's own
  profile fields**, including `cvText` and `talentProfile` (`getApplication`). These
  belong to the candidate, not to another client, but the selection could be narrowed
  to the fields the client page shows.
- **The candidate's status can be `hired`** when they were hired through another
  client. That reveals the hire, though not which client hired them.
