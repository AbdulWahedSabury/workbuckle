// Client-safe: shared by the /jobs Server Component (to query) and the client
// filters (to write the URL), so both sides agree on one query-string format:
//   /jobs?search=<text>&location=<city-slug>&type=<job-type-slug>&category=<category-slug>&campaign=<id>
//        &period=<hour|day|week|month|year|negotiable>&min_pay=<amount>&currency=<EUR|GBP|...>&page=<n>
// The pay filters match only jobs with a structured salary (lib/jobs/salary.ts);
// jobs that still rely on their legacy salary text are left out while one is set.
// The home page's job board reads `location` from its own URL the same way,
// its category cards link here with `category` set and its campaign cards
// with `campaign` set.

import { isUuid } from "@/lib/utils";
import {
  isPaidSalaryPeriod,
  isSalaryCurrency,
  isSalaryPeriod,
  type SalaryCurrency,
  type SalaryPeriod,
} from "@/constants/salary";

export const JOBS_PAGE_SIZE = 10;
export const MAX_SEARCH_LENGTH = 100;
/** Compared with min_pay when the URL names no currency. */
export const DEFAULT_PAY_CURRENCY: SalaryCurrency = "EUR";
/** Matches NUMERIC(12,2): larger values can't be stored, so they can't match. */
export const MAX_MIN_PAY = 9_999_999_999;

export const JOBS_PARAM = {
  search: "search",
  location: "location",
  type: "type",
  category: "category",
  campaign: "campaign",
  period: "period",
  minPay: "min_pay",
  currency: "currency",
  page: "page",
} as const;

export type JobsListParams = {
  /** Trimmed search text; '' when absent. */
  search: string;
  /** City slug, e.g. "limassol"; '' for every city. */
  location: string;
  /** Job type slug, e.g. "full-time"; '' for every type. */
  type: string;
  /** Job category slug, e.g. "hospitality"; '' for every category. */
  category: string;
  /** Campaign id (uuid); '' for jobs in any campaign or none. */
  campaign: string;
  /** Salary period; '' for any pay, including jobs without a structured salary. */
  period: SalaryPeriod | "";
  /** Whole amount in `currency` that the job pays at least (its maximum, or its minimum when
   * no maximum is set); 0 for none. Only kept with a paid `period`: amounts per hour and per
   * month aren't comparable. */
  minPay: number;
  /** Currency of the pay filters; '' for any, or DEFAULT_PAY_CURRENCY when `minPay` is set. */
  currency: SalaryCurrency | "";
  /** 1-based. Not yet clamped to the page count; see `fetchPage`. */
  page: number;
};

/** No filters: every published job, first page. */
export const EMPTY_JOBS_PARAMS: JobsListParams = {
  search: "",
  location: "",
  type: "",
  category: "",
  campaign: "",
  period: "",
  minPay: 0,
  currency: "",
  page: 1,
};

/** True when anything narrows the result set (the page number doesn't). */
export function hasJobsFilters({
  search,
  location,
  type,
  category,
  campaign,
  period,
  minPay,
  currency,
}: JobsListParams): boolean {
  return Boolean(search || location || type || category || campaign || period || minPay || currency);
}

/** The currency `minPay` is compared in. */
export function payCurrency({ currency }: Pick<JobsListParams, "currency">): SalaryCurrency {
  return currency || DEFAULT_PAY_CURRENCY;
}

type RawParams = Record<string, string | string[] | undefined>;

const SLUG = /^[a-z0-9-]{1,140}$/;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Reads the list params from the page's `searchParams`. Everything here comes
 * straight from the URL, so values are trimmed, capped and checked against
 * the shape of a slug before they reach the database.
 */
export function parseJobsParams(raw: RawParams): JobsListParams {
  const search = (first(raw[JOBS_PARAM.search]) ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
  const location = first(raw[JOBS_PARAM.location])?.toLowerCase() ?? "";
  const type = first(raw[JOBS_PARAM.type])?.toLowerCase() ?? "";
  const category = first(raw[JOBS_PARAM.category])?.toLowerCase() ?? "";
  const campaign = first(raw[JOBS_PARAM.campaign]) ?? "";
  const period = first(raw[JOBS_PARAM.period])?.toLowerCase() ?? "";
  const currency = first(raw[JOBS_PARAM.currency])?.toUpperCase() ?? "";
  const minPay = Number(first(raw[JOBS_PARAM.minPay]));
  const page = Number(first(raw[JOBS_PARAM.page]));

  return {
    search,
    location: SLUG.test(location) ? location : "",
    type: SLUG.test(type) ? type : "",
    category: SLUG.test(category) ? category : "",
    campaign: isUuid(campaign) ? campaign.toLowerCase() : "",
    period: isSalaryPeriod(period) ? period : "",
    minPay:
      isPaidSalaryPeriod(period) && Number.isInteger(minPay) && minPay > 0
        ? Math.min(minPay, MAX_MIN_PAY)
        : 0,
    currency: isSalaryCurrency(currency) ? currency : "",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** The query string for `params`. Defaults are left out so URLs stay short. */
export function writeJobsParams({
  search,
  location,
  type,
  category,
  campaign,
  period,
  minPay,
  currency,
  page,
}: JobsListParams): URLSearchParams {
  const query = new URLSearchParams();
  if (search) query.set(JOBS_PARAM.search, search);
  if (location) query.set(JOBS_PARAM.location, location);
  if (type) query.set(JOBS_PARAM.type, type);
  if (category) query.set(JOBS_PARAM.category, category);
  if (campaign) query.set(JOBS_PARAM.campaign, campaign);
  if (period) query.set(JOBS_PARAM.period, period);
  if (minPay > 0) query.set(JOBS_PARAM.minPay, String(minPay));
  if (currency) query.set(JOBS_PARAM.currency, currency);
  if (page > 1) query.set(JOBS_PARAM.page, String(page));
  return query;
}
