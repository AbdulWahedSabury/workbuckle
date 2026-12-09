"use client";

import { useState, type JSX } from "react";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import ContactRequestForm from "./ContactRequestForm";

interface ShowPersonalInfoButtonProps {
  /** The candidate whose personal details the visitor is asking for. */
  candidateId: string;
}

/**
 * Personal details are never shown directly: the visitor sends a request to the admins instead.
 * TODO: payment will go in front of this request.
 */
export default function ShowPersonalInfoButton({ candidateId }: ShowPersonalInfoButtonProps): JSX.Element {
  const t = useTranslations("pages.talent_pool");
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="pill"
        size="lg"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Lock aria-hidden="true" />
        {t("show_personal_info")}
      </Button>
      {open && <ContactRequestForm candidateId={candidateId} />}
    </div>
  );
}
