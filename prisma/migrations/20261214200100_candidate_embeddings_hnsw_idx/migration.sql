-- HNSW cosine index on candidate_embeddings (table from 20261214200000).
-- The only statement in this file, with no BEGIN/COMMIT: Postgres refuses CONCURRENTLY
-- inside a transaction block. CONCURRENTLY builds without blocking reads or writes.
-- IF NOT EXISTS: a no-op where the index already exists. No data is changed.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "candidate_embeddings_vector_hnsw_idx" ON "candidate_embeddings" USING hnsw ("embedding" vector_cosine_ops) WITH (m = 16, ef_construction = 64);
