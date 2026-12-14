"use client";

import { useActionState } from "react";
import Link from "next/link";
import { initialActionState, type ActionState } from "@/lib/admin/action-state";
import { FormMessage, TextField } from "./fields";
import { useActionErrorToast } from "./useActionErrorToast";
import { SubmitButton } from "./buttons";
import { fieldsetClass, secondaryLinkClass } from "./styles";
import PositionsField from "./PositionsField";

export type PersonFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedin: string | null;
  hasCv: boolean;
  positionIds: string[];
};

/** Edits a talent pool person's details. The CV is replaced only when a new file is chosen. */
export default function PersonForm({
  action,
  person,
  positionOptions,
  cancelHref,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  person: PersonFormValues;
  positionOptions: readonly { value: string; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  useActionErrorToast(state);
  // After a failed submit, show what was typed instead of the saved values.
  const v = state.values;
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-6">
      <FormMessage message={state.message} />

      <div className={fieldsetClass}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <TextField name="firstName" label="First name" required defaultValue={v?.firstName ?? person.firstName} error={errors.firstName} />
          <TextField name="lastName" label="Last name" required defaultValue={v?.lastName ?? person.lastName} error={errors.lastName} />
          <TextField name="email" type="email" label="Email" required defaultValue={v?.email ?? person.email} error={errors.email} />
          <TextField
            name="phone"
            type="tel"
            label="Phone"
            required
            placeholder="+357 99 123456"
            defaultValue={v?.phone ?? person.phone}
            error={errors.phone}
          />
        </div>
        <TextField
          name="linkedin"
          type="url"
          label="LinkedIn"
          placeholder="https://linkedin.com/in/…"
          defaultValue={v?.linkedin ?? person.linkedin}
          error={errors.linkedin}
        />
        <PositionsField options={positionOptions} defaultValue={person.positionIds} error={errors.positionId} />
      </div>

      <div className={fieldsetClass}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cv" className="text-sm font-semibold text-ink">
            {person.hasCv ? "Replace CV" : "CV"}
          </label>
          <input
            id="cv"
            name="cv"
            type="file"
            accept=".pdf,.doc,.docx"
            aria-invalid={errors.cv?.length ? true : undefined}
            aria-describedby={errors.cv?.length ? "cv-error" : undefined}
            className="w-full cursor-pointer rounded-xl bg-gray-3 p-2 text-sm text-ink file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white aria-invalid:border aria-invalid:border-red-500"
          />
          {errors.cv?.length ? (
            <p id="cv-error" role="alert" className="text-xs text-red-600">
              {errors.cv[0]}
            </p>
          ) : (
            <p className="text-xs text-gray-2">
              {person.hasCv ? "Leave empty to keep the current CV. " : ""}PDF, DOC or DOCX, up to 10 MB.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <SubmitButton>Save changes</SubmitButton>
        <Link href={cancelHref} className={secondaryLinkClass}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
