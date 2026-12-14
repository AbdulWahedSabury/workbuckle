// The visitor's last Job Matching results, kept in their own browser (localStorage) so a refresh,
// or coming back later the same day, shows them again instead of the empty form. Same behaviour as
// the Mavromatis site's Job Matching.
// Usage (client components only):
//   const saved = useSavedMatches();   // results, null (none) or undefined (not read yet)
//   saveMatches(outcome);  markApplied(jobId);  clearMatches();
//
// - Only the results are kept here: job summaries, match scores and which jobs were applied for.
//   The details and CV for one-click applications are in ./applicant-storage.ts.
// - Results expire after MAX_AGE_MS, because jobs close and new ones open.
// - Storage can be blocked (private mode, full quota): the results then last for the visit only.
import { useSyncExternalStore } from "react";

import type { PublicJobMatch } from "@/lib/matching/public-match";

export interface SavedMatches {
  readable: boolean;
  matches: PublicJobMatch[];
  pending: boolean;
  failed: boolean;
  requestToken?: string;
  /** Ids of the matched jobs the visitor has applied for from this page. */
  applied: string[];
}

const STORAGE_KEY = "workbuckle:job-matching";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const listeners = new Set<() => void>();
/** The last raw value read and what it parsed to, so the snapshot stays the same object. */
let cache: { raw: string | null; value: SavedMatches | null } = { raw: null, value: null };

function isMatch(value: unknown): value is PublicJobMatch {
  if (typeof value !== "object" || value === null) return false;
  const job = value as Record<string, unknown>;
  return typeof job.id === "string" && typeof job.title === "string" && typeof job.match === "number";
}

/** Saved results that are well formed and not expired, else null. */
function parse(raw: string | null): SavedMatches | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (typeof data.savedAt !== "number" || Date.now() - data.savedAt > MAX_AGE_MS) return null;
    if (typeof data.readable !== "boolean" || !Array.isArray(data.matches)) return null;
    if (!data.matches.every(isMatch)) return null;
    const applied = Array.isArray(data.applied)
      ? data.applied.filter((id): id is string => typeof id === "string")
      : [];
    return {
      readable: data.readable,
      matches: data.matches,
      applied,
      pending: data.pending === true && typeof data.requestToken === 'string',
      failed: data.failed === true,
      ...(typeof data.requestToken === 'string' ? { requestToken: data.requestToken } : {}),
    };
  } catch {
    return null;
  }
}

function read(): SavedMatches | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Blocked storage: what was saved during this visit lives in memory only.
    return cache.value;
  }
  if (raw !== cache.raw) cache = { raw, value: parse(raw) };
  return cache.value;
}

function write(raw: string | null): void {
  try {
    if (raw === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // Blocked or full: kept in memory for this visit only.
  }
  cache = { raw, value: parse(raw) };
  listeners.forEach((listener) => listener());
}

/** Keeps these results for the next visit to the page. */
export function saveMatches({ readable, matches, pending = false, failed = false, requestToken }: {
  readable: boolean;
  matches: PublicJobMatch[];
  pending?: boolean;
  failed?: boolean;
  requestToken?: string;
}): void {
  write(JSON.stringify({ savedAt: Date.now(), readable, matches, pending, failed, requestToken, applied: [] }));
}

/** Marks a matched job as applied for, so its card says so after a refresh too. */
export function markApplied(jobId: string): void {
  const saved = read();
  if (!saved || !cache.raw || saved.applied.includes(jobId)) return;
  // cache.raw parsed into `saved`, so it is valid JSON; its savedAt is kept as it is.
  const data = JSON.parse(cache.raw) as Record<string, unknown>;
  write(JSON.stringify({ ...data, applied: [...saved.applied, jobId] }));
}

/** Forgets the saved results, e.g. before matching another CV. */
export function clearMatches(): void {
  write(null);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The saved results; undefined on the server and the first client render, before storage is read. */
export function useSavedMatches(): SavedMatches | null | undefined {
  return useSyncExternalStore<SavedMatches | null | undefined>(subscribe, read, () => undefined);
}
