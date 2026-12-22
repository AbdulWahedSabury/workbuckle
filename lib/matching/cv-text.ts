import 'server-only';
import { inflateRawSync } from 'node:zlib';
// Must load before pdf-parse: it gives pdf.js the DOMMatrix/ImageData/Path2D it
// needs on a server (from @napi-rs/canvas, imported here so deployments trace it)
// and the pdf.js worker inline, so nothing is read from a file path at runtime.
import { CanvasFactory, getData } from 'pdf-parse/worker';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { CV_BUCKET, cvFileHash } from '@/lib/cv-storage';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { normalizeText } from './vector';

/** Stored CV text is capped; the embedding reads far less than this anyway (see MAX_EMBED_WORDS). */
const MAX_CV_TEXT_CHARS = 20_000;

/** Pages read from a PDF. A CV is a few pages; a crafted file can claim thousands. */
const MAX_PDF_PAGES = 15;

/** Most a .docx may unpack to. A real CV is a few MB; a zip bomb unpacks to gigabytes. */
const MAX_DOCX_UNPACKED_BYTES = 50 * 1024 * 1024;

/**
 * Most tags and attributes a .docx may hold. The parser keeps about 1.5 KB in memory for each,
 * so a few MB of empty tags would use gigabytes. A real CV has tens of thousands at most.
 */
const MAX_DOCX_MARKUP = 300_000;

PDFParse.setWorker(getData());

async function pdfText(data: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data, CanvasFactory });
  try {
    // A plain newline between pages instead of the default "-- 1 of 2 --" marker.
    return (await parser.getText({ pageJoiner: '\n', first: MAX_PDF_PAGES })).text;
  } finally {
    await parser.destroy();
  }
}

/** The archive's directory of files, or null when it isn't a plain, well-formed ZIP. */
function zipDirectory(buffer: Buffer): { start: number; end: number } | null {
  const END_SIGNATURE = 0x06054b50;
  // The end record sits in the last 22 bytes plus an optional comment of up to 65,535.
  const searchFrom = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= searchFrom; i--) {
    if (buffer.readUInt32LE(i) !== END_SIGNATURE) continue;
    const start = buffer.readUInt32LE(i + 16);
    // ZIP64 (fields at their maximum) and shifted archives make readers look elsewhere
    // for the files, so what is measured here might not be what gets unpacked.
    const zip64 = [4, 6, 8, 10].some((field) => buffer.readUInt16LE(i + field) === 0xffff);
    return zip64 || start + buffer.readUInt32LE(i + 12) !== i ? null : { start, end: i };
  }
  return null;
}

/** One file's unpacked contents; null when they are over `limit` bytes or unreadable. */
function unpackEntry(buffer: Buffer, entry: number, limit: number): Buffer | null {
  const LOCAL_SIGNATURE = 0x04034b50;
  const local = buffer.readUInt32LE(entry + 42);
  if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== LOCAL_SIGNATURE) return null;
  const from = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
  const packed = buffer.readUInt32LE(entry + 20);
  if (from + packed > buffer.length) return null;

  const method = buffer.readUInt16LE(entry + 10);
  const data = buffer.subarray(from, from + packed);
  if (method === 0) return packed <= limit ? data : null; // Stored as is.
  if (method !== 8 || limit < 1) return null; // Word only uses deflate.
  try {
    return inflateRawSync(data, { maxOutputLength: limit });
  } catch {
    return null; // Over the limit, or damaged.
  }
}

/** Tags and attributes in a file, counted by their `<` and `=` (pictures hold a few by chance). */
function countMarkup(data: Buffer): number {
  let count = 0;
  for (const byte of data) if (byte === 0x3c || byte === 0x3d) count++;
  return count;
}

/**
 * True when everything in a ZIP really unpacks to at most `maxBytes` and `maxMarkup`. Each file is
 * unpacked with a hard cap: the sizes a ZIP states about itself are written by whoever
 * made it, so a zip bomb simply states small ones. False for an unreadable ZIP.
 */
export function zipUnpacksWithin(buffer: Buffer, maxBytes: number, maxMarkup = MAX_DOCX_MARKUP): boolean {
  const ENTRY_SIGNATURE = 0x02014b50;
  const directory = zipDirectory(buffer);
  if (!directory) return false;
  let remaining = maxBytes;
  let markup = 0;
  // Walks to the end of the directory rather than trusting the stated number of files.
  for (let entry = directory.start; entry < directory.end; ) {
    if (entry + 46 > directory.end || buffer.readUInt32LE(entry) !== ENTRY_SIGNATURE) return false;
    const data = unpackEntry(buffer, entry, remaining);
    if (!data) return false;
    remaining -= data.length;
    markup += countMarkup(data);
    if (markup > maxMarkup) return false;
    entry += 46 + buffer.readUInt16LE(entry + 28) + buffer.readUInt16LE(entry + 30) + buffer.readUInt16LE(entry + 32);
  }
  return true;
}

async function docxText(buffer: Buffer): Promise<string | null> {
  // Not a readable ZIP, or far bigger than any CV: treated as unreadable instead of parsed.
  if (!zipUnpacksWithin(buffer, MAX_DOCX_UNPACKED_BYTES)) return null;
  return (await mammoth.extractRawText({ buffer })).value;
}

/**
 * Downloads a CV from storage and returns the SHA-256 of its bytes and its plain
 * text. text is null when there is none to read: an old binary .doc, a scanned
 * PDF with no text layer, or an empty file. Download and parse errors are thrown
 * for the caller to log.
 */
export async function readStoredCv(objectPath: string): Promise<{ fileHash: string; text: string | null }> {
  const ext = objectPath.split('.').pop()?.toLowerCase() ?? '';
  const { data, error } = await getSupabaseAdmin().storage.from(CV_BUCKET).download(objectPath);
  if (error) throw error;
  const bytes = Buffer.from(await data.arrayBuffer());
  return { fileHash: cvFileHash(bytes), text: await cvTextFromBytes(bytes, ext) };
}

/**
 * Plain text of a CV already in memory (checked with readCvFile), or null when
 * there is none to read: a .doc, a scanned PDF or an empty file.
 */
export async function cvTextFromBytes(buffer: Buffer, ext: string): Promise<string | null> {
  if (ext !== 'pdf' && ext !== 'docx') return null;
  const raw = ext === 'pdf' ? await pdfText(new Uint8Array(buffer)) : await docxText(buffer);
  if (raw === null) return null;
  const text = normalizeText(raw).slice(0, MAX_CV_TEXT_CHARS);
  return text || null;
}
