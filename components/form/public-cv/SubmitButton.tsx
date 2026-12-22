import type { LucideIcon } from "lucide-react";
import { Loader2 } from "lucide-react";

interface SubmitButtonProps {
  label: string;
  submittingLabel: string;
  isSubmitting: boolean;
  disabled: boolean;
  /** Shown before the label when not submitting. */
  icon?: LucideIcon;
}

/** Full-width dark submit button with a spinner while the form is sending. */
export default function SubmitButton({ label, submittingLabel, isSubmitting, disabled, icon: Icon }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={disabled || isSubmitting}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink py-4 text-center text-sm font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
    >
      {isSubmitting ? (
        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
      ) : (
        Icon && <Icon className="size-5" aria-hidden="true" />
      )}
      <span>{isSubmitting ? submittingLabel : label}</span>
    </button>
  );
}
