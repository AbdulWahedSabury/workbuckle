"use client";

// A list of CV entries the visitor can add to, reorder and remove: jobs, education, certificates,
// languages. Each entry is a card with its own fields.
// Usage:
//   <EntryList list="experience" entries={cv.experience} title={(job) => job.role}
//     renderFields={(job, set) => <TextField … onChange={(role) => set({ role })} />} />
//
// - The list's words come from cvBuilder.editor.lists[list].
// - "Add" appends an empty entry and moves focus to its first field.
// - Move up, move down and remove are 44px icon buttons named with the entry ("Move up: Waiter").
// - renderFields gets a `set` that saves a change to that entry.
import { useEffect, useRef, type JSX, type ReactNode } from "react";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { cardClass, mutedTextClass, subheadingClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { addEntry, moveEntry, removeEntry, updateEntry, type EntryPatch } from "@/lib/cv-builder/edit";
import { CV_LIMITS, type CvEntry, type CvListKey } from "@/lib/cv-builder/model";
import { updateCvDraft } from "@/lib/cv-builder/storage";
import { cn } from "@/lib/utils";

type EntryCardProps<K extends CvListKey> = {
  list: K;
  entry: CvEntry<K>;
  name: string;
  first: boolean;
  last: boolean;
  children: ReactNode;
};

const EntryCard = <K extends CvListKey>({ list, entry, name, first, last, children }: EntryCardProps<K>): JSX.Element => {
  const { actions } = useCvEditor().copy.editor;
  const move = (by: -1 | 1) => () => updateCvDraft((cv) => moveEntry(cv, list, entry.id, by));
  return (
    <li data-entry-id={entry.id} className={cn(cardClass, "p-3 sm:p-4 md:p-6")}>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate font-body text-base font-bold text-ink">{name}</p>
        <div className="-mr-2 flex shrink-0">
          <ActionButton variant="ghost" size="icon" aria-label={`${actions.moveUp}: ${name}`} disabled={first} onClick={move(-1)}>
            <ArrowUpIcon aria-hidden="true" />
          </ActionButton>
          <ActionButton variant="ghost" size="icon" aria-label={`${actions.moveDown}: ${name}`} disabled={last} onClick={move(1)}>
            <ArrowDownIcon aria-hidden="true" />
          </ActionButton>
          <ActionButton
            variant="ghost"
            size="icon"
            aria-label={`${actions.remove}: ${name}`}
            onClick={() => updateCvDraft((cv) => removeEntry(cv, list, entry.id))}
          >
            <Trash2Icon aria-hidden="true" />
          </ActionButton>
        </div>
      </div>
      <div className="mt-4 border-t border-ink/10 pt-5">{children}</div>
    </li>
  );
};

type EntryListProps<K extends CvListKey> = {
  list: K;
  entries: CvEntry<K>[];
  /** The entry's name in its card header, e.g. the job title. Falls back to the list's "untitled". */
  title: (entry: CvEntry<K>) => string;
  renderFields: (entry: CvEntry<K>, set: (patch: EntryPatch<K>) => void) => ReactNode;
};

export const EntryList = <K extends CvListKey>({ list, entries, title, renderFields }: EntryListProps<K>): JSX.Element => {
  const words = useCvEditor().copy.editor.lists[list];
  const listRef = useRef<HTMLOListElement>(null);
  /** The entry just added, whose first field takes focus once it is on the page. */
  const focusId = useRef<string | null>(null);

  useEffect(() => {
    if (!focusId.current) return;
    const card = listRef.current?.querySelector(`[data-entry-id="${focusId.current}"]`);
    card?.querySelector<HTMLElement>("input, textarea")?.focus();
    focusId.current = null;
  }, [entries.length]);

  const add = (): void =>
    updateCvDraft((cv) => {
      const result = addEntry(cv, list);
      focusId.current = result.id;
      return result.cv;
    });

  return (
    <div>
      <h3 className={subheadingClass}>{words.title}</h3>
      {entries.length === 0 ? (
        <p className={cn("mt-2", mutedTextClass)}>{words.empty}</p>
      ) : (
        <ol ref={listRef} className="mt-4 flex flex-col gap-4">
          {entries.map((entry, index) => {
            const set = (patch: EntryPatch<K>): void => updateCvDraft((cv) => updateEntry(cv, list, entry.id, patch));
            return (
              <EntryCard
                key={entry.id}
                list={list}
                entry={entry}
                name={title(entry).trim() || words.untitled}
                first={index === 0}
                last={index === entries.length - 1}
              >
                {renderFields(entry, set)}
              </EntryCard>
            );
          })}
        </ol>
      )}
      {entries.length < CV_LIMITS.entries && (
        <ActionButton variant="outline" className="mt-4" onClick={add}>
          <PlusIcon aria-hidden="true" />
          {words.add}
        </ActionButton>
      )}
    </div>
  );
};
