import { locale as rootLocale } from 'next/root-params';
import { getRequestConfig, type GetRequestConfigParams } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing';

/**
 * The locale of this render. Pages and layouts read it from the URL's
 * [locale] segment (the public root layout), which keeps them static. Root
 * params aren't available in Server Actions and Route Handlers, so those fall
 * back to the locale proxy.ts put in the request headers. The admin panel has
 * no [locale] segment (undefined), and gets the default below.
 */
async function currentLocale(params: GetRequestConfigParams): Promise<string | undefined> {
  try {
    return await rootLocale();
  } catch {
    // `requestLocale` is a getter that reads the request headers, which makes
    // the page dynamic, so it's only touched here (never destructured).
    return params.requestLocale;
  }
}

export default getRequestConfig(async (params) => {
  // `params.locale` is an explicit locale, e.g. getTranslations({ locale: 'el' }).
  const requested = params.locale ?? (await currentLocale(params));
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    messages: (await import(`../lang/${locale}.json`)).default,
  };
});
