"use client";

// Editor step 1: name, the job title the visitor wants, contact details and an optional photo.
// Only first and last name are required (the download checks them).
import type { JSX } from "react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { PhotoField } from "@/components/cv-builder/editor/steps/PhotoField";
import { TextField } from "@/components/cv-builder/ui/fields";
import { fieldGridClass } from "@/components/cv-builder/ui/styles";
import { setPersonal } from "@/lib/cv-builder/edit";
import { CV_LIMITS, type CvData, type CvPersonal } from "@/lib/cv-builder/model";
import { updateCvDraft } from "@/lib/cv-builder/storage";

type TextKey = Exclude<keyof CvPersonal, "photo">;

type FieldSpec = {
  field: TextKey;
  autoComplete: string;
  type?: "email" | "tel" | "url";
  max?: number;
  required?: boolean;
  /** Spans both columns. */
  wide?: boolean;
};

/** The text fields, in order, with their input type and browser autofill hint. */
const FIELDS: FieldSpec[] = [
  { field: "firstName", autoComplete: "given-name", required: true },
  { field: "lastName", autoComplete: "family-name", required: true },
  { field: "headline", autoComplete: "organization-title", wide: true },
  { field: "email", autoComplete: "email", type: "email" },
  { field: "phone", autoComplete: "tel", type: "tel" },
  { field: "city", autoComplete: "address-level2" },
  { field: "country", autoComplete: "country-name" },
  { field: "website", autoComplete: "url", type: "url", max: CV_LIMITS.url, wide: true },
];

export const ContactStep = ({ cv }: { cv: CvData }): JSX.Element => {
  const { fields } = useCvEditor().copy.editor;
  return (
    <div className={fieldGridClass}>
      {FIELDS.map(({ field, autoComplete, type, max, required, wide }) => (
        <TextField
          key={field}
          id={`cv-${field}`}
          label={fields[field]}
          type={type}
          autoComplete={autoComplete}
          maxLength={max ?? CV_LIMITS.short}
          required={required}
          value={cv.personal[field]}
          onChange={(value) => updateCvDraft((next) => setPersonal(next, field, value))}
          className={wide ? "sm:col-span-2" : undefined}
        />
      ))}
      <PhotoField photo={cv.personal.photo} />
    </div>
  );
};
