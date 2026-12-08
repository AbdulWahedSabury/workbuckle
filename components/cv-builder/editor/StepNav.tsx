"use client";

// The list of editor steps. Scrolls sideways on phones, wraps from 768px so every step shows.
// The current step is marked aria-current="step".
import type { JSX, Ref } from "react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { focusRing } from "@/components/cv-builder/ui/styles";
import { isCvStepKey, type CvStepKey } from "@/lib/cv-builder/copy";
import { cn } from "@/lib/utils";

export const StepNav = ({ step, listRef }: { step: CvStepKey; listRef: Ref<HTMLOListElement> }): JSX.Element => {
  const { copy, goTo } = useCvEditor();
  const { editor } = copy;
  return (
    <nav aria-label={editor.stepsLabel} className="mt-8">
      <ol ref={listRef} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 md:flex-wrap md:overflow-visible">
        {editor.steps.map(({ key, label }, index) => {
          const active = key === step;
          return (
            <li key={key} className="shrink-0">
              <button
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => isCvStepKey(key) && goTo(key)}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 font-body text-base font-bold transition-colors",
                  active ? "border-ink bg-ink text-white" : "border-ink/15 text-ink hover:border-ink/40",
                  focusRing,
                )}
              >
                <span className={cn("font-heading", active && "text-primary")}>{index + 1}</span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
