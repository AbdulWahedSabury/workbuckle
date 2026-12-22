// The Word CV size limit (lib/matching/cv-text.ts) must hold whatever the file says about itself.
import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { cvTextFromBytes, zipUnpacksWithin } from '@/lib/matching/cv-text';

type Entry = { name: string; data: Buffer; statedSize?: number };

/** A ZIP of `entries`; `statedSize` and `statedCount` let the archive lie about its contents. */
function zip(entries: Entry[], statedCount = entries.length): Buffer {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { name, data, statedSize = data.length } of entries) {
    const packed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(statedSize, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    files.push(local, Buffer.from(name), packed);
    directory.push(central, Buffer.from(name));
    offset += local.length + name.length + packed.length;
  }
  const listing = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(statedCount, 8);
  end.writeUInt16LE(statedCount, 10);
  end.writeUInt32LE(listing.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, listing, end]);
}

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OFFICE_DOCUMENT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function docx(text: string): Buffer {
  return zip([
    { name: '[Content_Types].xml', data: Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>') },
    {
      name: '_rels/.rels',
      data: Buffer.from(`<Relationships xmlns="${RELATIONSHIPS}"><Relationship Id="r1" Type="${OFFICE_DOCUMENT}" Target="word/document.xml"/></Relationships>`),
    },
    { name: 'word/document.xml', data: Buffer.from(`<w:document xmlns:w="${WORD}"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`) },
  ]);
}

const KB = 1024;
const filler = (bytes: number) => Buffer.alloc(bytes, 32);

describe('Word CV size limit', () => {
  it('reads the text of a normal document', async () => {
    expect(await cvTextFromBytes(docx('Chef with ten years of experience'), 'docx')).toBe('Chef with ten years of experience');
  });

  it('counts all files together, up to and including the limit', () => {
    const archive = zip([{ name: 'a', data: filler(60 * KB) }, { name: 'b', data: filler(40 * KB) }]);
    expect(zipUnpacksWithin(archive, 100 * KB)).toBe(true);
    expect(zipUnpacksWithin(archive, 100 * KB - 1)).toBe(false);
  });

  it('is not fooled by a false size or a false number of files', () => {
    expect(zipUnpacksWithin(zip([{ name: 'a', data: filler(200 * KB), statedSize: 10 }]), 100 * KB)).toBe(false);
    expect(zipUnpacksWithin(zip([{ name: 'a', data: filler(KB) }, { name: 'b', data: filler(200 * KB) }], 1), 100 * KB)).toBe(false);
  });

  it('limits tags and attributes, which cost far more memory than their size', () => {
    const archive = zip([{ name: 'a', data: Buffer.from('<a b="">'.repeat(100)) }]);
    expect(zipUnpacksWithin(archive, 100 * KB, 200)).toBe(true);
    expect(zipUnpacksWithin(archive, 100 * KB, 199)).toBe(false);
  });

  it('refuses ZIP64, shifted and damaged archives', () => {
    const good = zip([{ name: 'a', data: filler(KB) }]);
    const zip64 = Buffer.from(good);
    zip64.writeUInt16LE(0xffff, good.length - 22 + 4);
    expect(zipUnpacksWithin(good, 100 * KB)).toBe(true);
    expect(zipUnpacksWithin(zip64, 100 * KB)).toBe(false);
    expect(zipUnpacksWithin(Buffer.concat([Buffer.alloc(10), good]), 100 * KB)).toBe(false);
    expect(zipUnpacksWithin(good.subarray(0, good.length - 5), 100 * KB)).toBe(false);
    expect(zipUnpacksWithin(Buffer.from('not a zip'), 100 * KB)).toBe(false);
  });

  it('treats an oversized document as unreadable instead of parsing it', async () => {
    const bomb = zip([{ name: 'word/document.xml', data: filler(51 * KB * KB), statedSize: 1000 }]);
    expect(await cvTextFromBytes(bomb, 'docx')).toBeNull();
  });
});
