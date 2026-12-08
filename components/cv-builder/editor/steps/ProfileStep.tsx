"use client";

// Editor step 2: the profile paragraph, beside ready-made profiles for the job the visitor wants.
import type { JSX } from "react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { SuggestionPanel } from "@/components/cv-builder/editor/suggestions/SuggestionPanel";
import { WithSuggestions } from "@/components/cv-builder/editor/suggestions/WithSuggestions";
import { setSummary } from "@/lib/cv-builder/edit";
import { CV_LIMITS, type CvData } from "@/lib/cv-builder/model";
import { updateCvDraft } from "@/lib/cv-builder/storage";
import { defaultCvSearch, isTextIn, toggleText } from "@/lib/cv-builder/suggestions";

export const ProfileStep = ({ cv }: { cv: CvData }): JSX.Element => {
  const { fields } = useCvEditor().copy.editor;
  return (
    <WithSuggestions
      kind="summary"
      label={fields.summary}
      editor={
        <textarea
          id="cv-summary"
          aria-label={fields.summary}
          value={cv.summary}
          maxLength={CV_LIMITS.paragraph}
          placeholder={fields.summaryPlaceholder}
          className="block h-full min-h-44 w-full resize-none rounded-xl bg-transparent px-3 py-2.5 font-body text-base leading-relaxed text-ink outline-none placeholder:text-gray-2/70"
          onChange={(event) => updateCvDraft((next) => setSummary(next, event.target.value))}
        />
      }
      panel={
        <SuggestionPanel
          id="cv-suggest-summary"
          kind="summary"
          query={defaultCvSearch(cv, "summary")}
          isSelected={(paragraph) => isTextIn(cv.summary, paragraph)}
          onToggle={(paragraph) =>
            updateCvDraft((next) => setSummary(next, toggleText(next.summary, paragraph, CV_LIMITS.paragraph)))
          }
        />
      }
    />
  );
};
