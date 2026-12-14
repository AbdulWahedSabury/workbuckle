// Pure helpers for CV-to-job matching: no model or database, so unit tests run them directly.

/** Vector size requested from OpenAI (`dimensions`); the vector(384) columns in the database must match. */
export const EMBEDDING_DIMENSIONS = 384;

/** OpenAI embedding model for CVs, jobs and searches. Part of each job's embedding hash, so changing it re-embeds jobs. */
export const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small';

/** Change when the configured dimensions or embedding preprocessing changes. */
export const EMBEDDING_MODEL_VERSION = process.env.OPENAI_EMBEDDING_MODEL_VERSION ?? 'v1-384';

/**
 * Words sent per text: about 4 pages of CV, or roughly 3,200 tokens, well under
 * the API's 8,191-token input limit. Anything after it rarely changes the match.
 */
export const MAX_EMBED_WORDS = 2400;

/** The first `maxWords` words, single-spaced; empty for blank text. */
export function truncateWords(text: string, maxWords = MAX_EMBED_WORDS): string {
  return text.split(/\s+/).filter(Boolean).slice(0, maxWords).join(' ');
}

/** pgvector's text form, e.g. `[0.1,-0.2]`. Only ever built from model output, never user input. */
export function toVectorLiteral(vector: readonly number[]): string {
  if (vector.length !== EMBEDDING_DIMENSIONS || !vector.every(Number.isFinite)) {
    throw new Error(`Expected ${EMBEDDING_DIMENSIONS} finite numbers, got ${vector.length}.`);
  }
  return `[${vector.join(',')}]`;
}

/** Cosine similarity (-1 to 1) as a 0–100 match score. Negative similarity counts as no match. */
export function matchPercent(similarity: number): number {
  return Math.round(Math.min(1, Math.max(0, similarity)) * 100);
}

/** Collapses runs of whitespace and trims, so stored CV text and previews stay compact. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Characters shown as a CV preview on the job page. */
export const PREVIEW_CHARS = 220;

/**
 * A short CV preview: from the skills section when the CV has one (that's what
 * a recruiter scans for), else from the start. Cut at a word boundary.
 */
export function cvPreview(text: string, length = PREVIEW_CHARS): string {
  const clean = normalizeText(text);
  const skills = clean.search(/\b(key skills|skills|core competencies|competencies)\b\s*:?/i);
  const from = skills >= 0 ? clean.slice(skills) : clean;
  if (from.length <= length) return from;
  const cut = from.slice(0, length);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > length * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Rich-text HTML (job descriptions) as plain words for the model. Not a sanitizer: the output is never rendered. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? ' ');
  return normalizeText(text);
}
