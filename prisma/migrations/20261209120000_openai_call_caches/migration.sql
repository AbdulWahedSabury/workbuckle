-- Fewer OpenAI calls: a job is re-embedded only when its text (or the model) changed, and CV
-- Builder AI suggestions are shared between visitors instead of kept per server instance.
ALTER TABLE "jobs" ADD COLUMN "embedding_hash" CHAR(64);

CREATE TABLE "cv_suggestions" (
    "key" VARCHAR(200) NOT NULL,
    "version" VARCHAR(120) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "items" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cv_suggestions_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "cv_suggestions_expires_at_idx" ON "cv_suggestions"("expires_at");

-- Same as every table (20261104120000_enable_rls): block Supabase's REST roles.
ALTER TABLE "cv_suggestions" ENABLE ROW LEVEL SECURITY;
