-- Skills taxonomy: a controlled skill catalog, people's skills and jobs' skills.
-- Services: lib/skills. Constraints: prisma/CONSTRAINTS.md. Indexes: prisma/INDEX_STRATEGY.md.
--
-- Additive only: five new tables, nothing in existing tables changes. candidates.talent_profile
-- (JSONB) is untouched; its free-text skills are offered as suggestions, never copied here.
--
-- One transaction. Every table is new and empty, so plain CREATE INDEX is instant (and
-- CONCURRENTLY is not allowed inside a transaction). CHECKs are valid immediately for the
-- same reason. The only lock on existing tables: adding the foreign keys takes SHARE ROW
-- EXCLUSIVE on "candidates" and "jobs" (blocks their writes, not reads) until COMMIT,
-- which is milliseconds since there are no rows to check.
--
-- Rollback (before the app writes to these tables):
--   DROP TABLE IF EXISTS "candidate_skills", "job_skills", "skill_aliases", "skill_translations", "skills";
--   npx prisma migrate resolve --rolled-back 20261214180000_skills_taxonomy

BEGIN;

-- Give up instead of queueing behind a long query: a waiting lock request on candidates
-- or jobs would block every application and job save while it waits.
SET LOCAL lock_timeout = '5s';

CREATE TABLE "skills" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "normalized_name" VARCHAR(100) NOT NULL,
    "category" VARCHAR(20) NOT NULL DEFAULT 'other',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "skills_name_check" CHECK (btrim("name") <> ''),
    -- Written by normalizeSkillName (lib/skills/normalize.ts): lower-case, trimmed, not blank.
    CONSTRAINT "skills_normalized_name_check"
      CHECK ("normalized_name" = lower(btrim("normalized_name")) AND "normalized_name" <> ''),
    -- SKILL_CATEGORIES in schemas/SkillSchemas.ts.
    CONSTRAINT "skills_category_check"
      CHECK ("category" IN ('technical', 'soft', 'tool', 'language', 'certification', 'other'))
);

CREATE UNIQUE INDEX "skills_slug_key" ON "skills"("slug");
-- The duplicate-name guard: one skill per normalized spelling.
CREATE UNIQUE INDEX "skills_normalized_name_key" ON "skills"("normalized_name");
CREATE INDEX "skills_category_idx" ON "skills"("category");
-- Catalog search: name ILIKE '%q%'. pg_trgm comes from 20261214150000_enable_pg_trgm.
CREATE INDEX "skills_name_trgm_idx" ON "skills" USING GIN ("name" gin_trgm_ops);

CREATE TABLE "skill_aliases" (
    "id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "normalized_alias" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skill_aliases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "skill_aliases_normalized_check"
      CHECK ("normalized_alias" = lower(btrim("normalized_alias")) AND "normalized_alias" <> '')
);

-- One meaning per alias, across all skills.
CREATE UNIQUE INDEX "skill_aliases_normalized_alias_key" ON "skill_aliases"("normalized_alias");
CREATE INDEX "skill_aliases_skill_id_idx" ON "skill_aliases"("skill_id");

CREATE TABLE "skill_translations" (
    "id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "locale" VARCHAR(10) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "normalized_name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "skill_translations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "skill_translations_name_check" CHECK (btrim("name") <> ''),
    CONSTRAINT "skill_translations_normalized_name_check"
      CHECK ("normalized_name" = lower(btrim("normalized_name")) AND "normalized_name" <> '')
);

-- One translation per skill and locale (as on the other *_translations tables).
CREATE UNIQUE INDEX "skill_translations_skill_id_locale_key" ON "skill_translations"("skill_id", "locale");
-- One skill per label in a locale; leading column serves resolving a label in any locale.
CREATE UNIQUE INDEX "skill_translations_normalized_name_locale_key" ON "skill_translations"("normalized_name", "locale");

CREATE TABLE "candidate_skills" (
    "candidate_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "proficiency" VARCHAR(20),
    "years_experience" DECIMAL(3,1),
    "source" VARCHAR(20) NOT NULL DEFAULT 'admin',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    -- One row per person per skill; also serves "a person's skills" and the candidate FK.
    CONSTRAINT "candidate_skills_pkey" PRIMARY KEY ("candidate_id", "skill_id"),
    -- SKILL_PROFICIENCIES; NULL = not recorded.
    CONSTRAINT "candidate_skills_proficiency_check"
      CHECK ("proficiency" IN ('beginner', 'intermediate', 'advanced', 'expert')),
    CONSTRAINT "candidate_skills_years_experience_check"
      CHECK ("years_experience" >= 0 AND "years_experience" <= 60),
    -- CANDIDATE_SKILL_SOURCES. No 'cv' value on purpose: CV skills need a person's confirmation.
    CONSTRAINT "candidate_skills_source_check" CHECK ("source" IN ('admin', 'cv_confirmed'))
);

-- "People with skill X" for matching, and the skill FK (RESTRICT check on skill delete).
-- No INCLUDE (proficiency): Prisma can't declare it and would drop it in a later diff.
CREATE INDEX "candidate_skills_skill_id_candidate_id_idx" ON "candidate_skills"("skill_id", "candidate_id");

CREATE TABLE "job_skills" (
    "job_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "importance" SMALLINT NOT NULL DEFAULT 3,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    -- One row per job per skill; also serves "a job's skills" and the job FK.
    CONSTRAINT "job_skills_pkey" PRIMARY KEY ("job_id", "skill_id"),
    CONSTRAINT "job_skills_importance_check" CHECK ("importance" BETWEEN 1 AND 5)
);

CREATE INDEX "job_skills_skill_id_idx" ON "job_skills"("skill_id");

-- Labels go with their skill.
ALTER TABLE "skill_aliases" ADD CONSTRAINT "skill_aliases_skill_id_fkey"
  FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "skill_translations" ADD CONSTRAINT "skill_translations_skill_id_fkey"
  FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A person's or job's skills go with them; a skill in use can't be deleted (merge instead).
ALTER TABLE "candidate_skills" ADD CONSTRAINT "candidate_skills_candidate_id_fkey"
  FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "candidate_skills" ADD CONSTRAINT "candidate_skills_skill_id_fkey"
  FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_skills" ADD CONSTRAINT "job_skills_job_id_fkey"
  FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_skills" ADD CONSTRAINT "job_skills_skill_id_fkey"
  FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Like every table: blocks Supabase's REST roles (see 20261104120000_enable_rls).
ALTER TABLE "skills" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "skill_aliases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "skill_translations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_skills" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_skills" ENABLE ROW LEVEL SECURITY;

COMMIT;
