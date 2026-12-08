import { describe, expect, it } from 'vitest';
import { parsePageParam, parseQueryParam } from '@/lib/talent-pool/params';
import { REMOVED, scrubContacts, scrubContactsDeep } from '@/lib/talent-pool/scrub';
import { talentProfileSchema } from '@/schemas/TalentProfileSchema';

describe('scrubContacts', () => {
  it.each([
    ['Contact me at jane.doe+cv@mail.com today', `Contact me at ${REMOVED} today`],
    ['Portfolio: https://jane.dev/work', `Portfolio: ${REMOVED}`],
    ['See www.example.com', `See ${REMOVED}`],
    ['Call +357 99 123456', `Call ${REMOVED}`],
    ['Mobile (99) 123-456', `Mobile ${REMOVED}`],
  ])('blanks contact data in %j', (input, expected) => {
    expect(scrubContacts(input)).toBe(expected);
  });

  it.each(['2016 - 2020', '2019-2023', '2020 – 2023', 'Jan 2025 - PRESENT', 'Reduced memory usage by 45%'])(
    'keeps %j',
    (input) => {
      expect(scrubContacts(input)).toBe(input);
    }
  );

  it('scrubs every string in a nested profile and keeps numbers and nulls', () => {
    const out = scrubContactsDeep({
      summary: 'Reach me on +357 99 123456',
      yearsOfExperience: 4,
      education: [{ qualification: 'BSc', institution: null, period: '2016 - 2020' }],
    });
    expect(out).toEqual({
      summary: `Reach me on ${REMOVED}`,
      yearsOfExperience: 4,
      education: [{ qualification: 'BSc', institution: null, period: '2016 - 2020' }],
    });
  });
});

describe('talentProfileSchema', () => {
  it('strips fields it does not know about, so a leaked one never reaches the page', () => {
    const parsed = talentProfileSchema.parse({
      headline: 'Chef',
      summary: '',
      yearsOfExperience: null,
      skills: [],
      experience: [],
      education: [],
      languages: [],
      certifications: [],
      email: 'leak@example.com',
    });
    expect(parsed).not.toHaveProperty('email');
  });
});

describe('parsePageParam', () => {
  it.each([
    [undefined, 1],
    ['3', 3],
    [['2', '5'], 2],
    ['0', 1],
    ['-4', 1],
    ['1.5', 1],
    ['abc', 1],
  ])('parses %j as %i', (input, expected) => {
    expect(parsePageParam(input)).toBe(expected);
  });
});

describe('parseQueryParam', () => {
  it('collapses whitespace and keeps the first value', () => {
    expect(parseQueryParam('  head   chef\n Greek ')).toBe('head chef Greek');
    expect(parseQueryParam(['bartender', 'cook'])).toBe('bartender');
  });

  it('treats missing, too short or too long text as no search', () => {
    expect(parseQueryParam(undefined)).toBeNull();
    expect(parseQueryParam('  ab ')).toBeNull();
    expect(parseQueryParam('a'.repeat(301))).toBeNull();
  });
});
