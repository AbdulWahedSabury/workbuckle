# Production readiness decision

**Decision: NOT READY for production sign-off.** Critical and high-severity issues remain unresolved or could not be verified.

## Critical blockers

1. **Tenant transfer exposure:** changing a job's client currently changes which tenant can read its submitted applications and candidate data. Add a server-side restriction and regression coverage before release.
2. **Database isolation:** RLS is enabled without policies/forced enforcement, and the runtime DB role has not been verified as non-owner/non-`BYPASSRLS`. Application-level authorization does not satisfy the requested database boundary.

## High blockers

- Supabase CV bucket privacy and behavior of old public URLs are unverified.
- Production migration/schema state is unverified; prior supplied inventory reports an extra production migration/column.
- Production record integrity could not be queried.
- Backup/PITR and restore readiness have no evidence.
- Integration, security, migration replay, and query-performance tests could not run because PostgreSQL connections were blocked.

## Validation results

| Check | Result |
|---|---|
| Prisma schema validation | Pass |
| Prisma Client generation | Pass |
| TypeScript `npx tsc --noEmit` | Pass |
| Unit tests | Pass: 194 tests across 12 files |
| Static migration inventory | Pass: 60 ordered directories, all contain `migration.sql` |
| Schema DDL generation (`migrate diff --from-empty --to-schema`) | Pass; does not establish migration replay consistency |
| Integration tests | Blocked: 232 tests failed to connect to `127.0.0.1:5432` (`EPERM`) |
| Migration status | Blocked: Prisma schema engine could not reach configured database |
| Migration replay/schema drift | Not run; requires a disposable PostgreSQL instance and shadow database |
| Security/cross-tenant tests | Present in suite, but blocked with integration database |
| Query/index performance tests | Present in suite; blocked with integration database |
| Production data integrity | Not verified; no successful production read-only catalog/data query |
| Destructive operations | None executed |

## Other open product/operational work

- Candidate accounts are not self-registering or linked during job application; applications support guests.
- OAuth is not enabled; Auth.js token columns would be plaintext if it were added without another control.
- Production monitoring needs the health token, reachable DB/statistics views, host-specific pool budgeting, and configured alert thresholds.

## Release gate

Reassess only after: (1) fixing client reassignment isolation, (2) provisioning and testing the intended RLS runtime role/context/policies, (3) verifying private CV storage, (4) reconciling production migrations and data diagnostics, (5) confirming backup/PITR and a restore drill, and (6) passing integration/security/migration/performance suites against disposable PostgreSQL plus staging under production-like roles. No production migration or destructive action was performed for this audit.
