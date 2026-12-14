-- Versioned embedding storage. Existing vectors remain in jobs/candidates for rollback;
-- this migration does not regenerate, copy, or delete existing vector data.
DO $$
DECLARE
  ext_version text;
  job_type text;
  candidate_type text;
  has_cosine_ops boolean;
BEGIN
  SELECT e.extversion INTO ext_version FROM pg_extension e WHERE e.extname = 'vector';
  IF ext_version IS NULL THEN
    RAISE EXCEPTION 'pgvector extension is not installed; refusing embedding migration';
  END IF;
  SELECT format_type(a.atttypid, a.atttypmod) INTO job_type
    FROM pg_attribute a WHERE a.attrelid = 'jobs'::regclass AND a.attname = 'embedding' AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO candidate_type
    FROM pg_attribute a WHERE a.attrelid = 'candidates'::regclass AND a.attname = 'embedding' AND NOT a.attisdropped;
  SELECT EXISTS (SELECT 1 FROM pg_opclass WHERE opcname = 'vector_cosine_ops') INTO has_cosine_ops;
  IF NOT has_cosine_ops THEN
    RAISE EXCEPTION 'pgvector cosine operator class is unavailable; refusing HNSW migration';
  END IF;
  IF job_type IS DISTINCT FROM 'vector(384)' OR candidate_type IS DISTINCT FROM 'vector(384)' THEN
    RAISE EXCEPTION 'Unexpected legacy vector dimensions (jobs %, candidates %); inspect pgvector version % before continuing', job_type, candidate_type, ext_version;
  END IF;
  RAISE NOTICE 'pgvector %; legacy dimensions: jobs %, candidates %', ext_version, job_type, candidate_type;
END $$;

CREATE TYPE "EmbeddingWorkStatus" AS ENUM ('PENDING', 'PROCESSING', 'FAILED', 'COMPLETE');

CREATE TABLE "candidate_embeddings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "candidate_id" UUID NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "model_version" VARCHAR(80) NOT NULL,
  "embedding" vector(384) NOT NULL,
  "content_hash" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "candidate_embeddings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "candidate_embeddings_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "candidate_embeddings_candidate_model_version_key" ON "candidate_embeddings"("candidate_id", "model", "model_version");
CREATE INDEX "candidate_embeddings_model_version_hash_idx" ON "candidate_embeddings"("model", "model_version", "content_hash");

CREATE TABLE "job_embeddings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "job_id" UUID NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "model_version" VARCHAR(80) NOT NULL,
  "embedding" vector(384) NOT NULL,
  "content_hash" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "job_embeddings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "job_embeddings_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "job_embeddings_job_model_version_key" ON "job_embeddings"("job_id", "model", "model_version");
CREATE INDEX "job_embeddings_model_version_hash_idx" ON "job_embeddings"("model", "model_version", "content_hash");

CREATE TABLE "embedding_work" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "entity_type" VARCHAR(20) NOT NULL,
  "entity_id" UUID NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "model_version" VARCHAR(80) NOT NULL,
  "content_hash" VARCHAR(64) NOT NULL,
  "status" "EmbeddingWorkStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_error" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "embedding_work_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "embedding_work_type_check" CHECK ("entity_type" IN ('candidate', 'job')),
  CONSTRAINT "embedding_work_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "embedding_work_entity_model_hash_key" UNIQUE ("entity_type", "entity_id", "model", "model_version", "content_hash")
);
CREATE INDEX "embedding_work_status_available_idx" ON "embedding_work"("status", "available_at", "created_at");

-- Legacy vector columns remain untouched for rollback while the scheduled worker generates
-- rows with verified model and source metadata in bounded batches.

-- The HNSW indexes are built in 20261214200100 and 20261214200200: CREATE INDEX
-- CONCURRENTLY must be the only statement in its migration file (Prisma runs a
-- multi-statement file as one transaction, and Postgres refuses CONCURRENTLY there).
