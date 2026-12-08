"use client";

// A suggestions panel: a search box (filled with the job title from the CV) and ready-made
// suggestions that work like switches. Picking one puts it into the field; picking it again takes
// it out, and a tick shows which are in. When the built-in library has no match, "Suggest with
// AI" asks OpenAI (lib/cv-builder/suggest-action.ts) and the answer works the same way.
// Usage:
//   <SuggestionPanel id={`cv-suggest-job-${job.id}`} kind="duties" query={job.role}
//     isSelected={(line) => isLineIn(job.description, line)}
//     onToggle={(line) => toggleEntryLine("experience", job.id, line)} />
// Place it in WithSuggestions (beside a field) or SuggestionBox (on its own).
import { useState, type JSX } from "react";
import { CircleCheckIcon, CirclePlusIcon, LoaderCircleIcon, SearchIcon, SparklesIcon } from "lucide-react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { focusRing, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { useCvSuggestions, type CvAiState, type CvAiStatus } from "@/hooks/use-cv-suggestions";
import type { CvAssistCopy } from "@/lib/cv-builder/copy";
import { CV_LIMITS } from "@/lib/cv-builder/model";
import type { CvSuggestionLibrary, CvSuggestionMatch } from "@/lib/cv-builder/suggestion-library";
import { CV_MIN_QUERY, type CvWritingKind } from "@/lib/cv-builder/suggestions";
import { cn } from "@/lib/utils";

type PanelProps = {
  /** Unique per panel, for the search box and headings. */
  id: string;
  kind: CvWritingKind;
  /** The job title (or course) from the CV, searched until the visitor types their own. */
  query: string;
  isSelected: (item: string) => boolean;
  onToggle: (item: string) => void;
};

/** What to say under the heading when there is nothing to show. */
const emptyHint = (
  copy: CvAssistCopy,
  kind: CvWritingKind,
  library: CvSuggestionLibrary | null | undefined,
  words: string,
): string => {
  if (library === undefined) return copy.loading;
  return words.length < CV_MIN_QUERY ? copy.empty[kind] : copy.noMatch[kind];
};

const SearchBox = ({ id, kind, query, titles, onChange }: {
  id: string;
  kind: CvWritingKind;
  query: string;
  titles: string[];
  onChange: (query: string) => void;
}): JSX.Element => {
  const { copy } = useCvEditor();
  const label = copy.editor.assist.searchLabel[kind];
  return (
    // Results follow the typing; Enter only keeps the page from reloading.
    <form role="search" className="relative shrink-0 border-b border-primary/30" onSubmit={(event) => event.preventDefault()}>
      <label htmlFor={`${id}-query`} className="sr-only">
        {label}
      </label>
      <input
        id={`${id}-query`}
        type="text"
        enterKeyHint="search"
        value={query}
        maxLength={CV_LIMITS.short}
        autoComplete="off"
        placeholder={label}
        list={`${id}-titles`}
        className="block h-12 w-full bg-transparent pr-12 pl-4 font-body text-base text-ink outline-none placeholder:text-gray-2/70 focus-visible:ring-2 focus-visible:ring-primary-dark focus-visible:ring-inset"
        onChange={(event) => onChange(event.target.value)}
      />
      <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-gray-2" />
      <datalist id={`${id}-titles`}>
        {titles.map((title) => (
          <option key={title} value={title} />
        ))}
      </datalist>
    </form>
  );
};

const SuggestionItem = ({ item, tags, selected, onToggle }: {
  item: string;
  tags: boolean;
  selected: boolean;
  onToggle: () => void;
}): JSX.Element => {
  const Icon = selected ? CircleCheckIcon : CirclePlusIcon;
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onToggle}
        className={cn(
          "flex min-h-11 cursor-pointer items-start gap-3 border text-left font-body text-base text-ink transition-colors",
          tags ? "items-center rounded-full py-2 pr-4 pl-3" : "w-full rounded-xl px-3 py-3",
          selected ? "border-primary bg-primary/10" : "border-ink/10 bg-white hover:border-ink/40",
          focusRing,
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn("size-5 shrink-0", !tags && "mt-0.5", selected ? "text-primary-dark" : "text-gray-2")}
        />
        <span>{item}</span>
      </button>
    </li>
  );
};

const SuggestionList = ({ shown, kind, isSelected, onToggle }: {
  shown: CvSuggestionMatch;
  kind: CvWritingKind;
  isSelected: (item: string) => boolean;
  onToggle: (item: string) => void;
}): JSX.Element => {
  const tags = kind === "skills";
  return (
    <ul
      className={cn(
        "min-h-0 flex-1 overflow-y-auto p-2 sm:p-3",
        tags ? "flex flex-wrap content-start gap-2" : "flex flex-col gap-2",
      )}
    >
      {shown.items.map((item) => (
        <SuggestionItem key={item} item={item} tags={tags} selected={isSelected(item)} onToggle={() => onToggle(item)} />
      ))}
    </ul>
  );
};

const AI_MESSAGES = {
  loading: "aiLoading",
  empty: "aiEmpty",
  failed: "aiFailed",
  rate_limited: "aiRateLimited",
} as const satisfies Record<Exclude<CvAiStatus, "idle">, keyof CvAssistCopy>;

/** "Suggest with AI", shown when the built-in library has nothing for this search. */
const AiAsk = ({ ai }: { ai: CvAiState }): JSX.Element => {
  const assist = useCvEditor().copy.editor.assist;
  const busy = ai.status === "loading";
  return (
    <div className="flex flex-col items-start gap-2 pt-1">
      <button
        type="button"
        onClick={ai.ask}
        disabled={busy || ai.status === "rate_limited"}
        className={cn(
          "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 py-2 font-body text-base font-semibold bg-primary-dark text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60",
          focusRing,
        )}
      >
        {busy ? (
          <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <SparklesIcon aria-hidden="true" className="size-4" />
        )}
        {assist.aiButton}
      </button>
      <p role="status" className={mutedTextClass}>
        {ai.status !== "idle" && assist[AI_MESSAGES[ai.status]]}
      </p>
    </div>
  );
};

export const SuggestionPanel = ({ id, kind, query: suggestedQuery, isSelected, onToggle }: PanelProps): JSX.Element => {
  const { copy, locale } = useCvEditor();
  const assist = copy.editor.assist;
  const [ownQuery, setOwnQuery] = useState<string | null>(null);
  const query = ownQuery ?? suggestedQuery;
  const { library, shown, titles, ai } = useCvSuggestions({ kind, query, locale });
  const fromAi = shown?.key.startsWith("ai:") ?? false;
  const heading = shown
    ? assist.count.replace("{count}", String(shown.items.length)).replace("{title}", shown.title)
    : assist.panelLabel;

  return (
    <section aria-labelledby={`${id}-title`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <SearchBox id={id} kind={kind} query={query} titles={titles} onChange={setOwnQuery} />
      <div className="flex shrink-0 flex-col gap-1 px-4 pt-3">
        <p id={`${id}-title`} className="flex items-center gap-2 font-body text-base font-bold text-ink">
          <SparklesIcon aria-hidden="true" className="size-4 shrink-0 text-primary-dark" />
          {heading}
        </p>
        {!shown && <p className={mutedTextClass}>{emptyHint(assist, kind, library, query.trim())}</p>}
        {!shown && ai.available && <AiAsk ai={ai} />}
        {fromAi && <p className={mutedTextClass}>{assist.aiLabel}</p>}
      </div>
      {shown && shown.items.length > 0 && (
        <SuggestionList shown={shown} kind={kind} isSelected={isSelected} onToggle={onToggle} />
      )}
    </section>
  );
};
