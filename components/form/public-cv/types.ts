/** The contact details every public CV form asks for (job application, Job Matching, talent pool). */
export interface ContactDetails {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedin: string;
}

export type ContactFieldName = keyof ContactDetails;

/** Base shape of a public CV form's state; forms add their own string fields. */
export type PublicCvFields = ContactDetails & { resume: File | null };

export const EMPTY_CONTACT_DETAILS: ContactDetails = { firstName: "", lastName: "", email: "", phone: "", linkedin: "" };

/** What the Server Actions behind these forms return: success, or a message safe to show. */
export type PublicCvSubmitResult = { ok: true } | { ok: false; message: string };
