"use client";

import { useState, type JSX } from "react";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

interface ShowPersonalInfoButtonProps {
  /** The candidate whose contact details will be revealed once this is built. */
  candidateId: string;
}

/**
 * Placeholder for revealing a candidate's name and contact details.
 * TODO: gate on employer access, then load the details with a Server Action by candidateId.
 */
export default function ShowPersonalInfoButton({ candidateId }: ShowPersonalInfoButtonProps): JSX.Element {
  const t = useTranslations("pages.talent_pool");
  const [requested, setRequested] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="pill" size="lg" data-candidate-id={candidateId} onClick={() => setRequested(true)}>
        <Lock aria-hidden="true" />
        {t("show_personal_info")}
      </Button>
      {requested && (
        <p role="status" className="text-xs text-gray-2">
          {t("personal_info_soon")}
        </p>
      )}
    </div>
  );
}
