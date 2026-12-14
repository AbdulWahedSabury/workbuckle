// OpenAI CV extraction cache: the same file (same SHA-256) is sent to OpenAI once,
// and only successful, valid extractions are reused. Prisma and fetch are faked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeCandidate {
  id: string;
  cvText: string | null;
  cvHash: string | null;
  talentProfile: unknown;
}
interface FakeExtraction {
  fileHash: string;
  version: string;
  profile: unknown;
}

const db = vi.hoisted(() => ({
  candidates: new Map<string, FakeCandidate>(),
  extractions: new Map<string, FakeExtraction>(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    candidate: {
      findUnique: async ({ where }: { where: { id: string } }) => db.candidates.get(where.id) ?? null,
      findMany: async ({ where }: { where: { cvHash: { in: string[] } } }) =>
        [...db.candidates.values()].filter((c) => c.cvHash && where.cvHash.in.includes(c.cvHash)),
      updateMany: async ({ where, data }: { where: FakeCandidate; data: { talentProfile: unknown } }) => {
        const row = db.candidates.get(where.id);
        if (!row || row.cvText !== where.cvText || row.cvHash !== where.cvHash) return { count: 0 };
        row.talentProfile = data.talentProfile;
        return { count: 1 };
      },
    },
    cvExtraction: {
      findUnique: async ({ where }: { where: { fileHash: string } }) => db.extractions.get(where.fileHash) ?? null,
      upsert: async ({ create }: { create: FakeExtraction }) => {
        db.extractions.set(create.fileHash, { ...create });
      },
      deleteMany: async ({ where }: { where: { fileHash: { in: string[] } } }) => {
        where.fileHash.in.forEach((hash) => db.extractions.delete(hash));
      },
    },
  },
}));

const { cvFileHash } = await import('@/lib/cv-storage');
const { EXTRACTION_VERSION, generateTalentProfile } = await import('@/lib/talent-pool/anonymize');
const { removeUnusedCachedProfiles } = await import('@/lib/talent-pool/extraction-cache');

const PROFILE = {
  headline: 'Chef',
  summary: 'Experienced chef.',
  yearsOfExperience: 5,
  skills: ['Grill'],
  experience: [],
  education: [],
  languages: [],
  certifications: [],
};

const fetchMock = vi.fn();

function openAiReplies(content: unknown, ok = true) {
  fetchMock.mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    text: async () => 'server error',
    json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }),
  });
}

function addCandidate(id: string, bytes: string, cvText: string | null = 'Chef CV text') {
  db.candidates.set(id, { id, cvText, cvHash: cvFileHash(Buffer.from(bytes)), talentProfile: null });
}

beforeEach(() => {
  db.candidates.clear();
  db.extractions.clear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('OPENAI_API_KEY', 'test-key');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('cvFileHash', () => {
  it('depends on the bytes only', () => {
    expect(cvFileHash(Buffer.from('same pdf'))).toBe(cvFileHash(Buffer.from('same pdf')));
    expect(cvFileHash(Buffer.from('same pdf'))).not.toBe(cvFileHash(Buffer.from('other pdf')));
    expect(cvFileHash(Buffer.from('x'))).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('generateTalentProfile cache', () => {
  it('calls OpenAI once for the same file uploaded by two candidates', async () => {
    openAiReplies(PROFILE);
    addCandidate('a', 'pdf-bytes');
    addCandidate('b', 'pdf-bytes');

    expect(await generateTalentProfile('a')).toBe('openai');
    expect(await generateTalentProfile('b')).toBe('cache');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(db.candidates.get('b')?.talentProfile).toEqual(PROFILE);
  });

  it('calls OpenAI again for a different file', async () => {
    openAiReplies(PROFILE);
    addCandidate('a', 'pdf-one');
    addCandidate('b', 'pdf-two');

    await generateTalentProfile('a');
    expect(await generateTalentProfile('b')).toBe('openai');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed request, after trying it 3 times', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    openAiReplies(PROFILE, false);
    addCandidate('a', 'pdf-bytes');

    const failed = expect(generateTalentProfile('a')).rejects.toThrow(/OpenAI returned 500/);
    await vi.runAllTimersAsync();
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(db.extractions.size).toBe(0);
    vi.useRealTimers();
  });

  it('retries a failed request and stores the profile when a later attempt works', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'server error' });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify(PROFILE) } }] }),
    });
    addCandidate('a', 'pdf-bytes');

    const source = generateTalentProfile('a');
    await vi.runAllTimersAsync();
    expect(await source).toBe('openai');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(db.candidates.get('a')?.talentProfile).toEqual(PROFILE);
    vi.useRealTimers();
  });

  it('does not cache an extraction that fails validation', async () => {
    openAiReplies({ ...PROFILE, headline: undefined });
    addCandidate('a', 'pdf-bytes');

    await expect(generateTalentProfile('a')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1); // an invalid answer is not retried
    expect(db.extractions.size).toBe(0);
  });

  it('cuts an answer that goes over the size limits instead of rejecting it', async () => {
    const job = { title: 'Cook', employer: null, location: null, period: null };
    const highlights = Array.from({ length: 9 }, (_, i) => `Highlight ${i + 1}`);
    openAiReplies({ ...PROFILE, headline: 'x'.repeat(200), experience: [{ ...job, highlights }] });
    addCandidate('a', 'pdf-bytes');

    expect(await generateTalentProfile('a')).toBe('openai');
    const saved = db.candidates.get('a')?.talentProfile as { headline: string; experience: { highlights: string[] }[] };
    expect(saved.headline).toHaveLength(160);
    expect(saved.experience[0].highlights).toEqual(highlights.slice(0, 6));
  });

  it('treats an extraction from another model or prompt version as a miss', async () => {
    openAiReplies(PROFILE);
    addCandidate('a', 'pdf-bytes');
    const hash = db.candidates.get('a')!.cvHash!;
    db.extractions.set(hash, { fileHash: hash, version: 'old-model@v0', profile: { ...PROFILE, headline: 'Old' } });

    expect(await generateTalentProfile('a')).toBe('openai');
    expect(db.extractions.get(hash)?.version).toBe(EXTRACTION_VERSION);
  });

  it('treats a stored profile that no longer validates as a miss', async () => {
    openAiReplies(PROFILE);
    addCandidate('a', 'pdf-bytes');
    const hash = db.candidates.get('a')!.cvHash!;
    db.extractions.set(hash, { fileHash: hash, version: EXTRACTION_VERSION, profile: { broken: true } });

    expect(await generateTalentProfile('a')).toBe('openai');
  });

  it('skips the cache when asked for a fresh extraction', async () => {
    openAiReplies(PROFILE);
    addCandidate('a', 'pdf-bytes');

    await generateTalentProfile('a');
    expect(await generateTalentProfile('a', { fresh: true })).toBe('openai');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('cannot cache a CV indexed before hashing existed', async () => {
    openAiReplies(PROFILE);
    db.candidates.set('a', { id: 'a', cvText: 'Chef CV text', cvHash: null, talentProfile: null });

    expect(await generateTalentProfile('a')).toBe('openai');
    expect(db.extractions.size).toBe(0);
  });

  it('makes no call and no profile without CV text', async () => {
    addCandidate('a', 'doc-bytes', null);

    expect(await generateTalentProfile('a')).toBe('none');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('removeUnusedCachedProfiles', () => {
  it('removes extractions no candidate has and keeps the rest', async () => {
    addCandidate('a', 'kept');
    const kept = db.candidates.get('a')!.cvHash!;
    const orphan = cvFileHash(Buffer.from('deleted person'));
    for (const fileHash of [kept, orphan]) {
      db.extractions.set(fileHash, { fileHash, version: EXTRACTION_VERSION, profile: PROFILE });
    }

    await removeUnusedCachedProfiles([kept, orphan, null]);
    expect([...db.extractions.keys()]).toEqual([kept]);
  });
});
