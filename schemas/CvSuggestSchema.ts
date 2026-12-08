// Validation for "Suggest with AI" in the CV Builder's suggestion panels. The Server Action
// (lib/cv-builder/suggest-action.ts) checks the request, because anyone can POST to it, and the
// model's answer is checked again before anything reaches the page.
// Usage: cvSuggestRequestSchema.safeParse(input); cvAiAnswerSchema.parse(json).
import { z } from 'zod';
import { CV_LIMITS } from '@/lib/cv-builder/model';
import { CV_MIN_QUERY } from '@/lib/cv-builder/suggestions';
import { locales } from '@/types/locale';

export const cvSuggestRequestSchema = z.object({
  kind: z.enum(['summary', 'duties', 'education', 'skills']),
  query: z.string().trim().min(CV_MIN_QUERY).max(CV_LIMITS.short),
  locale: z.enum(locales),
});

export type CvSuggestRequest = z.infer<typeof cvSuggestRequestSchema>;

/** What the model returns: a tidy title for the search and the suggestions. */
export const cvAiAnswerSchema = z.object({
  title: z.string(),
  items: z.array(z.string()),
});

export type CvAiAnswer = z.infer<typeof cvAiAnswerSchema>;

/** The same shape for OpenAI Structured Outputs (strict mode). */
export const cvAiAnswerJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'items'],
  properties: {
    title: { type: 'string' },
    items: { type: 'array', items: { type: 'string' } },
  },
} as const;

export type CvSuggestResult =
  | { status: 'success'; title: string; items: string[] }
  | { status: 'invalid' | 'rate_limited' | 'failed' };
