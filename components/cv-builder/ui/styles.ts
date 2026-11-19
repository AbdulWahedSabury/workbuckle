// Class names shared by the CV Builder's hand-built controls, so every one looks the same.
import { focusRing } from "@/components/ui/ActionButton";
import { cn } from "@/lib/utils";

export { focusRing };

/** A control's box: 48px tall, rounded, a quiet border that darkens on hover and focus. */
export const inputClass = cn(
  "block h-12 w-full rounded-xl border border-ink/15 bg-white px-4 font-body text-base text-ink transition-colors",
  "placeholder:text-gray-2/70 hover:border-ink/40 focus-visible:border-primary-dark",
  focusRing,
);

export const labelClass = "font-body text-base font-medium text-ink";

/** Secondary text: hints, empty states, intros. */
export const mutedTextClass = "font-body text-base text-gray-2";

/** A card on the page: white, a thin border, rounded. */
export const cardClass = "rounded-sm-card border border-ink/10 bg-white";

/** A heading inside a step (Jobs, Skills, ...). */
export const subheadingClass = "font-heading text-xl font-semibold text-ink";

/** The fields of one entry: two columns from 640px, with room between rows. */
export const fieldGridClass = "grid gap-x-4 gap-y-5 sm:grid-cols-2";
