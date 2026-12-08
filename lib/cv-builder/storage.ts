"use client";

// The visitor's CV draft, kept in their own browser (localStorage), so the builder needs no
// account and nothing is sent anywhere until the visitor chooses to send it.
// Usage (client components only):
//   const draft = useCvDraft();            // CvData, null (no draft) or undefined (not read yet)
//   getCvDraft();  saveCvDraft(next);  clearCvDraft();
//   updateCvDraft((cv) => ({ ...cv, summary }));
//
// - One draft per browser, under STORAGE_KEY. Every component reading it re-renders on a change,
//   including changes made in another tab.
// - Writes go to memory at once and to localStorage shortly after (SAVE_DELAY), so typing stays
//   fast. pagehide flushes a pending write, so closing the tab mid-word loses nothing.
// - Storage can be blocked (private mode, full quota): the builder still works for the visit, it
//   just cannot keep the draft.
// - Before the browser has been read (the server render and the first client render), the hook
//   returns undefined, so pages can show a placeholder instead of a wrong "no draft" state.
import { useSyncExternalStore } from "react";
import { parseCv, type CvData } from "@/lib/cv-builder/model";

export const STORAGE_KEY = "workbuckle.cv-builder.draft";
const SAVE_DELAY = 400;

type Snapshot = CvData | null;

let current: Snapshot | undefined;
let pendingSave: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const readStorage = (): Snapshot => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? parseCv(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
};

const writeStorage = (): void => {
  pendingSave = undefined;
  try {
    if (current) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Blocked or full: the draft lives in memory for this visit only.
  }
};

const cancelPendingSave = (): void => {
  if (pendingSave !== undefined) clearTimeout(pendingSave);
  pendingSave = undefined;
};

const flush = (): void => {
  if (pendingSave === undefined) return;
  cancelPendingSave();
  writeStorage();
};

const notify = (): void => listeners.forEach((listener) => listener());

const getSnapshot = (): Snapshot => {
  if (current === undefined) current = readStorage();
  return current;
};

const getServerSnapshot = (): undefined => undefined;

const onStorage = (event: StorageEvent): void => {
  if (event.key !== STORAGE_KEY) return;
  current = readStorage();
  notify();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", flush);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pagehide", flush);
    flush();
  };
};

/** The saved draft: CvData, null when there is none, undefined before the browser is read. */
export const useCvDraft = (): Snapshot | undefined =>
  useSyncExternalStore<Snapshot | undefined>(subscribe, getSnapshot, getServerSnapshot);

/** The draft now, outside React (event handlers). null when there is none. */
export const getCvDraft = (): CvData | null => getSnapshot();

/** Replaces the draft. */
export const saveCvDraft = (cv: CvData): void => {
  current = cv;
  notify();
  cancelPendingSave();
  pendingSave = setTimeout(writeStorage, SAVE_DELAY);
};

/** Changes the draft with a function of the current one. Does nothing when there is no draft. */
export const updateCvDraft = (change: (cv: CvData) => CvData): void => {
  const cv = getSnapshot();
  if (cv) saveCvDraft(change(cv));
};

/** Deletes the draft from memory and from the browser, at once. */
export const clearCvDraft = (): void => {
  current = null;
  cancelPendingSave();
  writeStorage();
  notify();
};
