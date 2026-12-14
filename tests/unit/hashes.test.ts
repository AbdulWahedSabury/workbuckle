// SHA-256 helpers behind candidates.cv_hash, cv_extractions.file_hash and jobs.embedding_hash.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compareStoredHash, embeddingSourceHash, isSha256Hex, SHA256_HEX_LENGTH, sha256Hex } from '@/lib/hashes';

// Published SHA-256 test vectors (FIPS 180-2).
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('sha256Hex', () => {
  it('matches the published test vectors', () => {
    expect(sha256Hex('')).toBe(EMPTY);
    expect(sha256Hex('abc')).toBe(ABC);
  });

  it('hashes bytes and the same UTF-8 string identically', () => {
    expect(sha256Hex(new TextEncoder().encode('Café €'))).toBe(sha256Hex('Café €'));
  });

  it('always returns 64 lower-case hex characters, whatever the input size', () => {
    for (const input of ['', 'a', 'x'.repeat(100_000), new Uint8Array(3_000_000)]) {
      const hash = sha256Hex(input);
      expect(hash).toHaveLength(SHA256_HEX_LENGTH);
      expect(isSha256Hex(hash)).toBe(true);
    }
  });

  it('gives different hashes for files that differ by one byte', () => {
    expect(sha256Hex(new Uint8Array([1, 2, 3]))).not.toBe(sha256Hex(new Uint8Array([1, 2, 4])));
  });
});

describe('isSha256Hex', () => {
  it('accepts a full lower-case hash', () => {
    expect(isSha256Hex(ABC)).toBe(true);
  });

  it.each([
    ['truncated', ABC.slice(0, 63)],
    ['one character (a bare CHAR column)', ABC.slice(0, 1)],
    ['too long', `${ABC}0`],
    ['blank-padded (CHAR(64) padding)', `${ABC.slice(0, 60)}    `],
    ['upper case', ABC.toUpperCase()],
    ['non-hex', `${ABC.slice(0, 63)}g`],
    ['empty', ''],
    ['with a trailing newline', `${ABC}\n`],
  ])('rejects %s', (_label, value) => {
    expect(isSha256Hex(value)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isSha256Hex(null)).toBe(false);
    expect(isSha256Hex(undefined)).toBe(false);
    expect(isSha256Hex(123)).toBe(false);
  });
});

describe('embeddingSourceHash', () => {
  it('keeps the format jobs.embedding_hash was written with (model, newline, text)', () => {
    // Changing it would make every stored hash look stale and re-embed every job.
    const legacy = createHash('sha256').update('text-embedding-3-small\nChef in Limassol').digest('hex');
    expect(embeddingSourceHash('text-embedding-3-small', 'Chef in Limassol')).toBe(legacy);
  });

  it('changes when the model or the text changes', () => {
    const base = embeddingSourceHash('model-a', 'text');
    expect(embeddingSourceHash('model-b', 'text')).not.toBe(base);
    expect(embeddingSourceHash('model-a', 'text ')).not.toBe(base);
  });
});

describe('compareStoredHash', () => {
  const file = sha256Hex('the CV file');

  it('ok when the stored hash equals the one recomputed from the source', () => {
    expect(compareStoredHash(file, file)).toBe('ok');
  });

  it('missing when nothing is stored', () => {
    expect(compareStoredHash(null, file)).toBe('missing');
  });

  it('malformed, never "ok", for a truncated or padded prefix of the right hash', () => {
    expect(compareStoredHash(file.slice(0, 32), file)).toBe('malformed');
    expect(compareStoredHash(file.slice(0, 1), file)).toBe('malformed');
    expect(compareStoredHash(`${file.slice(0, 60)}    `, file)).toBe('malformed');
    expect(compareStoredHash(file.toUpperCase(), file)).toBe('malformed');
  });

  it('mismatch for a well-formed hash of something else', () => {
    expect(compareStoredHash(sha256Hex('another file'), file)).toBe('mismatch');
  });
});
