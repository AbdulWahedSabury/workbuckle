"use client";

// Editor step 4: schools and courses (with what was studied, beside course suggestions), then
// certificates and licences.
import type { JSX } from "react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { EntryList } from "@/components/cv-builder/editor/EntryList";
import { BulletEditor } from "@/components/cv-builder/editor/fields/BulletEditor";
import { CvDateField } from "@/components/cv-builder/editor/fields/CvDateField";
import { SuggestionPanel } from "@/components/cv-builder/editor/suggestions/SuggestionPanel";
import { WithSuggestions } from "@/components/cv-builder/editor/suggestions/WithSuggestions";
import { TextField } from "@/components/cv-builder/ui/fields";
import { fieldGridClass } from "@/components/cv-builder/ui/styles";
import { toggleEntryLine, type EntryPatch } from "@/lib/cv-builder/edit";
import { CV_LIMITS, joinParts, type CvCertificate, type CvData, type CvEducation } from "@/lib/cv-builder/model";
import { updateCvDraft } from "@/lib/cv-builder/storage";
import { isLineIn } from "@/lib/cv-builder/suggestions";

type SchoolProps = { school: CvEducation; set: (patch: EntryPatch<"education">) => void };

const SchoolDetails = ({ school, set }: SchoolProps): JSX.Element => {
  const { fields } = useCvEditor().copy.editor;
  const id = (field: string): string => `cv-school-${school.id}-${field}`;
  return (
    <div className={fieldGridClass}>
      <TextField id={id("qualification")} label={fields.qualification} value={school.qualification} maxLength={CV_LIMITS.short} className="sm:col-span-2" onChange={(qualification) => set({ qualification })} />
      <TextField id={id("school")} label={fields.school} value={school.school} maxLength={CV_LIMITS.short} onChange={(value) => set({ school: value })} />
      <TextField id={id("city")} label={fields.city} value={school.city} maxLength={CV_LIMITS.short} onChange={(city) => set({ city })} />
      <CvDateField id={id("start")} label={fields.start} placeholder={fields.datePlaceholder} value={school.start} onChange={(start) => set({ start })} />
      <CvDateField id={id("end")} label={fields.end} placeholder={fields.datePlaceholder} value={school.end} onChange={(end) => set({ end })} />
    </div>
  );
};

const SchoolCourse = ({ school, set }: SchoolProps): JSX.Element => {
  const { fields, actions } = useCvEditor().copy.editor;
  return (
    <WithSuggestions
      kind="education"
      label={fields.description}
      editor={
        <BulletEditor
          id={`cv-school-${school.id}-description`}
          label={fields.description}
          value={school.description}
          max={CV_LIMITS.description}
          placeholder={fields.courseHint}
          lineWord={fields.line}
          removeLabel={actions.remove}
          onChange={(description) => set({ description })}
        />
      }
      panel={
        <SuggestionPanel
          id={`cv-suggest-school-${school.id}`}
          kind="education"
          query={school.qualification}
          isSelected={(line) => isLineIn(school.description, line)}
          onToggle={(line) => updateCvDraft((cv) => toggleEntryLine(cv, "education", school.id, line))}
        />
      }
    />
  );
};

const CertificateFields = ({ item, set }: { item: CvCertificate; set: (patch: EntryPatch<"certificates">) => void }): JSX.Element => {
  const { fields } = useCvEditor().copy.editor;
  const id = (field: string): string => `cv-certificate-${item.id}-${field}`;
  return (
    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-[1fr_1fr_8rem]">
      <TextField id={id("name")} label={fields.certificate} value={item.name} maxLength={CV_LIMITS.short} onChange={(name) => set({ name })} />
      <TextField id={id("issuer")} label={fields.issuer} value={item.issuer} maxLength={CV_LIMITS.short} onChange={(issuer) => set({ issuer })} />
      <TextField id={id("year")} label={fields.year} value={item.year} maxLength={CV_LIMITS.date} onChange={(year) => set({ year })} />
    </div>
  );
};

export const EducationStep = ({ cv }: { cv: CvData }): JSX.Element => (
  <div className="flex flex-col gap-10">
    <EntryList
      list="education"
      entries={cv.education}
      title={(school) => joinParts([school.qualification, school.school])}
      renderFields={(school, set) => (
        <div className="flex flex-col gap-5">
          <SchoolDetails school={school} set={set} />
          <SchoolCourse school={school} set={set} />
        </div>
      )}
    />
    <EntryList
      list="certificates"
      entries={cv.certificates}
      title={(item) => item.name}
      renderFields={(item, set) => <CertificateFields item={item} set={set} />}
    />
  </div>
);
