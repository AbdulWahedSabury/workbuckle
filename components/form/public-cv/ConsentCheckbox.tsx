import type { ReactNode } from "react";

import { Link } from "@/i18n/navigation";

interface ConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The consent text, usually t.rich("consent", { privacy: privacyLink }). */
  children: ReactNode;
}

/** Link to the Privacy Policy, for the <privacy> tag in consent messages. */
export const privacyLink = (chunks: ReactNode) => (
  <Link href="/privacy" className="font-semibold text-ink underline underline-offset-2 hover:text-primary-dark">
    {chunks}
  </Link>
);

/** Required consent checkbox with its text, as a bordered row. */
export default function ConsentCheckbox({ checked, onChange, children }: ConsentCheckboxProps) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4 text-sm leading-relaxed text-gray-2">
      <input
        type="checkbox"
        name="consent"
        required
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-5 flex-none cursor-pointer accent-primary"
      />
      <span>{children}</span>
    </label>
  );
}
