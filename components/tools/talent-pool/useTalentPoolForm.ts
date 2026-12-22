import { useState } from "react";

import { usePublicCvForm } from "@/components/form/public-cv/usePublicCvForm";
import { EMPTY_CONTACT_DETAILS, type PublicCvFields } from "@/components/form/public-cv/types";
import { joinTalentPool } from "@/lib/talent-pool/actions";

export type TalentPoolFormData = PublicCvFields & { positionId: string };

const EMPTY_FORM: TalentPoolFormData = { ...EMPTY_CONTACT_DETAILS, positionId: "", resume: null };

/** The talent pool form (usePublicCvForm), sent to the joinTalentPool Server Action. */
export function useTalentPoolForm() {
  const [isSubmitted, setIsSubmitted] = useState(false);
  const form = usePublicCvForm({ empty: EMPTY_FORM, submit: joinTalentPool, onSuccess: () => setIsSubmitted(true) });
  return { ...form, isSubmitted, startOver: () => setIsSubmitted(false) };
}
