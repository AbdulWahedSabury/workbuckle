import type { ComponentProps, JSX, ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getPageItems } from "@/lib/jobs/pagination";
import { cn } from "@/lib/utils";

type Href = ComponentProps<typeof Link>["href"];

export interface PaginationLabels {
  /** aria-label of the nav. */
  label: string;
  previous: string;
  next: string;
  /** Accessible name of one page link, e.g. "Page 3". */
  page: (page: number) => string;
  /** Shown on small screens instead of the page numbers, e.g. "Page 3 of 9". */
  pageOf: (page: number, count: number) => string;
}

interface PaginationProps {
  page: number;
  pageCount: number;
  hrefForPage: (page: number) => Href;
  labels: PaginationLabels;
}

const navClass =
  "inline-flex size-9 items-center justify-center rounded-lg border border-line bg-white text-ink transition-colors hover:bg-gray-3 sm:size-10";
const numberClass = "inline-flex size-10 items-center justify-center rounded-lg text-sm font-semibold transition-colors";

interface PageLinkProps {
  href: Href;
  label: string;
  className: string;
  current?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

function PageLink({ href, label, className, current = false, disabled = false, children }: PageLinkProps): JSX.Element {
  if (disabled) {
    return (
      <span aria-disabled="true" aria-label={label} className={cn(className, "cursor-not-allowed opacity-40")}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} aria-label={label} aria-current={current ? "page" : undefined} className={className}>
      {children}
    </Link>
  );
}

/** Page-number links for any `?page=` list. Plain links, so it works from Server Components. Renders nothing for one page. */
export default function Pagination({ page, pageCount, hrefForPage, labels }: PaginationProps): JSX.Element | null {
  if (pageCount <= 1) return null;

  return (
    <nav aria-label={labels.label} className="mt-10 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
      <PageLink href={hrefForPage(page - 1)} label={labels.previous} disabled={page <= 1} className={navClass}>
        <ChevronLeft className="size-4 sm:size-5" aria-hidden="true" />
      </PageLink>

      <div className="hidden items-center gap-1.5 sm:flex">
        {getPageItems(page, pageCount).map((item, i) =>
          item === "gap" ? (
            <span key={`gap-${i}`} className="px-1 text-sm text-gray-2" aria-hidden="true">
              …
            </span>
          ) : (
            <PageLink
              key={item}
              href={hrefForPage(item)}
              label={labels.page(item)}
              current={item === page}
              className={cn(
                numberClass,
                item === page ? "bg-ink text-white" : "border border-line bg-white text-ink hover:bg-gray-3"
              )}
            >
              {item}
            </PageLink>
          )
        )}
      </div>

      <span className="px-2 text-xs font-semibold text-ink sm:hidden">{labels.pageOf(page, pageCount)}</span>

      <PageLink href={hrefForPage(page + 1)} label={labels.next} disabled={page >= pageCount} className={navClass}>
        <ChevronRight className="size-4 sm:size-5" aria-hidden="true" />
      </PageLink>
    </nav>
  );
}
