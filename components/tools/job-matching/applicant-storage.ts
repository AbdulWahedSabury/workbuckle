// The details and CV a visitor sent to Job Matching, kept in their own browser (IndexedDB) so
// "Apply now" on a matched job sends the application at once, with no form to fill in again.
// Same behaviour as the Mavromatis site's Job Matching.
// Usage (client components only):
//   await saveApplicant(form);                          // after a successful match
//   const applicant = await loadApplicant();            // null when none, expired or storage is blocked
//   const result = await sendApplication(jobId, applicant, captchaToken);
//   await clearApplicant();                             // "Match another CV"
//
// - IndexedDB, not localStorage: a CV can be up to 10 MB, far over localStorage's quota.
// - Kept for MAX_AGE_MS, like the saved results (./match-storage.ts), then deleted.
// - Nothing leaves the browser except the application the visitor asks to send.
import { CAPTCHA_FIELD } from "@/lib/captcha/config";
import { submitApplication } from "@/lib/jobs/actions";
import type { ApplicationResult } from "@/lib/jobs/submit-application";

export interface Applicant {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedin: string;
  cv: File;
}

type Stored = Applicant & { savedAt: number };

const DB_NAME = "workbuckle-job-matching";
const STORE = "applicant";
const KEY = "current";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Opens the database, or null where IndexedDB is missing or blocked (some private modes). */
function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Runs one request on the store; resolves with its result, or null on any failure. */
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Keeps the matching form's details and CV for one-click applications. */
export async function saveApplicant(applicant: Applicant): Promise<void> {
  const stored: Stored = { ...applicant, savedAt: Date.now() };
  await run("readwrite", (store) => store.put(stored, KEY));
}

export async function clearApplicant(): Promise<void> {
  await run("readwrite", (store) => store.delete(KEY));
}

/** The kept details and CV, or null when there are none or they are older than a day. */
export async function loadApplicant(): Promise<Applicant | null> {
  const stored = await run<Stored>("readonly", (store) => store.get(KEY));
  if (!stored || !(stored.cv instanceof Blob)) return null;
  if (Date.now() - stored.savedAt > MAX_AGE_MS) {
    await clearApplicant();
    return null;
  }
  const { firstName, lastName, email, phone, linkedin, cv } = stored;
  return { firstName, lastName, email, phone, linkedin, cv };
}

/** Applies for a job with the kept details and CV, through the apply form's Server Action. */
export async function sendApplication(
  jobId: string,
  applicant: Applicant,
  captchaToken: string | null
): Promise<ApplicationResult> {
  const body = new FormData();
  body.append("firstName", applicant.firstName);
  body.append("lastName", applicant.lastName);
  body.append("email", applicant.email);
  body.append("phone", applicant.phone);
  body.append("linkedin", applicant.linkedin);
  // A CV read back from IndexedDB is backed by the browser's disk store, and Chrome can upload such
  // files without a declared size. Copied into memory first, so the request always carries one.
  const cv = new File([await applicant.cv.arrayBuffer()], applicant.cv.name, { type: applicant.cv.type });
  body.append("cv", cv, cv.name);
  if (captchaToken) body.append(CAPTCHA_FIELD, captchaToken);
  return submitApplication(jobId, body);
}
