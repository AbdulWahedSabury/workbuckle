# Application workflow and audit trail

## Existing state model

The values are constrained by `job_applications_status_check` and mirrored in
`schemas/AdminSchemas.ts`:

- `pending`, `under_review`, `shortlisted`, and `submitted` are agency-managed stages.
- `interview` is entered when an employer schedules or completes an interview while
  the application is submitted. The interview result itself never hires or rejects.
- `rejected` is a decision stage. The agency may use the existing status menu to move an
  application back into a manual stage if it is reconsidered.
- `hired` is set only by the explicit hiring action and is final.
- `cancelled` is set automatically when the same candidate is hired for another job and
  is final. It cannot be reopened from the status action.

The existing admin status menu permits movement among the manual stages, including
moving an application back. `submitted` still requires screening notes and a reachable
client; it also records the first `submitted_at` and queues the client profile email.
Employers may decide only applications at `submitted` or `interview`. The role checks and
client/job scope are enforced server-side. Hiring is an explicit action, not an interview
status side effect.

## Capacity and transactions

`hireApplication` runs in one Prisma transaction: it claims the candidate, compare-and-
sets the application status, increments `jobs.filled_positions` only while it is below
`total_positions`, closes a full job, cancels the candidate's other active applications,
and writes all related history rows. Any failed claim rolls back all writes. The database
check `jobs_positions_check` is the final bound on capacity. Existing integration tests
cover same-application races, two candidates racing for one position, two jobs racing for
one candidate, and multi-position races.

## Audit history

`application_events` is the action-level event log and records actor, previous value,
new value, and database timestamp. Application actions append rows; there is no separate
UI action that edits or deletes event rows. Automatic cancellation has a null actor; the
event note explains the reason. The `(application_id, created_at)` index supports the
detail page's newest-first timeline by scanning the B-tree backward, and `actor_id` is
indexed for audit lookup.

Changes to application status, interview status/date/notes, employer feedback, and
screening notes are recorded transactionally with the row update. Concurrent interview
or screening-note writes compare the values originally read before writing history, so a
stale update does not create an inaccurate audit event. Contact fields copied to
`job_applications.legacy_*` are per-application snapshots; changing the candidate's
current profile does not rewrite those historical values.

The migration `20261214230000_application_history_audit` widens the event values to text
and allows a null new value so clearing nullable notes or dates can be represented. It
does not delete or rewrite historical event data.
