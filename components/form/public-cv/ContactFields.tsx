import type { ReactNode } from "react";
import { Link2 } from "lucide-react";
import { useTranslations } from "next-intl";

import FormTextField from "@/components/jobs/apply/FormTextField";
import { NAME_FIELDS } from "@/components/jobs/apply/applyConfig";
import type { ContactDetails, ContactFieldName } from "./types";

interface ContactFieldsProps {
  values: ContactDetails;
  onChange: (name: ContactFieldName, value: string) => void;
  /** Shown next to LinkedIn in a two-column row; without it LinkedIn takes the full width. */
  linkedinSibling?: ReactNode;
}

/** Name, email and phone in two-column rows, then LinkedIn. Labels from apply.fields. */
export default function ContactFields({ values, onChange, linkedinSibling }: ContactFieldsProps) {
  const t = useTranslations("apply.fields");

  const linkedin = (
    <FormTextField
      name="linkedin"
      label={t("linkedin.label")}
      type="url"
      placeholder={t("linkedin.placeholder")}
      icon={Link2}
      value={values.linkedin}
      onChange={(value) => onChange("linkedin", value)}
    />
  );

  return (
    <>
      {NAME_FIELDS.map((row, rowIndex) => (
        <div key={rowIndex} className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {row.map(({ name, messageKey, ...field }) => (
            <FormTextField
              key={name}
              name={name}
              label={t(`${messageKey}.label`)}
              type={field.type}
              placeholder={t(`${messageKey}.placeholder`)}
              icon={field.icon}
              required={field.required}
              autoComplete={field.autoComplete}
              value={values[name]}
              onChange={(value) => onChange(name, value)}
            />
          ))}
        </div>
      ))}
      {linkedinSibling ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {linkedin}
          {linkedinSibling}
        </div>
      ) : (
        linkedin
      )}
    </>
  );
}
