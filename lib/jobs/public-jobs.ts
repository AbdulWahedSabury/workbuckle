import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import type { Prisma } from '@/lib/generated/prisma/client';
import { fetchPage, type Paginated } from '@/lib/admin/list-params';
import { JOBS_PAGE_SIZE, payCurrency, type JobsListParams } from '@/lib/jobs/jobs-params';
import { salaryDisplay, toPublicSalary } from '@/lib/jobs/salary';
import { salaryLabels } from '@/lib/jobs/salary-labels';
import { prisma } from '@/lib/prisma';
import { CACHE_TAGS, PUBLIC_CACHE_SECONDS } from '@/lib/public-cache';
import { sanitizeRichText } from '@/lib/rich-text';
import { isUuid } from '@/lib/utils';
import type { JobStatus } from '@/schemas/AdminSchemas';
import { defaultLocale } from '@/types/locale';
import type {
  CategoryOption,
  CityOption,
  JobTypeOption,
  PublicJob,
  PublicJobSummary,
} from '@/types/job';

/** Only published jobs are visible on the site; drafts and closed jobs stay in the panel. */
const PUBLIC_STATUS: JobStatus = 'published';

/** Fields of a list row; `translations` is the job's row for `locale`, if the admin wrote one. */
function summarySelect(locale: string) {
  return {
    id: true,
    title: true,
    salary: true,
    salaryMin: true,
    salaryMax: true,
    salaryCurrency: true,
    salaryPeriod: true,
    experience: true,
    client: { select: { name: true } },
    city: { select: { name: true, state: true } },
    jobType: {
      select: {
        name: true,
        slug: true,
        translations: { where: { locale }, select: { name: true } },
      },
    },
    jobCategory: {
      select: {
        imageUrl: true,
        translations: { select: { locale: true, name: true } },
      },
    },
    translations: {
      where: { locale },
      select: { title: true, salary: true, experience: true },
    },
  } satisfies Prisma.JobSelect;
}

type SummaryRow = Prisma.JobGetPayload<{ select: ReturnType<typeof summarySelect> }>;

/** The translated text when the admin filled it in, else the English column. */
function translated(text: string | undefined, english: string): string {
  return text?.trim() ? text : english;
}

/** Category name in `locale`, else the default locale, else any translation. */
function categoryName(translations: { locale: string; name: string }[], locale: string): string {
  return (
    translations.find((t) => t.locale === locale)?.name ??
    translations.find((t) => t.locale === defaultLocale)?.name ??
    translations[0]?.name ??
    ''
  );
}

function toSummary(row: SummaryRow, locale: string): PublicJobSummary {
  const text = row.translations[0];
  const salaryRange = toPublicSalary(row);
  return {
    id: row.id,
    title: translated(text?.title, row.title),
    // Translated text, else the English text, else the structured salary in this locale.
    salary: salaryDisplay(translated(text?.salary, row.salary), salaryRange, locale, salaryLabels(locale)),
    salaryRange,
    experience: translated(text?.experience, row.experience),
    client: row.client.name,
    city: row.city.name,
    jobType: translated(row.jobType.translations[0]?.name, row.jobType.name),
    jobTypeSlug: row.jobType.slug,
    category: categoryName(row.jobCategory.translations, locale),
  };
}

// Served by the (status, createdAt) index in schema.prisma; id breaks ties so
// rows never shift between pages.
const publicOrderBy = [
  { createdAt: 'desc' },
  { id: 'asc' },
] satisfies Prisma.JobOrderByWithRelationInput[];

type PayFilter = Pick<JobsListParams, 'period' | 'minPay' | 'currency'>;

/**
 * Structured-salary filters. Jobs still relying on their salary text don't match
 * while one is set. "Pays at least X" compares the job's maximum, or its minimum
 * when it has no maximum: since min <= max (jobs_salary_range_check), that is
 * exactly salary_max >= X OR salary_min >= X.
 */
function payWhere({ period, minPay, currency }: PayFilter): Prisma.JobWhereInput {
  return {
    ...(period && { salaryPeriod: period }),
    ...((currency || minPay > 0) && { salaryCurrency: payCurrency({ currency }) }),
    ...(minPay > 0 && { OR: [{ salaryMax: { gte: minPay } }, { salaryMin: { gte: minPay } }] }),
  };
}

type PublicFilters = Pick<JobsListParams, 'search' | 'location' | 'type' | 'category' | 'campaign'> & PayFilter;

/**
 * Published jobs narrowed by the list filters. Text matching is
 * case-insensitive (ILIKE); the search looks at title (in any language), city, type and category.
 */
function publicJobsWhere({ search, location, type, category, campaign, ...pay }: PublicFilters): Prisma.JobWhereInput {
  const contains = { contains: search, mode: 'insensitive' } as const;
  const payFilter = payWhere(pay);
  return {
    status: PUBLIC_STATUS,
    ...(location && { city: { slug: location } }),
    ...(type && { jobType: { slug: type } }),
    ...(category && { jobCategory: { slug: category } }),
    ...(campaign && { campaignId: campaign }),
    // AND keeps the pay OR apart from the search OR below.
    ...(Object.keys(payFilter).length > 0 && { AND: [payFilter] }),
    ...(search && {
      OR: [
        { title: contains },
        { translations: { some: { title: contains } } },
        { city: { name: contains } },
        { jobType: { name: contains } },
        { jobType: { translations: { some: { name: contains } } } },
        { jobCategory: { translations: { some: { name: contains } } } },
      ],
    }),
  };
}

/** Every published job's id and last change, for sitemap.xml. */
export async function listPublishedJobsForSitemap(): Promise<{ id: string; updatedAt: Date }[]> {
  return prisma.job.findMany({
    where: { status: PUBLIC_STATUS },
    select: { id: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
  });
}

/** Published jobs by id, in the order of `ids` (e.g. best match first). Unknown or unpublished ids are left out. */
export async function getPublishedJobSummaries(ids: string[], locale: string): Promise<PublicJobSummary[]> {
  if (ids.length === 0) return [];
  const rows = await prisma.job.findMany({
    where: { id: { in: ids }, status: PUBLIC_STATUS },
    select: summarySelect(locale),
  });
  const byId = new Map(rows.map((row) => [row.id, toSummary(row, locale)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** One page of published jobs, newest first; the page's rows and its total are fetched concurrently. */
export async function listPublishedJobsPage(
  params: JobsListParams,
  locale: string,
  pageSize: number = JOBS_PAGE_SIZE
): Promise<Paginated<PublicJobSummary>> {
  const where = publicJobsWhere(params);
  const { rows, ...info } = await fetchPage(
    { page: params.page, pageSize },
    () => prisma.job.count({ where }),
    ({ skip, take }) =>
      prisma.job.findMany({ where, orderBy: publicOrderBy, select: summarySelect(locale), skip, take })
  );
  return { ...info, rows: rows.map((row) => toSummary(row, locale)) };
}

/**
 * Cities with at least one published job, A–Z, for the location filter. Each
 * count applies the other active filters (search, type, category, campaign, pay) but not the
 * location itself, so a chip says how many roles picking it would show.
 */
export async function listPublicCities(params: Omit<PublicFilters, 'location'>): Promise<CityOption[]> {
  const cities = await prisma.city.findMany({
    where: { jobs: { some: { status: PUBLIC_STATUS } } },
    select: {
      name: true,
      slug: true,
      _count: { select: { jobs: { where: publicJobsWhere({ ...params, location: '' }) } } },
    },
    orderBy: { name: 'asc' },
  });
  return cities.map(({ name, slug, _count }) => ({ name, slug, count: _count.jobs }));
}

/** Job types with at least one published job, named in `locale` and sorted A–Z, for the type filter. */
async function queryPublicJobTypes(locale: string): Promise<JobTypeOption[]> {
  const jobTypes = await prisma.jobType.findMany({
    where: { jobs: { some: { status: PUBLIC_STATUS } } },
    select: {
      name: true,
      slug: true,
      translations: { where: { locale }, select: { name: true } },
    },
  });
  return jobTypes
    .map(({ name, slug, translations }) => ({ name: translated(translations[0]?.name, name), slug }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/**
 * Active categories with at least one published job, in the admin's order,
 * for the home page's category grid and the /jobs category filter. Names are
 * in `locale`; counts are all published jobs in the category.
 */
async function queryPublicCategories(locale: string): Promise<CategoryOption[]> {
  const published = { status: PUBLIC_STATUS } satisfies Prisma.JobWhereInput;
  const categories = await prisma.jobCategory.findMany({
    where: { isActive: true, jobs: { some: published } },
    select: {
      slug: true,
      imageUrl: true,
      icon: true,
      translations: { select: { locale: true, name: true } },
      _count: { select: { jobs: { where: published } } },
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  return categories.map(({ slug, imageUrl, icon, translations, _count }) => ({
    name: categoryName(translations, locale),
    slug,
    imageUrl,
    icon,
    count: _count.jobs,
  }));
}

/**
 * One published job in `locale` (each field falls back to English when not
 * translated), or null if the id is malformed, unknown or not published.
 * Cached per request, so a page and its generateMetadata share one query.
 * Stored HTML is sanitized again here, whatever wrote it.
 */
export const getPublishedJob = cache(async (id: string, locale: string): Promise<PublicJob | null> => {
  if (!isUuid(id)) return null;
  const row = await prisma.job.findFirst({
    where: { id, status: PUBLIC_STATUS },
    select: {
      ...summarySelect(locale),
      description: true,
      responsibilities: true,
      requirements: true,
      benefits: true,
      translations: {
        where: { locale },
        select: {
          title: true,
          salary: true,
          experience: true,
          description: true,
          responsibilities: true,
          requirements: true,
          benefits: true,
        },
      },
    },
  });
  if (!row) return null;
  const text = row.translations[0];

  return {
    ...toSummary(row, locale),
    location: row.city.state ? `${row.city.name}, ${row.city.state}` : row.city.name,
    description: sanitizeRichText(translated(text?.description, row.description)),
    responsibilities: sanitizeRichText(translated(text?.responsibilities, row.responsibilities)),
    requirements: sanitizeRichText(translated(text?.requirements, row.requirements)),
    benefits: sanitizeRichText(translated(text?.benefits, row.benefits)),
    categoryImage: row.jobCategory.imageUrl,
  };
});

const catalogCache = { tags: [CACHE_TAGS.jobCatalog], revalidate: PUBLIC_CACHE_SECONDS };

/** Job types for the filter, cached across requests per locale (see lib/public-cache.ts). */
export const listPublicJobTypes: (locale: string) => Promise<JobTypeOption[]> = unstable_cache(
  queryPublicJobTypes,
  ['public-job-types'],
  catalogCache
);

/** Categories for the home grid and the filter, cached across requests per locale (see lib/public-cache.ts). */
export const listPublicCategories: (locale: string) => Promise<CategoryOption[]> = unstable_cache(
  queryPublicCategories,
  ['public-categories'],
  catalogCache
);
