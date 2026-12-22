import type { MetadataRoute } from 'next';
import { listPublishedJobsForSitemap } from '@/lib/jobs/public-jobs';
import { defaultLocale, locales, type Locale } from '@/types/locale';
import { SITE_URL } from '@/constants/site';

// Rebuilt at most hourly, so newly published jobs reach search engines without a deploy.
export const revalidate = 3600;

const STATIC_PATHS = ['', '/about', '/jobs', '/talent-pool', '/tools', '/tools/cv-builder', '/tools/job-matching', '/tools/join-talent-pool', '/contact', '/privacy', '/terms'];

/** English keeps unprefixed URLs (/about); Greek lives under /el (/el/about). */
function localizedUrl(locale: Locale, path: string): string {
  const prefix = locale === defaultLocale ? '' : `/${locale}`;
  return `${SITE_URL}${prefix}${path}`;
}

function entry(path: string, lastModified?: Date): MetadataRoute.Sitemap[number] {
  return {
    url: localizedUrl(defaultLocale, path),
    lastModified,
    alternates: {
      languages: Object.fromEntries(locales.map((locale) => [locale, localizedUrl(locale, path)])),
    },
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const jobs = await listPublishedJobsForSitemap();
  return [
    ...STATIC_PATHS.map((path) => entry(path)),
    ...jobs.map((job) => entry(`/jobs/${job.id}`, job.updatedAt)),
  ];
}
