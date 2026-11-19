"use client";

// Editor step 5: skills, as short tags, and languages with their level (CEFR, or native).
// - A skill is added with Enter or the Add button; duplicates (in any case) are ignored.
// - Each tag has a 44px remove button named for screen readers ("Remove: Opera PMS").
// - A suggestions panel offers skills for the job the visitor wants: pick one to add it, pick it
//   again to take it out.
import { useState, type JSX } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { EntryList } from "@/components/cv-builder/editor/EntryList";
import { SuggestionPanel } from "@/components/cv-builder/editor/suggestions/SuggestionPanel";
import { SuggestionBox } from "@/components/cv-builder/editor/suggestions/WithSuggestions";
import { SelectField, TextField } from "@/components/cv-builder/ui/fields";
import { fieldGridClass, focusRing, inputClass, labelClass, mutedTextClass, subheadingClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { addSkill, removeSkill, skillIndex, toggleSkill } from "@/lib/cv-builder/edit";
import { CV_LANGUAGE_LEVELS, CV_LIMITS, type CvData } from "@/lib/cv-builder/model";
import { updateCvDraft } from "@/lib/cv-builder/storage";
import { defaultCvSearch } from "@/lib/cv-builder/suggestions";
import { cn } from "@/lib/utils";

const SkillTags = ({ skills }: { skills: string[] }): JSX.Element => {
  const { editor } = useCvEditor().copy;
  if (skills.length === 0) return <p className={cn("mt-2", mutedTextClass)}>{editor.skillsEmpty}</p>;
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {skills.map((skill, index) => (
        <li
          key={`${index}-${skill}`}
          className="flex min-h-11 items-center gap-1 rounded-full border border-primary bg-primary/10 pl-4 font-body text-base text-ink"
        >
          {skill}
          <button
            type="button"
            aria-label={`${editor.actions.remove}: ${skill}`}
            onClick={() => updateCvDraft((cv) => removeSkill(cv, index))}
            className={cn("grid size-11 cursor-pointer place-items-center rounded-full text-gray-2 hover:text-ink", focusRing)}
          >
            <XIcon aria-hidden="true" className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
};

const SkillInput = (): JSX.Element => {
  const { editor } = useCvEditor().copy;
  const [skill, setSkill] = useState("");
  const add = (): void => {
    updateCvDraft((cv) => addSkill(cv, skill));
    setSkill("");
  };
  return (
    <div className="mt-5 flex flex-col gap-2">
      <label htmlFor="cv-skill" className={labelClass}>
        {editor.fields.skill}
      </label>
      <div className="flex gap-3">
        <input
          id="cv-skill"
          value={skill}
          maxLength={CV_LIMITS.skill}
          autoComplete="off"
          aria-describedby="cv-skill-hint"
          className={cn(inputClass, "flex-1")}
          onChange={(event) => setSkill(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
        />
        <ActionButton variant="outline" disabled={!skill.trim()} onClick={add}>
          <PlusIcon aria-hidden="true" />
          {editor.actions.add}
        </ActionButton>
      </div>
      <p id="cv-skill-hint" className={mutedTextClass}>
        {editor.fields.skillHint}
      </p>
    </div>
  );
};

const LanguageList = ({ cv }: { cv: CvData }): JSX.Element => {
  const { editor, document } = useCvEditor().copy;
  const levels = CV_LANGUAGE_LEVELS.map((level) => ({ value: level, label: document.levels[level] }));
  return (
    <EntryList
      list="languages"
      entries={cv.languages}
      title={(language) => language.name}
      renderFields={(language, set) => (
        <div className={fieldGridClass}>
          <TextField id={`cv-language-${language.id}-name`} label={editor.fields.language} value={language.name} maxLength={CV_LIMITS.short} onChange={(name) => set({ name })} />
          <SelectField id={`cv-language-${language.id}-level`} label={editor.fields.level} value={language.level} options={levels} onChange={(level) => set({ level })} />
        </div>
      )}
    />
  );
};

export const SkillsStep = ({ cv }: { cv: CvData }): JSX.Element => {
  const { editor } = useCvEditor().copy;
  return (
    <div className="flex flex-col gap-10">
      <div>
        <h3 className={subheadingClass}>{editor.skillsTitle}</h3>
        <SkillTags skills={cv.skills} />
        {cv.skills.length < CV_LIMITS.skills && <SkillInput />}
        <div className="mt-5">
          <SuggestionBox>
            <SuggestionPanel
              id="cv-suggest-skills"
              kind="skills"
              query={defaultCvSearch(cv, "skills")}
              isSelected={(item) => skillIndex(cv, item) >= 0}
              onToggle={(item) => updateCvDraft((next) => toggleSkill(next, item))}
            />
          </SuggestionBox>
        </div>
      </div>
      <LanguageList cv={cv} />
    </div>
  );
};
