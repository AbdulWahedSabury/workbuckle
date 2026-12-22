import Link from "next/link";
import { LIST_PARAM, parseListParams } from "@/lib/admin/list-params";
import { CANDIDATE_SORT_KEYS, getApplicationStatusCounts } from "@/lib/admin/queries";
import { cn } from "@/lib/utils";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/schemas/AdminSchemas";
import { STATUS_TONES } from "./StatusBadge";
import { APPLICATION_STATUS_BADGE } from "./status-labels";

type RawParams = Record<string, string | string[] | undefined>;

/** The current URL with another status: keeps search, sort and job, back to page 1. */
function tabHref(raw: RawParams, status?: ApplicationStatus): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    const single = Array.isArray(value) ? value[0] : value;
    if (single && key !== "status" && key !== LIST_PARAM.page) params.set(key, single);
  }
  if (status) params.set("status", status);
  const query = params.toString();
  return query ? `/admin/candidates?${query}` : "/admin/candidates";
}

/** One tab per recruiting stage, with how many candidates match the current search in each. */
export default async function CandidateStatusTabs({
  searchParams,
  jobId,
  status,
}: {
  searchParams: Promise<RawParams>;
  jobId?: string;
  /** The active stage; undefined = all. */
  status?: ApplicationStatus;
}) {
  const raw = await searchParams;
  const { q } = parseListParams(raw, CANDIDATE_SORT_KEYS);
  const counts = await getApplicationStatusCounts(q, jobId);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const tabs = [
    { label: "All", count: total, value: undefined, dot: undefined },
    ...APPLICATION_STATUSES.map((value) => {
      const { label, tone } = APPLICATION_STATUS_BADGE[value];
      return { label, count: counts[value], value, dot: STATUS_TONES[tone].dot };
    }),
  ];

  return (
    <nav aria-label="Filter candidates by status" className="mb-4 flex flex-wrap gap-2">
      {tabs.map((tab) => {
        const active = tab.value === status;
        return (
          <Link
            key={tab.label}
            href={tabHref(raw, tab.value)}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-full border pr-1.5 pl-3.5 text-sm font-semibold whitespace-nowrap transition-colors",
              active ? "border-ink bg-ink text-gray-3" : "border-line bg-white text-ink hover:bg-gray-3",
              !active && tab.count === 0 && "text-gray-2"
            )}
          >
            {tab.dot && <span aria-hidden="true" className={cn("size-2 rounded-full", tab.dot)} />}
            {tab.label}
            <span
              className={cn(
                "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums",
                active ? "bg-white/20" : "bg-gray-3"
              )}
            >
              {tab.count}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Placeholder while the counts load. */
export function CandidateStatusTabsSkeleton() {
  return (
    <div aria-hidden="true" className="mb-4 flex flex-wrap gap-2">
      {["All", ...APPLICATION_STATUSES].map((key) => (
        <span key={key} className="h-9 w-28 rounded-full border border-line bg-white" />
      ))}
    </div>
  );
}
