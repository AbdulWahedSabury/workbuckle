'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  CONSENT_STORAGE_KEY,
  OPEN_CONSENT_EVENT,
  type ConsentChoice,
} from '@/constants/analytics';

type Gtag = (command: 'consent', action: 'update', params: Record<string, ConsentChoice>) => void;

function readChoice(): ConsentChoice | null {
  try {
    const value = localStorage.getItem(CONSENT_STORAGE_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

function saveChoice(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {
    // Private mode or storage blocked: the choice applies to this page only.
  }
  const gtag = (window as Window & { gtag?: Gtag }).gtag;
  gtag?.('consent', 'update', { analytics_storage: choice });
}

/**
 * Analytics cookie banner. Shown until the visitor accepts or rejects, and
 * again when they press "Cookie settings" in the footer.
 */
export default function CookieConsent(): React.ReactElement | null {
  const t = useTranslations('components.cookie_consent');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // localStorage only exists in the browser, so the first check runs after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (readChoice() === null) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  if (!open) return null;

  const choose = (choice: ConsentChoice) => {
    saveChoice(choice);
    setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={t('title')}
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-2xl border border-line bg-white p-5 text-sm shadow-lg sm:p-6"
    >
      <p className="mb-1 font-semibold text-ink">{t('title')}</p>
      <p className="mb-4">
        {t('body')}{' '}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
          {t('learn_more')}
        </Link>
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="pill" onClick={() => choose('denied')}>
          {t('reject')}
        </Button>
        <Button className="rounded-full" onClick={() => choose('granted')}>
          {t('accept')}
        </Button>
      </div>
    </div>
  );
}
