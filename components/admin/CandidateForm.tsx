"use client";

import { useActionState } from "react";
import Link from "next/link";
import { initialActionState, type ActionState } from "@/lib/admin/action-state";
import { MANUAL_APPLICATION_STATUSES } from "@/schemas/AdminSchemas";
import { APPLICATION_STATUS_BADGE } from "./status-labels";
import { FormMessage, SelectField, TextAreaField, TextField } from "./fields";
import { useActionErrorToast } from "./useActionErrorToast";
import { SubmitButton } from "./buttons";
import { fieldsetClass, secondaryLinkClass } from "./styles";
import PositionsField from "./PositionsField";

// Hiring is a separate, explicit step on the candidate's profile.
const STATUS_OPTIONS = MANUAL_APPLICATION_STATUSES.filter((s) => s !== "rejected").map((s) => ({
  value: s,
  label: APPLICATION_STATUS_BADGE[s].label,
}));

type CandidateFormProps = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
} & (
  // A candidate for a job: job, pre-screening notes and status.
  | { mode: "candidate"; jobs: readonly { value: string; label: string }[] }
  // A talent pool person: no job, so none of the application fields.
  | { mode: "talent"; positions: readonly { value: string; label: string }[] }
);

export default function CandidateForm(props: CandidateFormProps) {
  const { action, submitLabel } = props;
  const isCandidate = props.mode === "candidate";
  const [state, formAction] = useActionState(action, initialActionState);
  useActionErrorToast(state);
  // After a failed submit, show what was typed. File inputs can't be refilled.
  const v = state.values;
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-6">
      <FormMessage message={state.message} />

      <div className={fieldsetClass}>
        {props.mode === "candidate" && (
          <SelectField
            name="jobId"
            label="Job"
            options={[{ value: "", label: "No job: add to the talent pool" }, ...props.jobs]}
            defaultValue={v?.jobId ?? ""}
            hint="Leave as no job to keep them in the talent pool as an open candidate. Assign them to a job later from their profile."
            error={errors.jobId}
          />
        )}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <TextField name="firstName" label="First name" required defaultValue={v?.firstName} error={errors.firstName} />
          <TextField name="lastName" label="Last name" required defaultValue={v?.lastName} error={errors.lastName} />
          <TextField name="email" type="email" label="Email" required defaultValue={v?.email} error={errors.email} />
          <TextField name="phone" type="tel" label="Phone" required placeholder="+357 99 123456" defaultValue={v?.phone} error={errors.phone} />
        </div>
        <TextField
          name="linkedin"
          type="url"
          label="LinkedIn"
          placeholder="https://linkedin.com/in/…"
          defaultValue={v?.linkedin}
          error={errors.linkedin}
        />
        {props.mode === "talent" && <PositionsField options={props.positions} error={errors.positionId} />}
      </div>

      <div className={fieldsetClass}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cv" className="text-sm font-semibold text-ink">
            CV <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="cv"
            name="cv"
            type="file"
            required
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
            <p className="text-xs text-gray-2">PDF, DOC or DOCX, up to 10 MB.</p>
          )}
        </div>
        <TextAreaField
          name="coverLetter"
          label="Cover letter"
          rows={6}
          defaultValue={v?.coverLetter}
          error={errors.coverLetter}
        />
        {isCandidate && (
          <>
            <TextAreaField
              name="screeningNotes"
              label="Pre-screening interview notes"
              rows={6}
              defaultValue={v?.screeningNotes}
              error={errors.screeningNotes}
              hint="These notes are attached to the client profile email when this candidate is submitted."
            />
            <SelectField
              name="status"
              label="Status"
              options={STATUS_OPTIONS}
              defaultValue={v?.status ?? "pending"}
              error={errors.status}
            />
          </>
        )}
      </div>

      <div className="flex items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        <Link href={isCandidate ? "/admin/candidates" : "/admin/people"} className={secondaryLinkClass}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
