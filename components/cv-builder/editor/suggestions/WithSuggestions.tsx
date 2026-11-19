"use client";

// Where a suggestions panel sits.
// - WithSuggestions: a field's heading, then two boxes: the visitor's own text and the
//   suggestions. Side by side when the space is 672px or wider (a container query, so it follows
//   the room the form has, not the screen); stacked below that.
// - SuggestionBox: a panel on its own (the skills).
// In a language without a suggestion library both show only the visitor's own field.
import type { JSX, ReactNode } from "react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { mutedTextClass } from "@/components/cv-builder/ui/styles";
import { hasCvSuggestions } from "@/lib/cv-builder/suggestion-library";
import type { CvWritingKind } from "@/lib/cv-builder/suggestions";
import { cn } from "@/lib/utils";

/** The two boxes share one height, each scrolling on its own. */
const paneClass = "flex h-[26rem] min-w-0 flex-col overflow-hidden rounded-xl border";

/** The line under suggestions: pick only what is true, and where the words come from. */
const SuggestionNote = (): JSX.Element => {
  const { assist } = useCvEditor().copy.editor;
  return (
    <p className={mutedTextClass}>
      {assist.check} {assist.privacy}
    </p>
  );
};

export const WithSuggestions = ({
  kind,
  label,
  editor,
  panel,
}: {
  kind: Exclude<CvWritingKind, "skills">;
  label: string;
  editor: ReactNode;
  panel: ReactNode;
}): JSX.Element => {
  const { copy, locale } = useCvEditor();
  const suggest = hasCvSuggestions(locale);
  return (
    <div className="@container flex flex-col gap-4">
      <div>
        <p className="font-body text-base font-bold text-ink">{label}</p>
        {suggest && <p className={cn("mt-1 max-w-[68ch]", mutedTextClass)}>{copy.editor.assist.paneIntro[kind]}</p>}
      </div>
      <div className={cn("grid gap-4", suggest && "@2xl:grid-cols-2")}>
        <div className={cn(paneClass, "border-ink/15 bg-white transition-colors focus-within:border-primary-dark", !suggest && "h-auto min-h-48")}>
          <div className="min-h-0 flex-1 overflow-y-auto p-1 sm:p-2">{editor}</div>
        </div>
        {suggest && <div className={cn(paneClass, "border-primary/40 bg-primary/5")}>{panel}</div>}
      </div>
      {suggest && <SuggestionNote />}
    </div>
  );
};

export const SuggestionBox = ({ children }: { children: ReactNode }): JSX.Element | null => {
  const { locale } = useCvEditor();
  if (!hasCvSuggestions(locale)) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex max-h-[26rem] min-w-0 flex-col overflow-hidden rounded-xl border border-primary/40 bg-primary/5">
        {children}
      </div>
      <SuggestionNote />
    </div>
  );
};
