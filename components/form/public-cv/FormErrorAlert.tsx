import { AlertCircle } from "lucide-react";

/** The red error box above a public form. Renders nothing without a message. */
export default function FormErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-6 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
      <AlertCircle className="size-5 flex-none text-rose-600" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
