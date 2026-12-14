BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TYPE "OutboxEventStatus" AS ENUM ('PENDING', 'PROCESSING', 'FAILED', 'COMPLETE', 'DEAD');

CREATE TABLE "outbox_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_type" VARCHAR(120) NOT NULL,
  "aggregate_id" VARCHAR(200) NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "OutboxEventStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMPTZ(3),
  "started_at" TIMESTAMPTZ(3),
  "last_error" VARCHAR(300),
  CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "outbox_events_type_check" CHECK (btrim("event_type") <> ''),
  CONSTRAINT "outbox_events_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "outbox_events_payload_object_check" CHECK (jsonb_typeof("payload") = 'object')
);
CREATE INDEX "outbox_events_claim_idx" ON "outbox_events"("status", "available_at", "created_at")
  WHERE "status" IN ('PENDING', 'FAILED', 'PROCESSING');
CREATE INDEX "outbox_events_type_created_idx" ON "outbox_events"("event_type", "created_at" DESC);

CREATE TABLE "outbox_deliveries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "consumer" VARCHAR(120) NOT NULL,
  "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outbox_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "outbox_deliveries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "outbox_events"("id") ON DELETE CASCADE,
  CONSTRAINT "outbox_deliveries_event_consumer_key" UNIQUE ("event_id", "consumer")
);

CREATE TABLE "public_match_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL REFERENCES "candidates"("id") ON DELETE CASCADE,
  "token_hash" VARCHAR(64) NOT NULL,
  "locale" VARCHAR(10) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "result" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "public_match_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "public_match_requests_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "public_match_requests_status_check" CHECK ("status" IN ('pending', 'complete', 'failed')),
  CONSTRAINT "public_match_requests_result_object_check" CHECK ("result" IS NULL OR jsonb_typeof("result") = 'object')
);
CREATE INDEX "public_match_requests_status_created_idx" ON "public_match_requests"("status", "created_at");
CREATE INDEX "public_match_requests_candidate_created_idx" ON "public_match_requests"("candidate_id", "created_at");

CREATE TYPE "TalentSearchStatus" AS ENUM ('PENDING', 'COMPLETE', 'FAILED');
CREATE TABLE "talent_search_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "query_hash" VARCHAR(64) NOT NULL,
  "query" VARCHAR(500) NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "model_version" VARCHAR(80) NOT NULL,
  "embedding" vector(384),
  "status" "TalentSearchStatus" NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "talent_search_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "talent_search_requests_query_hash_key" UNIQUE ("query_hash")
);
CREATE INDEX "talent_search_requests_status_created_idx" ON "talent_search_requests"("status", "created_at");

CREATE FUNCTION "emit_outbox_event"(p_type TEXT, p_aggregate TEXT, p_payload JSONB) RETURNS UUID
LANGUAGE SQL SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO "outbox_events" ("event_type", "aggregate_id", "payload")
  VALUES (p_type, p_aggregate, p_payload)
  RETURNING "id"
$$;

-- Persist CV work in the same transaction as the candidate write. Payloads only
-- contain entity identifiers; CV text, contact data, tokens, and file bytes stay out.
CREATE FUNCTION "outbox_candidate_cv_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."cv_url" IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM "emit_outbox_event"('candidate.cv.process', NEW."id"::text, jsonb_build_object('candidateId', NEW."id"));
    ELSIF OLD."cv_url" IS DISTINCT FROM NEW."cv_url" OR OLD."cv_path" IS DISTINCT FROM NEW."cv_path" THEN
      PERFORM "emit_outbox_event"('candidate.cv.process', NEW."id"::text, jsonb_build_object('candidateId', NEW."id"));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "candidates_outbox_cv_insert" AFTER INSERT ON "candidates"
FOR EACH ROW EXECUTE FUNCTION "outbox_candidate_cv_changed"();
CREATE TRIGGER "candidates_outbox_cv_update" AFTER UPDATE OF "cv_url", "cv_path" ON "candidates"
FOR EACH ROW EXECUTE FUNCTION "outbox_candidate_cv_changed"();

-- Every new/changed job is re-indexed off-request. The worker reads the current
-- job row at execution time, so bursts of edits are safely coalesced by idempotent indexing.
CREATE FUNCTION "outbox_job_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "emit_outbox_event"('job.index', NEW."id"::text, jsonb_build_object('jobId', NEW."id"));
  RETURN NEW;
END;
$$;
CREATE TRIGGER "jobs_outbox_insert" AFTER INSERT ON "jobs"
FOR EACH ROW EXECUTE FUNCTION "outbox_job_changed"();
CREATE TRIGGER "jobs_outbox_source_update"
AFTER UPDATE OF "title", "experience", "requirements", "responsibilities", "description", "position_id", "type_id", "job_category_id"
ON "jobs" FOR EACH ROW
WHEN (ROW(OLD."title", OLD."experience", OLD."requirements", OLD."responsibilities", OLD."description", OLD."position_id", OLD."type_id", OLD."job_category_id")
  IS DISTINCT FROM ROW(NEW."title", NEW."experience", NEW."requirements", NEW."responsibilities", NEW."description", NEW."position_id", NEW."type_id", NEW."job_category_id"))
EXECUTE FUNCTION "outbox_job_changed"();

-- Indexed job text also includes the related position, type, and English category name.
CREATE FUNCTION "outbox_job_catalog_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  entity_id UUID;
  job_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'job_category_translations' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW."locale" <> 'en' THEN RETURN NEW; END IF;
      entity_id := NEW."category_id";
    ELSIF TG_OP = 'DELETE' THEN
      IF OLD."locale" <> 'en' THEN RETURN OLD; END IF;
      entity_id := OLD."category_id";
    ELSE
      IF NEW."locale" <> 'en' AND OLD."locale" <> 'en' THEN RETURN NEW; END IF;
      entity_id := NEW."category_id";
    END IF;
    FOR job_id IN SELECT "id" FROM "jobs" WHERE "job_category_id" = entity_id LOOP
      PERFORM "emit_outbox_event"('job.index', job_id::text, jsonb_build_object('jobId', job_id));
    END LOOP;
  ELSE
    IF TG_OP = 'DELETE' THEN entity_id := OLD."id";
    ELSE entity_id := NEW."id"; END IF;
    IF TG_TABLE_NAME = 'positions' THEN
      FOR job_id IN SELECT "id" FROM "jobs" WHERE "position_id" = entity_id LOOP
        PERFORM "emit_outbox_event"('job.index', job_id::text, jsonb_build_object('jobId', job_id));
      END LOOP;
    ELSE
      FOR job_id IN SELECT "id" FROM "jobs" WHERE "type_id" = entity_id LOOP
        PERFORM "emit_outbox_event"('job.index', job_id::text, jsonb_build_object('jobId', job_id));
      END LOOP;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "job_category_translations_outbox_changed"
AFTER INSERT OR UPDATE OR DELETE ON "job_category_translations"
FOR EACH ROW EXECUTE FUNCTION "outbox_job_catalog_changed"();
CREATE TRIGGER "positions_outbox_name_changed" AFTER UPDATE OF "name" ON "positions"
FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name") EXECUTE FUNCTION "outbox_job_catalog_changed"();
CREATE TRIGGER "job_types_outbox_name_changed" AFTER UPDATE OF "name" ON "job_types"
FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name") EXECUTE FUNCTION "outbox_job_catalog_changed"();

-- An application-created alert is committed with the application itself.
CREATE FUNCTION "outbox_new_application"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "emit_outbox_event"('application.notify', NEW."id"::text, jsonb_build_object('applicationId', NEW."id"));
  RETURN NEW;
END;
$$;
CREATE TRIGGER "job_applications_outbox_insert" AFTER INSERT ON "job_applications"
FOR EACH ROW EXECUTE FUNCTION "outbox_new_application"();

CREATE FUNCTION "outbox_embedding_ready"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE entity UUID;
BEGIN
  IF TG_TABLE_NAME = 'job_embeddings' THEN entity := NEW."job_id";
  ELSE entity := NEW."candidate_id"; END IF;
  PERFORM "emit_outbox_event"('ai.match.process', entity::text, jsonb_build_object('entityId', entity));
  RETURN NEW;
END;
$$;
CREATE TRIGGER "candidate_embeddings_outbox_ready" AFTER INSERT OR UPDATE ON "candidate_embeddings"
FOR EACH ROW EXECUTE FUNCTION "outbox_embedding_ready"();
CREATE TRIGGER "job_embeddings_outbox_ready" AFTER INSERT OR UPDATE ON "job_embeddings"
FOR EACH ROW EXECUTE FUNCTION "outbox_embedding_ready"();

ALTER TABLE "outbox_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "outbox_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public_match_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "talent_search_requests" ENABLE ROW LEVEL SECURITY;
REVOKE EXECUTE ON FUNCTION "emit_outbox_event"(TEXT, TEXT, JSONB) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "outbox_events", "outbox_deliveries", "public_match_requests", "talent_search_requests" FROM anon;
    REVOKE EXECUTE ON FUNCTION "emit_outbox_event"(TEXT, TEXT, JSONB) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "outbox_events", "outbox_deliveries", "public_match_requests", "talent_search_requests" FROM authenticated;
    REVOKE EXECUTE ON FUNCTION "emit_outbox_event"(TEXT, TEXT, JSONB) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE "outbox_events", "outbox_deliveries", "public_match_requests", "talent_search_requests" TO service_role;
  END IF;
END;
$$;

COMMIT;
