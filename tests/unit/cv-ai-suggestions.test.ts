import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanCvSuggestions, generateCvSuggestions } from '@/lib/cv-builder/ai-suggestions';
import { cvSuggestRequestSchema } from '@/schemas/CvSuggestSchema';

const openAiReply = (answer: unknown): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }), { status: 200 });

describe('CV AI suggestion request', () => {
  it('accepts a search and rejects bad input', () => {
    expect(cvSuggestRequestSchema.safeParse({ kind: 'duties', query: ' Drone pilot ', locale: 'el' }).success).toBe(true);
    expect(cvSuggestRequestSchema.safeParse({ kind: 'duties', query: 'a', locale: 'en' }).success).toBe(false);
    expect(cvSuggestRequestSchema.safeParse({ kind: 'cover', query: 'Chef', locale: 'en' }).success).toBe(false);
    expect(cvSuggestRequestSchema.safeParse({ kind: 'skills', query: 'Chef', locale: 'fr' }).success).toBe(false);
  });
});

describe('cleanCvSuggestions', () => {
  it('trims bullets, drops duplicates and over-long items, and caps the count', () => {
    const long = 'x'.repeat(61);
    const skills = cleanCvSuggestions(['• Teamwork', 'teamwork ', '  ', long, ...Array.from({ length: 20 }, (_, i) => `Skill ${i}`)], 'skills');
    expect(skills[0]).toBe('Teamwork');
    expect(skills).not.toContain(long);
    expect(skills).toHaveLength(12);
  });
});

describe('generateCvSuggestions', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('returns cleaned items and answers the same search from the cache', async () => {
    fetchMock.mockResolvedValueOnce(openAiReply({ title: 'Drone Pilot', items: ['- Planned flights', 'Planned flights'] }));

    const first = await generateCvSuggestions({ kind: 'duties', query: 'drone pilot', locale: 'en' });
    const again = await generateCvSuggestions({ kind: 'duties', query: 'Drone  Pilot', locale: 'en' });

    expect(first).toEqual({ title: 'Drone Pilot', items: ['Planned flights'] });
    expect(again).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not cache an empty answer and throws on an OpenAI error', async () => {
    fetchMock.mockResolvedValueOnce(openAiReply({ title: 'Qwerty', items: [] }));
    fetchMock.mockResolvedValueOnce(new Response('down', { status: 500 }));

    expect((await generateCvSuggestions({ kind: 'skills', query: 'qwerty', locale: 'en' })).items).toEqual([]);
    await expect(generateCvSuggestions({ kind: 'skills', query: 'qwerty', locale: 'en' })).rejects.toThrow('OpenAI returned 500');
  });
});
