import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "neutral" | "brand" | "danger" | "warning";

// Soft tinted pills, so no status shouts louder than another. Built from the
// theme tokens (globals.css), so they read the same in the admin dark theme.
export const STATUS_TONES: Record<StatusTone, { badge: string; dot: string }> = {
  success: { badge: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  neutral: { badge: "bg-gray-3 text-gray-1 ring-1 ring-line ring-inset", dot: "bg-gray-2" },
  brand: { badge: "bg-primary/10 text-ink", dot: "bg-primary" },
  danger: { badge: "bg-red-50 text-red-700", dot: "bg-red-500" },
  warning: { badge: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
};

/** Pill label with a status dot, matching the site's tag pills. */
export default function StatusBadge({
  tone = "neutral",
  dot = true,
  children,
  className,
}: {
  tone?: StatusTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const t = STATUS_TONES[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
        t.badge,
        className
      )}
    >
      {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full", t.dot)} />}
      {children}
    </span>
  );
}
