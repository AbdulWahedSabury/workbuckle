# Background processing and transactional outbox

Workbuckle uses PostgreSQL as its durable queue. The current scale and existing database-backed embedding/matching work tables do not justify adding Redis/BullMQ; a separate broker would add another failure and operations domain without improving transaction coupling.

## Delivery model

`outbox_events` is written in the same PostgreSQL transaction as the domain write. Triggers enqueue candidate CV work when a CV is attached/replaced, job indexing when a job is created or its indexed source fields change, and application notifications when an application is created. Application status transitions and manual profile-email retries insert email events through Prisma in their transaction. Contact-form and talent-pool contact emails are persisted as outbox events before the request reports success.

Events have an identifier, type, aggregate identifier, JSON payload, status, attempt count, due time, creation time, and processed time. Payloads for CV and job work contain identifiers only. Contact-email payloads include the message needed for delivery; outbox tables have RLS enabled, no Data API policies, and direct Data API grants revoked. The worker never logs event payloads, CV content, contact details, email bodies, access tokens, or provider errors.

`pnpm run outbox:worker -- --yes --batch-size=10` starts the standalone worker. It claims bounded batches with `FOR UPDATE SKIP LOCKED`, renews a processing lease while a handler is active, and reclaims expired leases after restart. Run it under a process supervisor or as a scheduled worker task. `--once` drains one batch and exits. AI parsing, CV extraction, profile generation, embeddings, matching, and queued notification emails are not executed in Next.js request handlers.

On Vercel, which has no long-running process, `vercel.json` schedules `GET /api/cron/outbox` every minute instead. Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; without a matching `CRON_SECRET` environment variable the route answers 404 and processes nothing, so set it in the project's Production environment before deploying. Each run drains the outbox and the AI matching queue in batches of 3 for up to 40 seconds (`maxDuration` 60). Work cut off by the timeout keeps its lease and is reclaimed by a later run. Running the standalone worker alongside the cron is safe (`SKIP LOCKED`).

Failures are retried with exponential backoff capped at one day. Eight failed attempts move an event to `DEAD`; public matching requests are marked failed as well. A handler receipt is unique by event and consumer. Handlers use stable writes/upserts or existing content hashes so a crash after a side effect but before recording the receipt can safely run the handler again. SMTP cannot offer true exactly-once delivery; stable `Message-ID` values reduce duplicate risk, and profile email sends check the stored sent timestamp before retrying.

## Event handlers

| Event | Work |
|---|---|
| `candidate.cv.process` | Download/extract CV text, parse/anonymize candidate profile, generate/reuse embedding, then drain matching work |
| `job.index` | Generate/reuse job embedding, then drain matching work |
| `ai.match.process` | Drain the versioned AI matching queue |
| `public.match.process` | Rank open jobs from the current stored candidate vector and complete the short-lived public result request. With `cvPath` in the payload (the email is already on file), rank from that uploaded CV instead and then delete it; the profile is not changed |
| `talent.search.embed` | Generate/reuse a persistent semantic search vector for talent-pool searches |
| `application.notify` | Idempotently create the panel alert |
| `application.profile-email` | Send a submitted candidate profile email |
| `contact.email.send`, `talent.contact.email` | Deliver validated website/talent-pool contact emails |

The public matching form receives a random 256-bit bearer token, stored only as a SHA-256 hash in `public_match_requests`. The browser sends it in the `Authorization` header (not the URL); the polling endpoint returns only the match request result, has `Cache-Control: no-store`, and expires the request after 24 hours. Talent-pool semantic search also queues first-time query embeddings and reuses a stored vector for repeated searches and pagination.

## Monitoring and operator actions

The worker prints JSON counters by batch and pending status/type/oldest event time for the outbox, plus pending status counts for the existing embedding and matching queues. Alert on any `DEAD` rows, sustained `FAILED` rows, and queue age exceeding the service's latency target. A safe backlog summary query is:

```sql
SELECT status, event_type, count(*) AS events, min(created_at) AS oldest_event
FROM outbox_events
WHERE status <> 'COMPLETE'
GROUP BY status, event_type
ORDER BY status, event_type;
```

Inspect a dead event by id and type without selecting its payload into logs. After fixing the underlying issue, an operator can retry a specific event while retaining its history in `attempts` only if they lower that counter; the usual manual retry is:

```sql
UPDATE outbox_events
SET status = 'PENDING', attempts = 0, available_at = now(), started_at = NULL, last_error = NULL
WHERE id = '<event-uuid>' AND status = 'DEAD';
```

Restrict this action to database operators. Do not copy payload JSON into tickets or logs. Configure retention/archival for completed events and expired public requests after the organization's audit and privacy retention period is established.

## Deployment and existing records

Apply migration `20261214220000_transactional_outbox` before deploying the worker. The migration adds tables and triggers; it does not rewrite or delete existing data and does not synchronously call any AI service. New and changed records are captured automatically. To queue older candidates/jobs, use the existing bounded `embeddings:backfill` workflow, then let the outbox worker process new work; do not run the AI backfill from a request handler.

Outbox events are at-least-once. Database effects are idempotent through event receipts, stable event IDs, and content hashes. External SMTP delivery has an unavoidable ambiguity if a worker crashes after the mail server accepts a message but before the database commit; stable message IDs and the profile sent marker reduce, but cannot eliminate, that case without a provider that supports idempotency keys.
