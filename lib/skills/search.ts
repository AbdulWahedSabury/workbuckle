import 'server-only';
// Finding skills: catalog search (type-ahead) and resolving free text to canonical skills.
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/lib/generated/prisma/client';
import { defaultLocale } from '@/types/locale';
import { skillSearchSchema, type SkillSearchInput } from '@/schemas/SkillSchemas';
import { normalizeSkillName, uniqueNormalized } from './normalize';
import type { SkillLabel, SkillSummary } from './types';

/** Escapes LIKE wildcards so a typed "%" or "_" matches literally. */
const likeEscape = (term: string) => term.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Skills whose name, alias or translated name contains `q`, best first: an exact
 * match, then names starting with it, then the rest, alphabetically. `label` is the
 * name in `locale`, or the English name. An empty `q` lists the catalog.
 */
export async function searchSkills(input: SkillSearchInput = {}): Promise<SkillLabel[]> {
  const { q, locale = defaultLocale, category, limit } = skillSearchSchema.parse(input);
  const term = normalizeSkillName(q);
  const pattern = `%${likeEscape(term)}%`;
  const categoryFilter = category ? Prisma.sql`AND s.category = ${category}` : Prisma.empty;

  return prisma.$queryRaw<SkillLabel[]>`
    WITH hits AS (
      SELECT id AS skill_id, normalized_name AS term FROM "skills" WHERE name ILIKE ${pattern}
      UNION ALL
      SELECT skill_id, normalized_alias FROM "skill_aliases" WHERE normalized_alias LIKE ${pattern}
      UNION ALL
      SELECT skill_id, normalized_name FROM "skill_translations" WHERE normalized_name LIKE ${pattern}
    ), ranked AS (
      SELECT skill_id,
             min(CASE WHEN term = ${term} THEN 0 WHEN term LIKE ${`${likeEscape(term)}%`} THEN 1 ELSE 2 END) AS rank
      FROM hits GROUP BY skill_id
    )
    SELECT s.id, s.name, s.slug, s.category, coalesce(t.name, s.name) AS label
    FROM ranked r
    JOIN "skills" s ON s.id = r.skill_id
    LEFT JOIN "skill_translations" t ON t.skill_id = s.id AND t.locale = ${locale}
    WHERE true ${categoryFilter}
    ORDER BY r.rank, lower(s.name), s.id
    LIMIT ${limit}`;
}

export type ResolvedTerm = { term: string; skill: SkillSummary };
export type ResolveResult = { matched: ResolvedTerm[]; unmatched: string[] };

/**
 * Maps free-text skill names (from a CV, a form, an import) to catalog skills by exact
 * normalized match on the name, then an alias, then a translated name (the given
 * locale's first). Never creates a skill: anything unknown comes back in `unmatched`
 * for a person to add to the catalog or alias. Duplicates in the input collapse.
 */
export async function resolveSkillTerms(terms: readonly string[], locale: string = defaultLocale): Promise<ResolveResult> {
  const wanted = uniqueNormalized(terms);
  if (!wanted.length) return { matched: [], unmatched: [] };

  const rows = await prisma.$queryRaw<(SkillSummary & { term: string })[]>`
    SELECT DISTINCT ON (m.term) m.term, s.id, s.name, s.slug, s.category
    FROM (
      SELECT normalized_name AS term, id AS skill_id, 0 AS pri FROM "skills"
      WHERE normalized_name = ANY(${wanted}::text[])
      UNION ALL
      SELECT normalized_alias, skill_id, 1 FROM "skill_aliases"
      WHERE normalized_alias = ANY(${wanted}::text[])
      UNION ALL
      SELECT normalized_name, skill_id, CASE WHEN locale = ${locale} THEN 2 ELSE 3 END FROM "skill_translations"
      WHERE normalized_name = ANY(${wanted}::text[])
    ) m
    JOIN "skills" s ON s.id = m.skill_id
    ORDER BY m.term, m.pri, s.id`;

  const byTerm = new Map(rows.map(({ term, ...skill }) => [term, skill]));
  const matched: ResolvedTerm[] = [];
  const unmatched: string[] = [];
  for (const term of wanted) {
    const skill = byTerm.get(term);
    if (skill) matched.push({ term, skill });
    else unmatched.push(term);
  }
  return { matched, unmatched };
}
