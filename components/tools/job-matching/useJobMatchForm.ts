import { usePublicCvForm } from "@/components/form/public-cv/usePublicCvForm";
import { EMPTY_CONTACT_DETAILS, type PublicCvFields } from "@/components/form/public-cv/types";
import { matchJobs } from "@/lib/jobs/actions";
import type { PublicMatchResult } from "@/lib/matching/public-match";
import { saveApplicant } from "./applicant-storage";
import { saveMatches } from "./match-storage";

const EMPTY_FORM: PublicCvFields = { ...EMPTY_CONTACT_DETAILS, resume: null };

/** Keeps the details and CV (./applicant-storage.ts) and the results (./match-storage.ts), which swaps the form for them. */
async function keepMatch(result: Extract<PublicMatchResult, { ok: true }>, form: PublicCvFields): Promise<void> {
  const { resume, ...details } = form;
  if (resume) await saveApplicant({ ...details, cv: resume });
  saveMatches({ readable: result.readable, matches: result.matches, pending: result.pending, requestToken: result.requestToken });
}

/** The Job Matching form (usePublicCvForm), sent to the matchJobs Server Action. */
export function useJobMatchForm() {
  return usePublicCvForm({ empty: EMPTY_FORM, submit: matchJobs, onSuccess: keepMatch });
}
