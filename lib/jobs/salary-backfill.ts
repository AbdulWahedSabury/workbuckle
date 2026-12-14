// Pure helpers for the structured-salary backfill (scripts/backfill-salaries.ts):
// the review CSV, a strictly limited suggestion, and validation of reviewed rows.
//
// Nothing here converts a salary string into stored values. `suggestSalary` only
// fills the suggested_* columns of the export for a person to check; the apply
// step reads nothing but the salary_* columns that person filled in.

import { z } from 'zod';
import { isUuid } from '@/lib/utils';
import { structuredSalarySchema, type StructuredSalary } from '@/schemas/AdminSchemas';

// ─── CSV ─────────────────────────────────────────────────────────────────────

/** Byte order mark: lets Excel open the file as UTF-8 (€, Greek). Stripped on read. */
const BOM = '﻿';

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return BOM + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** RFC 4180: quoted fields may hold commas, doubled quotes and line breaks. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const input = text.startsWith(BOM) ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      endCell();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      endRow();
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) endRow();
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// ─── Suggestions ─────────────────────────────────────────────────────────────

/** Unambiguous currency marks only. "$" is refused: USD, AUD, CAD, ... */
const CURRENCY_MARKS: Record<string, string> = { '€': 'EUR', '£': 'GBP', EUR: 'EUR', GBP: 'GBP', USD: 'USD' };
const PERIOD_WORDS: Record<string, StructuredSalary['salaryPeriod']> = {
  hour: 'hour', hr: 'hour', day: 'day', week: 'week', month: 'month', mo: 'month', year: 'year', yr: 'year', annum: 'year',
};

// "1,400" or "1400", optional 1-2 decimals. "1.400" (dot as thousands) never matches.
const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?`;
const MONEY = String.raw`(?:(€|£|EUR|GBP|USD)\s?${AMOUNT}|${AMOUNT}\s?(€|£|EUR|GBP|USD))`;
const SALARY_PATTERN = new RegExp(
  String.raw`^${MONEY}(?:\s*[-–]\s*${MONEY})?\s*(?:\/|per)\s*(hour|hr|day|week|month|mo|year|yr|annum)$`,
  'i'
);

export type SalarySuggestion =
  | { suggestion: StructuredSalary; note: string }
  | { suggestion: null; note: string };

function money(parts: (string | undefined)[]): { currency: string; amount: string } | null {
  const [preMark, preInt, preDec, postInt, postDec, postMark] = parts;
  const mark = (preMark ?? postMark ?? '').toUpperCase();
  const int = preInt ?? postInt;
  const currency = CURRENCY_MARKS[mark];
  if (!int || !currency) return null;
  const dec = preInt ? preDec : postDec;
  return { currency, amount: int.replace(/,/g, '') + (dec ? `.${dec.padEnd(2, '0')}` : '') };
}

/**
 * A suggestion for exactly "<money> [– <money>] / <period>" with one currency,
 * e.g. "€1,400 – €1,650 / month". Anything else, such as "+ tips", "net",
 * "negotiable", a "$" or two currencies, gets no suggestion and a note saying why.
 * Even a suggestion is only that: gross or net, bonuses and so on need a person.
 */
export function suggestSalary(text: string): SalarySuggestion {
  const value = text.trim().replace(/\s+/g, ' ');
  if (!value) return { suggestion: null, note: 'No salary text.' };
  const match = SALARY_PATTERN.exec(value);
  if (!match) {
    return { suggestion: null, note: 'Not a plain "amount – amount / period": needs a person.' };
  }
  const low = money(match.slice(1, 7));
  const high = match[7] !== undefined || match[10] !== undefined ? money(match.slice(7, 13)) : low;
  const period = PERIOD_WORDS[match[13].toLowerCase()];
  if (!low || !high || !period) return { suggestion: null, note: 'Unrecognised currency or period.' };
  if (low.currency !== high.currency) return { suggestion: null, note: 'Two currencies.' };
  if (Number(low.amount) > Number(high.amount)) return { suggestion: null, note: 'Minimum above maximum.' };
  return {
    suggestion: { salaryMin: low.amount, salaryMax: high.amount, salaryCurrency: low.currency as StructuredSalary['salaryCurrency'], salaryPeriod: period },
    note: 'Suggestion only: check gross/net and extras before copying it to the salary_* columns.',
  };
}

// ─── Review file ─────────────────────────────────────────────────────────────

/** Export columns. A person fills the last four; everything else is context. */
export const BACKFILL_COLUMNS = [
  'job_id',
  'status',
  'title',
  'salary_text',
  'suggested_min',
  'suggested_max',
  'suggested_currency',
  'suggested_period',
  'suggestion_note',
  'salary_min',
  'salary_max',
  'salary_currency',
  'salary_period',
] as const;

export type BackfillJob = { id: string; status: string; title: string; salary: string };

export function exportRow(job: BackfillJob): string[] {
  const { suggestion, note } = suggestSalary(job.salary);
  return [
    job.id,
    job.status,
    job.title,
    job.salary,
    suggestion?.salaryMin ?? '',
    suggestion?.salaryMax ?? '',
    suggestion?.salaryCurrency ?? '',
    suggestion?.salaryPeriod ?? '',
    note,
    '',
    '',
    '',
    '',
  ];
}

/** A reviewed row, ready to write if the job still has this exact salary text. */
export type BackfillRow = StructuredSalary & { jobId: string; salaryText: string; line: number };

export type BackfillRowError = { line: number; jobId: string; messages: string[] };

export type ParsedBackfill = {
  rows: BackfillRow[];
  errors: BackfillRowError[];
  /** Lines with all four salary_* columns blank: not reviewed yet, left alone. */
  unreviewed: number;
};

const issueMessages = (error: z.ZodError) =>
  error.issues.map((issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`);

/** Validates every reviewed line with the same rules as the admin form. Writes nothing. */
export function parseBackfillCsv(text: string): ParsedBackfill {
  const [header, ...lines] = parseCsv(text);
  const missing = BACKFILL_COLUMNS.filter((column) => !header?.includes(column));
  if (!header || missing.length) {
    return { rows: [], errors: [{ line: 1, jobId: '', messages: [`Missing columns: ${missing.join(', ')}`] }], unreviewed: 0 };
  }
  const col = (cells: string[], name: (typeof BACKFILL_COLUMNS)[number]) => (cells[header.indexOf(name)] ?? '').trim();

  const result: ParsedBackfill = { rows: [], errors: [], unreviewed: 0 };
  const seen = new Set<string>();
  lines.forEach((cells, index) => {
    const line = index + 2;
    const jobId = col(cells, 'job_id').toLowerCase();
    const input = {
      salaryMin: col(cells, 'salary_min'),
      salaryMax: col(cells, 'salary_max'),
      salaryCurrency: col(cells, 'salary_currency'),
      salaryPeriod: col(cells, 'salary_period').toLowerCase(),
    };
    if (Object.values(input).every((v) => v === '')) {
      result.unreviewed += 1;
      return;
    }
    const messages: string[] = [];
    if (!isUuid(jobId)) messages.push('job_id: not a job id.');
    else if (seen.has(jobId)) messages.push('job_id: listed twice.');
    seen.add(jobId);
    const parsed = structuredSalarySchema.safeParse(input);
    if (!parsed.success) messages.push(...issueMessages(parsed.error));
    if (messages.length || !parsed.success) {
      result.errors.push({ line, jobId, messages });
      return;
    }
    // Raw cell, not trimmed: it must equal the stored text exactly.
    const salaryText = cells[header.indexOf('salary_text')] ?? '';
    result.rows.push({ ...parsed.data, jobId, salaryText, line });
  });
  return result;
}
