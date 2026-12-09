import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import "../globals.css";
import { htmlClassName } from "../fonts";
import CookieConsent from "@/components/analytics/CookieConsent";
import GoogleTagManager from "@/components/analytics/GoogleTagManager";
import AppProviders from "@/components/layout/AppProviders";
import MaintenanceNotice from "@/components/layout/MaintenanceNotice";
import SiteShell from "@/components/layout/SiteShell";
import JsonLd from "@/components/seo/JsonLd";
import { organizationSchema } from "@/components/seo/organizationSchema";
import { routing } from "@/i18n/routing";
import { getMaintenance, getSiteSetting } from "@/lib/site-settings";
import { defaultLocale, LOCALE_OG_TAGS } from "@/types/locale";

// Root layout of the public site. proxy.ts rewrites every public URL to
// /<locale>/..., so `locale` is "en" for /about and "el" for /el/about.
// The locale comes from the URL (not request headers), so pages that read no
// request data are prerendered and refreshed in the background every
// 5 minutes; admin edits refresh them straight away (lib/public-cache.ts).
// Must be a literal (Next.js reads it at build time): keep equal to PUBLIC_CACHE_SECONDS.
export const revalidate = 300;

export function generateStaticParams(): { locale: string }[] {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const [setting, t] = await Promise.all([getSiteSetting(), getTranslations("Metadata.site")]);
  // The admin's SEO title and description are written in English, so other
  // languages use the translated defaults instead.
  const useSetting = locale === defaultLocale;
  return {
    title: {
      default: (useSetting && setting.meta_title) || t("title"),
      template: `%s | ${setting.name}`,
    },
    description: (useSetting && setting.meta_description) || t("description"),
    openGraph: { locale: LOCALE_OG_TAGS[hasLocale(routing.locales, locale) ? locale : defaultLocale] },
  };
}

export default async function SiteLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  // Anything other than a supported locale (/fr/about) is a 404.
  if (!hasLocale(routing.locales, locale)) notFound();

  // The admin panel has its own root layout, so it stays reachable to switch maintenance off.
  const [setting, maintenance] = await Promise.all([getSiteSetting(), getMaintenance()]);

  return (
    <html lang={locale} data-scroll-behavior="smooth" className={htmlClassName}>
      <meta name="google-site-verification" content="HGanejQfBGbru1FKAc43c9w3lZ5v1tSgOEV96BFmOZI" />
      <body className="antialiased" suppressHydrationWarning>
        <JsonLd data={organizationSchema(setting)} />
        <AppProviders setting={setting}>
          {maintenance.on ? (
            <MaintenanceNotice message={maintenance.message} />
          ) : (
            <>
              <GoogleTagManager />
              <SiteShell>{children}</SiteShell>
              <CookieConsent />
            </>
          )}
        </AppProviders>
      </body>
    </html>
  );
}
