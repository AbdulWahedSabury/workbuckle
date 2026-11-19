// Small status pieces shared by the CV Builder: a spinner, a status line with an icon, and a
// notice with an action (e.g. "Add your name first" + "Go to Contact").
import type { JSX, ReactNode } from "react";
import { CircleAlertIcon, CircleCheckIcon, LoaderCircleIcon } from "lucide-react";
import { ActionButton } from "@/components/ui/ActionButton";
import { cn } from "@/lib/utils";

export const Spinner = (): JSX.Element => <LoaderCircleIcon aria-hidden="true" className="animate-spin" />;

/** A line with a tick (success) or an alert icon (problem). Put it inside a role="status" region. */
export const StatusLine = ({ tone, children }: { tone: "success" | "error"; children: ReactNode }): JSX.Element => {
  const Icon = tone === "success" ? CircleCheckIcon : CircleAlertIcon;
  return (
    <p className={cn("mt-4 flex items-start gap-2 font-body text-base text-ink", tone === "error" && "font-medium")}>
      <Icon aria-hidden="true" className={cn("mt-1 size-4 shrink-0", tone === "error" && "text-red-700")} />
      {children}
    </p>
  );
};

/** What is missing, and a button that goes to where it can be fixed. */
export const ActionNotice = ({
  message,
  action,
  onAction,
}: {
  message: string;
  action: string;
  onAction: () => void;
}): JSX.Element => (
  <div className="flex flex-col items-start gap-3 rounded-2xl border border-ink/10 p-4 md:flex-row md:items-center md:justify-between">
    <p className="flex items-start gap-2 font-body text-base text-ink">
      <CircleAlertIcon aria-hidden="true" className="mt-1 size-4 shrink-0" />
      {message}
    </p>
    <ActionButton variant="outline" onClick={onAction}>
      {action}
    </ActionButton>
  </div>
);
