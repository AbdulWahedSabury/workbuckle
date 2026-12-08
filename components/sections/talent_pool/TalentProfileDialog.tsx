"use client";

import { useRef, type JSX, type MouseEvent, type ReactNode } from "react";
import { ArrowRight, X } from "lucide-react";

interface TalentProfileDialogProps {
  /** Compact card content shown in the grid; the whole card opens the dialog. */
  summary: ReactNode;
  /** Full profile shown inside the dialog. */
  children: ReactNode;
  /** Accessible name for the dialog, usually the profile headline. */
  title: string;
  labels: { open: string; close: string };
}

/** A clickable talent card that opens the full profile in a modal dialog. */
export default function TalentProfileDialog({ summary, children, title, labels }: TalentProfileDialogProps): JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const close = (): void => dialogRef.current?.close();
  // A click on the backdrop lands on the <dialog> element itself, not on its content.
  const closeOnBackdrop = (event: MouseEvent<HTMLDialogElement>): void => {
    if (event.target === event.currentTarget) close();
  };

  return (
    <>
      <article className="group relative flex h-full flex-col gap-4 rounded-card border border-ink/10 bg-white p-6 shadow-sm transition focus-within:ring-2 focus-within:ring-primary hover:border-primary/40 hover:shadow-md sm:p-8">
        {summary}
        {/* The ::after overlay stretches this button over the whole card, so any click opens the profile. */}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => dialogRef.current?.showModal()}
          className="mt-auto inline-flex items-center gap-1 self-start text-sm font-semibold text-primary-dark after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
        >
          {labels.open}
          <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </article>

      <dialog
        ref={dialogRef}
        aria-label={title}
        onClick={closeOnBackdrop}
        className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-card bg-white p-0 shadow-xl backdrop:bg-ink/60"
      >
        <div className="relative flex flex-col gap-4 p-6 sm:p-8">
          <button
            type="button"
            onClick={close}
            aria-label={labels.close}
            className="absolute top-4 right-4 rounded-full p-2 text-ink/60 transition hover:bg-ink/5 hover:text-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}
