'use client';

import { useTranslations } from 'next-intl';
import { OPEN_CONSENT_EVENT } from '@/constants/analytics';

/** Footer link that reopens the cookie banner, so visitors can change their choice. */
export default function CookieSettingsButton(): React.ReactElement {
  const t = useTranslations('navigation');
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}
      className="hover:text-ink"
    >
      {t('cookie_settings')}
    </button>
  );
}
