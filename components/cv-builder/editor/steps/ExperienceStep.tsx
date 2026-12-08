"use client";

// Editor step 3: jobs. Each job has its title, employer, place and dates (typed, or from the month
// picker; "I work here now" replaces the end date), and its duties as bullets beside suggestions
// for that job title.
import type { JSX } from "react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { EntryList } from "@/components/cv-builder/editor/EntryList";
import { BulletEditor } from "@/components/cv-builder/editor/fields/BulletEditor";
import { CvDateField } from "@/components/cv-builder/editor/fields/CvDateField";
import { SuggestionPanel } from "@/components/cv-builder/editor/suggestions/SuggestionPanel";
import { WithSuggestions } from "@/components/cv-builder/editor/suggestions/WithSuggestions";
import { Checkbox, TextField } from "@/components/cv-builder/ui/fields";
import { fieldGridClass } from "@/components/cv-builder/ui/styles";
import { toggleEntryLine, type EntryPatch } from "@/lib/cv-builder/edit";
import { CV_LIMITS, joinParts, type CvData, type CvExperience } from "@/lib/cv-builder/model";
import { updateCvDraft } from "@/lib/cv-builder/storage";
import { isLineIn } from "@/lib/cv-builder/suggestions";

type JobProps = { job: CvExperience; set: (patch: EntryPatch<"experience">) => void };

const JobDetails = ({ job, set }: JobProps): JSX.Element => {
  const { fields } = useCvEditor().copy.editor;
  const id = (field: string): string => `cv-job-${job.id}-${field}`;
  return (
    <div className={fieldGridClass}>
      <TextField id={id("role")} label={fields.role} value={job.role} maxLength={CV_LIMITS.short} onChange={(role) => set({ role })} />
      <TextField id={id("employer")} label={fields.employer} value={job.employer} maxLength={CV_LIMITS.short} onChange={(employer) => set({ employer })} />
      <TextField id={id("city")} label={fields.city} value={job.city} maxLength={CV_LIMITS.short} className="sm:col-span-2" onChange={(city) => set({ city })} />
      <CvDateField id={id("start")} label={fields.start} placeholder={fields.datePlaceholder} value={job.start} onChange={(start) => set({ start })} />
      {!job.current && (
        <CvDateField id={id("end")} label={fields.end} placeholder={fields.datePlaceholder} value={job.end} onChange={(end) => set({ end })} />
      )}
      <Checkbox id={id("current")} label={fields.current} checked={job.current} className="sm:col-span-2" onChange={(current) => set({ current })} />
    </div>
  );
};

const JobDuties = ({ job, set }: JobProps): JSX.Element => {
  const { fields, actions } = useCvEditor().copy.editor;
  return (
    <WithSuggestions
      kind="duties"
      label={fields.description}
      editor={
        <BulletEditor
          id={`cv-job-${job.id}-description`}
          label={fields.description}
          value={job.description}
          max={CV_LIMITS.description}
          placeholder={fields.descriptionHint}
          lineWord={fields.line}
          removeLabel={actions.remove}
          onChange={(description) => set({ description })}
        />
      }
      panel={
        <SuggestionPanel
          id={`cv-suggest-job-${job.id}`}
          kind="duties"
          query={job.role}
          isSelected={(line) => isLineIn(job.description, line)}
          onToggle={(line) => updateCvDraft((cv) => toggleEntryLine(cv, "experience", job.id, line))}
        />
      }
    />
  );
};

export const ExperienceStep = ({ cv }: { cv: CvData }): JSX.Element => (
  <EntryList
    list="experience"
    entries={cv.experience}
    title={(job) => joinParts([job.role, job.employer])}
    renderFields={(job, set) => (
      <div className="flex flex-col gap-5">
        <JobDetails job={job} set={set} />
        <JobDuties job={job} set={set} />
      </div>
    )}
  />
);
