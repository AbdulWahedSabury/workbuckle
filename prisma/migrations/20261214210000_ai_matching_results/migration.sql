-- Deterministic, versioned candidate/job match scores. Scoring is a review aid and
-- never makes or automates a recruitment decision. New tables only; no existing rows
-- are removed or rewritten. Initial discovery is keyset-backfilled by the worker.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TYPE "AiMatchingWorkStatus" AS ENUM ('PENDING', 'PROCESSING', 'FAILED', 'COMPLETE');

CREATE TABLE "ai_matching_results" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "job_id" UUID NOT NULL,
  "model_version" VARCHAR(80) NOT NULL,
  "overall_score" SMALLINT NOT NULL,
  "skill_score" SMALLINT NOT NULL,
  "experience_score" SMALLINT NOT NULL,
  "semantic_score" SMALLINT NOT NULL,
  "explanation" JSONB NOT NULL,
  "candidate_cv_hash" VARCHAR(64) NOT NULL,
  "job_embedding_hash" VARCHAR(64) NOT NULL,
  "invalidated_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_matching_results_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_matching_results_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_matching_results_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_matching_results_model_version_check" CHECK (btrim("model_version") <> ''),
  CONSTRAINT "ai_matching_results_overall_score_check" CHECK ("overall_score" BETWEEN 0 AND 100),
  CONSTRAINT "ai_matching_results_skill_score_check" CHECK ("skill_score" BETWEEN 0 AND 100),
  CONSTRAINT "ai_matching_results_experience_score_check" CHECK ("experience_score" BETWEEN 0 AND 100),
  CONSTRAINT "ai_matching_results_semantic_score_check" CHECK ("semantic_score" BETWEEN 0 AND 100),
  CONSTRAINT "ai_matching_results_explanation_object_check" CHECK (jsonb_typeof("explanation") = 'object'),
  CONSTRAINT "ai_matching_results_candidate_job_model_key" UNIQUE ("candidate_id", "job_id", "model_version")
);
CREATE INDEX "ai_matching_results_job_current_score_idx" ON "ai_matching_results"("job_id", "invalidated_at", "overall_score" DESC);
CREATE INDEX "ai_matching_results_candidate_current_score_idx" ON "ai_matching_results"("candidate_id", "invalidated_at", "overall_score" DESC);

CREATE TABLE "ai_matching_work" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "entity_type" VARCHAR(20) NOT NULL,
  "entity_id" UUID NOT NULL,
  "model_version" VARCHAR(80) NOT NULL,
  "status" "AiMatchingWorkStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "started_at" TIMESTAMPTZ(3),
  "last_error" VARCHAR(200),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_matching_work_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_matching_work_entity_type_check" CHECK ("entity_type" IN ('candidate', 'job')),
  CONSTRAINT "ai_matching_work_model_version_check" CHECK (btrim("model_version") <> ''),
  CONSTRAINT "ai_matching_work_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "ai_matching_work_entity_model_key" UNIQUE ("entity_type", "entity_id", "model_version")
);
CREATE INDEX "ai_matching_work_claim_idx" ON "ai_matching_work"("status", "available_at", "created_at");

CREATE TABLE "ai_matching_backfill" (
  "id" VARCHAR(20) NOT NULL,
  "last_id" UUID,
  "is_complete" BOOLEAN NOT NULL DEFAULT false,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_matching_backfill_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_matching_backfill_id_check" CHECK ("id" = 'jobs')
);
INSERT INTO "ai_matching_backfill" ("id") VALUES ('jobs');

CREATE FUNCTION "enqueue_ai_match"(p_entity_type TEXT, p_entity_id UUID) RETURNS VOID
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "ai_matching_work" ("id", "entity_type", "entity_id", "model_version", "status", "attempts", "available_at", "created_at", "updated_at")
  VALUES (gen_random_uuid(), p_entity_type, p_entity_id, 'weighted-v1', 'PENDING', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  ON CONFLICT ("entity_type", "entity_id", "model_version") DO UPDATE SET
    "status" = 'PENDING', "attempts" = 0, "available_at" = CURRENT_TIMESTAMP,
    "started_at" = NULL, "last_error" = NULL, "updated_at" = CURRENT_TIMESTAMP;
END;
$$;

CREATE FUNCTION "ai_match_job_source_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(OLD."title", OLD."experience", OLD."requirements", OLD."responsibilities", OLD."description", OLD."position_id", OLD."job_category_id", OLD."embedding_hash")
     IS DISTINCT FROM
     ROW(NEW."title", NEW."experience", NEW."requirements", NEW."responsibilities", NEW."description", NEW."position_id", NEW."job_category_id", NEW."embedding_hash") THEN
    UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
      WHERE "job_id" = NEW."id" AND "invalidated_at" IS NULL;
    PERFORM "enqueue_ai_match"('job', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "jobs_ai_match_source_changed"
AFTER UPDATE OF "title", "experience", "requirements", "responsibilities", "description", "position_id", "job_category_id", "embedding_hash"
ON "jobs" FOR EACH ROW EXECUTE FUNCTION "ai_match_job_source_changed"();

CREATE FUNCTION "ai_match_candidate_source_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(OLD."cv_url", OLD."cv_path", OLD."cv_hash", OLD."talent_profile")
     IS DISTINCT FROM ROW(NEW."cv_url", NEW."cv_path", NEW."cv_hash", NEW."talent_profile") THEN
    UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
      WHERE "candidate_id" = NEW."id" AND "invalidated_at" IS NULL;
    PERFORM "enqueue_ai_match"('candidate', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "candidates_ai_match_source_changed"
AFTER UPDATE OF "cv_url", "cv_path", "cv_hash", "talent_profile"
ON "candidates" FOR EACH ROW EXECUTE FUNCTION "ai_match_candidate_source_changed"();

CREATE FUNCTION "ai_match_job_dependency_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  row_data JSONB;
  target_id UUID;
BEGIN
  row_data := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  target_id := (row_data ->> 'job_id')::uuid;
  UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
    WHERE "job_id" = target_id AND "invalidated_at" IS NULL;
  PERFORM "enqueue_ai_match"('job', target_id);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "job_skills_ai_match_changed"
AFTER INSERT OR UPDATE OR DELETE ON "job_skills"
FOR EACH ROW EXECUTE FUNCTION "ai_match_job_dependency_changed"();

CREATE FUNCTION "ai_match_candidate_dependency_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  row_data JSONB;
  target_id UUID;
BEGIN
  row_data := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  target_id := (row_data ->> 'candidate_id')::uuid;
  UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
    WHERE "candidate_id" = target_id AND "invalidated_at" IS NULL;
  PERFORM "enqueue_ai_match"('candidate', target_id);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "candidate_skills_ai_match_changed"
AFTER INSERT OR UPDATE OR DELETE ON "candidate_skills"
FOR EACH ROW EXECUTE FUNCTION "ai_match_candidate_dependency_changed"();
CREATE TRIGGER "candidate_positions_ai_match_changed"
AFTER INSERT OR UPDATE OR DELETE ON "candidate_positions"
FOR EACH ROW EXECUTE FUNCTION "ai_match_candidate_dependency_changed"();

CREATE FUNCTION "ai_match_embedding_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  entity_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'job_embeddings' THEN
    entity_id := CASE WHEN TG_OP = 'DELETE' THEN OLD."job_id" ELSE NEW."job_id" END;
    UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
      WHERE "job_id" = entity_id AND "invalidated_at" IS NULL;
    PERFORM "enqueue_ai_match"('job', entity_id);
  ELSE
    entity_id := CASE WHEN TG_OP = 'DELETE' THEN OLD."candidate_id" ELSE NEW."candidate_id" END;
    UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
      WHERE "candidate_id" = entity_id AND "invalidated_at" IS NULL;
    PERFORM "enqueue_ai_match"('candidate', entity_id);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "job_embeddings_ai_match_changed"
AFTER INSERT OR UPDATE OR DELETE ON "job_embeddings"
FOR EACH ROW EXECUTE FUNCTION "ai_match_embedding_changed"();
CREATE TRIGGER "candidate_embeddings_ai_match_changed"
AFTER INSERT OR UPDATE OR DELETE ON "candidate_embeddings"
FOR EACH ROW EXECUTE FUNCTION "ai_match_embedding_changed"();

CREATE FUNCTION "ai_match_category_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  category_id UUID;
  target_id UUID;
BEGIN
  category_id := CASE WHEN TG_OP = 'DELETE' THEN OLD."category_id" ELSE NEW."category_id" END;
  IF TG_OP = 'UPDATE' AND NEW."locale" <> 'en' AND OLD."locale" <> 'en' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND NEW."locale" <> 'en' THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' AND OLD."locale" <> 'en' THEN RETURN OLD; END IF;
  FOR target_id IN SELECT "id" FROM "jobs" WHERE "job_category_id" = category_id LOOP
    UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
      WHERE "job_id" = target_id AND "invalidated_at" IS NULL;
    PERFORM "enqueue_ai_match"('job', target_id);
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "job_category_translations_ai_match_changed"
AFTER INSERT OR UPDATE OR DELETE ON "job_category_translations"
FOR EACH ROW EXECUTE FUNCTION "ai_match_category_changed"();

CREATE FUNCTION "ai_match_position_changed"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  target_id UUID;
BEGIN
  IF OLD."name" IS DISTINCT FROM NEW."name" THEN
    FOR target_id IN SELECT "id" FROM "jobs" WHERE "position_id" = NEW."id" LOOP
      UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
        WHERE "job_id" = target_id AND "invalidated_at" IS NULL;
      PERFORM "enqueue_ai_match"('job', target_id);
    END LOOP;
    FOR target_id IN SELECT "candidate_id" FROM "candidate_positions" WHERE "position_id" = NEW."id" LOOP
      UPDATE "ai_matching_results" SET "invalidated_at" = CURRENT_TIMESTAMP
        WHERE "candidate_id" = target_id AND "invalidated_at" IS NULL;
      PERFORM "enqueue_ai_match"('candidate', target_id);
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "positions_ai_match_changed"
AFTER UPDATE OF "name" ON "positions"
FOR EACH ROW EXECUTE FUNCTION "ai_match_position_changed"();

CREATE FUNCTION "ai_match_work_entity_deleted"() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "ai_matching_work" WHERE "entity_type" = TG_ARGV[0] AND "entity_id" = OLD."id";
  RETURN OLD;
END;
$$;
CREATE TRIGGER "jobs_ai_match_work_cleanup"
AFTER DELETE ON "jobs" FOR EACH ROW EXECUTE FUNCTION "ai_match_work_entity_deleted"('job');
CREATE TRIGGER "candidates_ai_match_work_cleanup"
AFTER DELETE ON "candidates" FOR EACH ROW EXECUTE FUNCTION "ai_match_work_entity_deleted"('candidate');

-- These tables are accessed by server-side Prisma code only. RLS blocks accidental
-- exposure through Supabase's Data API; the application applies auth scopes explicitly.
ALTER TABLE "candidate_embeddings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_embeddings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "embedding_work" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_matching_results" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_matching_work" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_matching_backfill" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "candidate_embeddings", "job_embeddings", "embedding_work",
      "ai_matching_results", "ai_matching_work", "ai_matching_backfill" FROM anon;
    REVOKE EXECUTE ON FUNCTION "enqueue_ai_match"(TEXT, UUID) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "candidate_embeddings", "job_embeddings", "embedding_work",
      "ai_matching_results", "ai_matching_work", "ai_matching_backfill" FROM authenticated;
    REVOKE EXECUTE ON FUNCTION "enqueue_ai_match"(TEXT, UUID) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION "enqueue_ai_match"(TEXT, UUID) TO service_role;
  END IF;
  REVOKE EXECUTE ON FUNCTION "enqueue_ai_match"(TEXT, UUID) FROM PUBLIC;
END;
$$;

COMMIT;
