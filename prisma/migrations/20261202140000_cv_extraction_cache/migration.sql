-- OpenAI CV extraction cache: the same CV file (same SHA-256) is sent to OpenAI once.
ALTER TABLE "candidates" ADD COLUMN "cv_hash" CHAR(64);
CREATE INDEX "candidates_cv_hash_idx" ON "candidates"("cv_hash");

CREATE TABLE "cv_extractions" (
    "file_hash" CHAR(64) NOT NULL,
    "version" VARCHAR(120) NOT NULL,
    "profile" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cv_extractions_pkey" PRIMARY KEY ("file_hash")
);

-- Same as every table (20261104120000_enable_rls): block Supabase's REST roles.
ALTER TABLE "cv_extractions" ENABLE ROW LEVEL SECURITY;
