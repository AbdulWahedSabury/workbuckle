"use client";

// A list of bullet points the visitor writes one by one: a job's duties, or what a course
// covered. The value is plain text with one line per bullet, as the CV stores it.
// Usage:
//   <BulletEditor id="cv-job-1-description" label="Duties and results" value={job.description}
//     max={CV_LIMITS.description} placeholder="Type a duty, then press Enter"
//     lineWord="line" removeLabel="Remove" onChange={(description) => set({ description })} />
//
// - Every line has its own bullet and box, which grows with its text. The last, empty line is
//   where a new bullet starts. Keyboard behaviour: use-bullet-lines.ts.
// - Each line has a 44px remove button named for screen readers ("Remove: Checked in guests").
//   On wide screens it shows on hover and focus.
// - The editor's label names the empty line, so a screen reader announces where to type; filled
//   lines are announced as "Duties and results, line 2".
import { useLayoutEffect, useRef, type ComponentProps, type JSX } from "react";
import { XIcon } from "lucide-react";
import { useBulletLines } from "@/components/cv-builder/editor/fields/use-bullet-lines";
import { focusRing } from "@/components/cv-builder/ui/styles";
import { cn } from "@/lib/utils";

/** A textarea that grows to fit its text, so a long bullet wraps instead of scrolling. */
const GrowingTextarea = ({
  value,
  inputRef,
  ...props
}: Omit<ComponentProps<"textarea">, "ref" | "value"> & {
  value: string;
  inputRef: (element: HTMLTextAreaElement | null) => void;
}): JSX.Element => {
  const own = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const element = own.current;
    if (!element) return;
    element.style.height = "auto";
    if (element.scrollHeight > 0) element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={(element) => {
        own.current = element;
        inputRef(element);
      }}
      rows={1}
      value={value}
      {...props}
    />
  );
};

type BulletEditorProps = {
  id: string;
  label: string;
  value: string;
  max: number;
  placeholder: string;
  /** "line", for screen reader names such as "Duties and results, line 2". */
  lineWord: string;
  removeLabel: string;
  onChange: (value: string) => void;
};

export const BulletEditor = ({ id, label, value, max, placeholder, lineWord, removeLabel, onChange }: BulletEditorProps): JSX.Element => {
  const { rows, newRow, inputs, change, keyDown, remove } = useBulletLines(value, max, onChange);

  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row, index) => {
        const isNew = index === newRow;
        return (
          <li
            // Rows are positions in the text, so the index is their identity: typing into the
            // empty row keeps focus in the same box as it becomes a bullet.
            key={index}
            className="group flex items-start gap-2 rounded-xl px-2 transition-colors focus-within:bg-primary/10 hover:bg-primary/5 sm:gap-3 sm:px-3"
          >
            <span aria-hidden="true" className={cn("mt-5 size-1.5 shrink-0 rounded-full", isNew ? "bg-ink/20" : "bg-ink")} />
            <GrowingTextarea
              id={isNew ? id : `${id}-${index}`}
              inputRef={(element) => {
                inputs.current[index] = element;
              }}
              value={row}
              aria-label={isNew ? label : `${label}, ${lineWord} ${index + 1}`}
              placeholder={isNew ? placeholder : undefined}
              className="min-h-11 flex-1 resize-none overflow-hidden bg-transparent py-2.5 font-body text-base leading-relaxed text-ink outline-none placeholder:text-gray-2/70"
              onChange={(event) => change(index, event.target.value)}
              onKeyDown={(event) => keyDown(index, event)}
            />
            {!isNew && (
              <button
                type="button"
                aria-label={`${removeLabel}: ${row.trim() || `${lineWord} ${index + 1}`}`}
                onClick={() => remove(index)}
                className={cn(
                  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-gray-2 transition-opacity hover:text-ink md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 md:focus-visible:opacity-100",
                  focusRing,
                )}
              >
                <XIcon aria-hidden="true" className="size-4" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};
