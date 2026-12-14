import { afterEach, describe, expect, it, vi } from 'vitest';
vi.unmock('@/lib/cv-storage');
import { cvObjectPath } from '@/lib/cv-storage';

const previousSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

afterEach(() => {
  if (previousSupabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = previousSupabaseUrl;
});

describe('cvObjectPath', () => {
  it('resolves new private CV locators without creating a public URL', () => {
    expect(cvObjectPath({ cvPath: null, cvUrl: 'private://cv-uploads/2026/cv%20one.pdf' }))
      .toBe('2026/cv one.pdf');
  });

  it('keeps resolving legacy public URLs during migration', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://storage.example.test';
    expect(cvObjectPath({
      cvPath: null,
      cvUrl: 'https://storage.example.test/storage/v1/object/public/cv-uploads/2025/legacy.pdf',
    })).toBe('2025/legacy.pdf');
  });

  it('prefers the stored object key when present', () => {
    expect(cvObjectPath({ cvPath: '2026/current.pdf', cvUrl: 'private://cv-uploads/old.pdf' }))
      .toBe('2026/current.pdf');
  });

  it('does not interpret arbitrary external URLs as CV object keys', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://storage.example.test';
    expect(cvObjectPath({ cvPath: null, cvUrl: 'https://attacker.example/cv.pdf' })).toBeNull();
  });
});
