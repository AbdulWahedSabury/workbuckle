"use client";

// The CV Builder's editor: six steps, Back and Next, and the live preview in a side panel.
// Usage: <CvEditor copy={copy} locale={locale} /> on /tools/cv-builder/edit.
//
// - Steps (CV_STEPS): contact, profile, experience, education, skills, finish. The step list jumps
//   to any step. On a step change focus moves to the step's title, so keyboard and screen reader
//   users start at the top.
// - Every change saves to this browser at once (lib/cv-builder/storage.ts). Opening the editor
//   with no draft starts one in the default template.
// - The preview opens in a panel: a button by the step title from 1024px, a floating one on phones.
import { useEffect, useRef, useState, type JSX, type RefObject } from "react";
import { CheckIcon, ChevronLeftIcon, EyeIcon, LayoutTemplateIcon } from "lucide-react";
import { CvEditorProvider, useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { PreviewDrawer } from "@/components/cv-builder/editor/PreviewDrawer";
import { StepNav } from "@/components/cv-builder/editor/StepNav";
import { FinishStep } from "@/components/cv-builder/editor/finish/FinishStep";
import { ContactStep } from "@/components/cv-builder/editor/steps/ContactStep";
import { EducationStep } from "@/components/cv-builder/editor/steps/EducationStep";
import { ExperienceStep } from "@/components/cv-builder/editor/steps/ExperienceStep";
import { ProfileStep } from "@/components/cv-builder/editor/steps/ProfileStep";
import { SkillsStep } from "@/components/cv-builder/editor/steps/SkillsStep";
import { cardClass, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { Link } from "@/i18n/navigation";
import { CV_STEPS, type CvBuilderCopy, type CvStepKey } from "@/lib/cv-builder/copy";
import { emptyCv, type CvData } from "@/lib/cv-builder/model";
import { CV_BUILDER_HREFS } from "@/lib/cv-builder/routes";
import { saveCvDraft, useCvDraft } from "@/lib/cv-builder/storage";
import { DEFAULT_CV_TEMPLATE } from "@/lib/cv-builder/templates";
import type { Locale } from "@/types/locale";
import { cn } from "@/lib/utils";

const STEP_BODIES: Record<CvStepKey, (props: { cv: CvData }) => JSX.Element> = {
  contact: ContactStep,
  profile: ProfileStep,
  experience: ExperienceStep,
  education: EducationStep,
  skills: SkillsStep,
  finish: FinishStep,
};

const EditorHeader = (): JSX.Element => {
  const { editor } = useCvEditor().copy;
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{editor.title}</h1>
        <p className={cn("mt-1 flex items-center gap-1.5", mutedTextClass)}>
          <CheckIcon aria-hidden="true" className="size-4 text-primary-dark" />
          {editor.saved}
        </p>
      </div>
      <ActionButton asChild variant="outline">
        <Link href={CV_BUILDER_HREFS.templates}>
          <LayoutTemplateIcon aria-hidden="true" />
          {editor.changeTemplate}
        </Link>
      </ActionButton>
    </header>
  );
};

type StepPanelProps = {
  cv: CvData;
  step: CvStepKey;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onPreview: () => void;
};

const StepPanel = ({ cv, step, titleRef, onPreview }: StepPanelProps): JSX.Element => {
  const { copy, goTo } = useCvEditor();
  const { editor } = copy;
  const index = CV_STEPS.indexOf(step);
  const current = editor.steps.find(({ key }) => key === step) ?? editor.steps[0];
  const previous = CV_STEPS[index - 1];
  const next = CV_STEPS[index + 1];
  const Body = STEP_BODIES[step];

  return (
    <section aria-labelledby="cv-step-title" className={cn(cardClass, "mt-4 p-4 sm:p-5 md:p-8")}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="cv-step-title" ref={titleRef} tabIndex={-1} className="scroll-mt-28 font-heading text-2xl font-semibold text-ink outline-none">
            {current.title}
          </h2>
          <p className={cn("mt-2 max-w-[68ch]", mutedTextClass)}>{current.text}</p>
        </div>
        <ActionButton variant="outline" className="hidden lg:inline-flex" onClick={onPreview}>
          <EyeIcon aria-hidden="true" />
          {editor.preview}
        </ActionButton>
      </div>
      <div className="mt-6">
        <Body cv={cv} />
      </div>
      <div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-ink/10 pt-6">
        {previous ? (
          <ActionButton variant="ghost" className="-ml-3" onClick={() => goTo(previous)}>
            <ChevronLeftIcon aria-hidden="true" />
            {editor.back}
          </ActionButton>
        ) : (
          <span />
        )}
        {next && (
          <ActionButton arrow onClick={() => goTo(next)}>
            {editor.next}
          </ActionButton>
        )}
      </div>
    </section>
  );
};

/** The current step, and focus on its title (and the step list scrolled to it) after a change. */
const useSteps = () => {
  const [step, setStep] = useState<CvStepKey>("contact");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const changed = useRef(false);

  useEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    titleRef.current?.focus();
    listRef.current
      ?.querySelector<HTMLElement>('[aria-current="step"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [step]);

  const goTo = (next: CvStepKey): void => {
    changed.current = true;
    setStep(next);
  };

  return { step, goTo, titleRef, listRef };
};

export const CvEditor = ({ copy, locale }: { copy: CvBuilderCopy; locale: Locale }): JSX.Element => {
  const draft = useCvDraft();
  const { step, goTo, titleRef, listRef } = useSteps();
  const [previewOpen, setPreviewOpen] = useState(false);

  // Opened with no saved CV (a bookmark, or after deleting): start one.
  useEffect(() => {
    if (draft === null) saveCvDraft(emptyCv(DEFAULT_CV_TEMPLATE));
  }, [draft]);

  if (!draft) {
    return (
      <p role="status" className={cn("py-24 text-center", mutedTextClass)}>
        {copy.editor.loading}
      </p>
    );
  }

  return (
    <CvEditorProvider value={{ copy, locale, goTo }}>
      <div className="mx-auto max-w-6xl">
        <EditorHeader />
        <StepNav step={step} listRef={listRef} />
        <StepPanel cv={draft} step={step} titleRef={titleRef} onPreview={() => setPreviewOpen(true)} />
        {/* Phones and tablets: the preview is one tap away from anywhere on the step. */}
        <ActionButton variant="dark" className="fixed right-4 bottom-4 z-20 lg:hidden" onClick={() => setPreviewOpen(true)}>
          <EyeIcon aria-hidden="true" />
          {copy.editor.preview}
        </ActionButton>
        <PreviewDrawer cv={draft} open={previewOpen} onOpenChange={setPreviewOpen} />
      </div>
    </CvEditorProvider>
  );
};
