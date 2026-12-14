# Security audit

## Findings by severity

### Critical — tenant ownership can change for submitted applications

`updateJob` allows an administrator to change `clientId` without checking existing submitted applications. Application visibility is derived from the job's current client, so reassigning a job transfers access to its candidate PII, CV route, screening notes, and hiring history to the new client and removes it from the old client. This is present in `lib/admin/actions/jobs.ts`; no regression test or application snapshot prevents the transfer. Resolve the ownership policy and block/record transfers before production use.

### High — PostgreSQL RLS is not an application isolation boundary

Many tables have RLS enabled, but migrations define no policies and do not force RLS. The existing migration comments state Prisma uses the table owner. The production role was not verified. App-level authorization is present, but a database role that owns tables or has `BYPASSRLS` bypasses RLS. A dedicated `NOBYPASSRLS` runtime role, transaction-local context, policies, and pooled-transaction tests are still required before RLS can be claimed as protection.

### High — CV bucket privacy and old object URLs are unverified

New uploads store internal `private://` references and authorized routes issue 60-second signed URLs. The Supabase bucket setting was not inspected or changed. Legacy rows may contain permanent public URLs, and the code still resolves them. Confirm the bucket is private and test anonymous denial and signed-link expiration on staging. Until then, confidentiality of old objects is unproven.

### High — production schema/migration state and data integrity are unverified

`prisma migrate status` failed to connect. A prior supplied inventory reported a production-only `20261118120000_candidate_cover_letter` migration and `candidates.cover_letter` column absent from this repository. No production catalog/data query succeeded in this audit. Do not claim production records intact or deploy migrations until that drift and integrity diagnostics are reconciled.

### High — backup and restore readiness is unverified

No backup/PITR configuration, retention guarantee, or successful restore test is evidenced in source. Confirm provider settings and complete a restore drill before database migrations or relying on current recovery assumptions.

### Medium — candidate self-registration/account claim is not implemented

Guest applications are supported. Independent candidate registration is not present: no public registration route/provider is found, the Credentials authorize path accepts panel roles only, and `linkCandidateToUser` has no production caller. Job applications do not create or link a user account. If candidate accounts are an approved product requirement, implement verified-email ownership before exposing profile/CV access.

### Medium — OAuth token fields are plaintext if OAuth is added

Auth.js `Account` contains access/refresh/ID-token text columns. No OAuth provider is currently configured. Encrypt tokens with a managed key and restrict access before enabling OAuth.

## Controls confirmed in source

- Passwords use salted scrypt; current parameters and login limits are documented in the earlier security review.
- Client user role/membership is reloaded server-side. Employer job/application reads and actions apply membership scopes. Those cross-tenant integration tests could not execute because test PostgreSQL was unavailable.
- Guest application support and unique nullable candidate/user ownership are encoded in schema and tests; candidate/user integration tests also could not execute.
- Raw SQL in production source uses tagged Prisma templates; no unsafe raw SQL calls were found in production code during the prior audit.
- New CV routes require server-side authorization before issuing short-lived signed links. New `cvUrl` values are internal locators.

## Audit execution

Unit tests pass. Integration/security tests are blocked by `EPERM 127.0.0.1:5432`; production catalog checks are blocked by a Prisma schema-engine connection error. This is a source review plus local static validation, not a penetration test or production security certification.
