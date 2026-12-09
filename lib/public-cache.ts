import 'server-only';
import { revalidatePath } from 'next/cache';

/**
 * Cross-request cache for the public site's read-mostly lookups (settings,
 * category and job type filters, FAQs). Pages that render per request (home,
 * /jobs) would otherwise run these queries against the database on every visit.
 *
 * Admin Server Actions call updateTag with these tags after a change, so the
 * next visit reads fresh rows. PUBLIC_CACHE_SECONDS is a safety net for writes
 * that happen elsewhere (scripts, Prisma Studio): those show within 5 minutes.
 */
export const PUBLIC_CACHE_SECONDS = 300;

export const CACHE_TAGS = {
  /** The SiteSetting row: name, SEO, logo, maintenance mode. */
  siteSettings: 'site-settings',
  /** Category and job type filters and their published-job counts. */
  jobCatalog: 'public-job-catalog',
  /** Visible FAQs. */
  faqs: 'public-faqs',
} as const;

/**
 * Job detail and apply pages (/jobs/<id>, /jobs/<id>/apply, every language) are
 * cached once visited. Call this after any change to what they show: the
 * job itself, its client, category or job type.
 */
export function revalidatePublicJobPages(): void {
  revalidatePath('/[locale]/jobs/[id]', 'layout');
}
