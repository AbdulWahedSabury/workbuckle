'use server';

// Server Action behind "Suggest with AI" in the CV Builder's suggestion panels
// (components/cv-builder/editor/suggestions/SuggestionPanel.tsx). Anyone can POST to it and each
// call costs money, so it is rate limited per IP and validates the request.
// Usage: const result = await suggestCvWithAi({ kind: "duties", query: "Drone pilot", locale: "en" });
import { headers } from 'next/headers';
import { generateCvSuggestions } from '@/lib/cv-builder/ai-suggestions';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import { cvSuggestRequestSchema, type CvSuggestResult } from '@/schemas/CvSuggestSchema';

/** 30 AI searches per IP per hour: plenty for one CV, little for a script. */
const allowCvSuggest = createRateLimiter('cv-builder-suggest', 30, 60 * 60 * 1000);

export async function suggestCvWithAi(input: unknown): Promise<CvSuggestResult> {
  const parsed = cvSuggestRequestSchema.safeParse(input);
  if (!parsed.success) return { status: 'invalid' };
  if (!(await allowCvSuggest(clientIp(await headers())))) return { status: 'rate_limited' };

  try {
    const { title, items } = await generateCvSuggestions(parsed.data);
    return { status: 'success', title, items };
  } catch (error) {
    // Logged without the search text.
    console.error('CV builder AI suggestions failed:', error instanceof Error ? error.message : 'Unknown error');
    return { status: 'failed' };
  }
}
