"use client";

// Inputs for the CV editor: a label above a rounded control, with an optional hint under it.
// Usage:
//   <TextField id="cv-email" label={…} value={…} onChange={(value) => …} maxLength={…} type="email" />
//   <SelectField id="cv-level" label={…} value={…} options={…} onChange={…} />
//   <Checkbox id="cv-current" label={…} checked={…} onChange={…} />
//
// - Controlled: every keystroke goes straight to the draft, which saves itself.
// - maxLength comes from CV_LIMITS (lib/cv-builder/model.ts), the limits the draft is checked against.
// - A hint sits under the control and is linked to it (aria-describedby).
import type { JSX, ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { focusRing, inputClass, labelClass, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { cn } from "@/lib/utils";

type ShellProps = { id: string; label: string; hint?: string; className?: string; children: ReactNode };

/** Label above, control, hint below. */
export const FieldShell = ({ id, label, hint, className, children }: ShellProps): JSX.Element => (
  <div className={cn("flex min-w-0 flex-col gap-2", className)}>
    <label htmlFor={id} className={labelClass}>
      {label}
    </label>
    {children}
    {hint && (
      <p id={`${id}-hint`} className={mutedTextClass}>
        {hint}
      </p>
    )}
  </div>
);

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  type?: "text" | "email" | "tel" | "url";
  autoComplete?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  className?: string;
};

export const TextField = ({ id, label, hint, className, onChange, ...input }: TextFieldProps): JSX.Element => (
  <FieldShell id={id} label={label} hint={hint} className={className}>
    <input
      id={id}
      {...input}
      autoComplete={input.autoComplete ?? "off"}
      aria-describedby={hint ? `${id}-hint` : undefined}
      className={inputClass}
      onChange={(event) => onChange(event.target.value)}
    />
  </FieldShell>
);

type SelectFieldProps<V extends string> = {
  id: string;
  label: string;
  value: V;
  options: { value: V; label: string }[];
  onChange: (value: V) => void;
  className?: string;
};

/** A native dropdown with the same box as the text inputs. */
export const SelectField = <V extends string>({
  id,
  label,
  value,
  options,
  onChange,
  className,
}: SelectFieldProps<V>): JSX.Element => (
  <FieldShell id={id} label={label} className={className}>
    <div className="relative">
      <select
        id={id}
        value={value}
        className={cn(inputClass, "cursor-pointer appearance-none pr-11")}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value);
          if (next) onChange(next.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-gray-2"
      />
    </div>
  </FieldShell>
);

type CheckboxProps = {
  id: string;
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
};

/** A checkbox with its label, at least 44px tall. */
export const Checkbox = ({ id, label, checked, onChange, invalid, describedBy, className }: CheckboxProps): JSX.Element => (
  <label
    htmlFor={id}
    className={cn("relative flex min-h-11 cursor-pointer items-start gap-3 py-2.5 font-body text-base text-ink", className)}
  >
    <input
      id={id}
      type="checkbox"
      checked={checked}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={cn(
        "peer mt-0.5 size-5 shrink-0 cursor-pointer appearance-none rounded-md border border-gray-2 transition-colors checked:border-ink checked:bg-ink",
        focusRing,
      )}
      onChange={(event) => onChange(event.target.checked)}
    />
    <CheckIcon
      aria-hidden="true"
      className="pointer-events-none absolute top-[0.875rem] left-0.5 hidden size-4 text-white peer-checked:block"
    />
    <span>{label}</span>
  </label>
);
