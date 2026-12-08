import Script from 'next/script';
import { CONSENT_STORAGE_KEY, GTM_ID } from '@/constants/analytics';

// Google Consent Mode v2: everything is denied until the visitor accepts in
// CookieConsent, so GA sets no cookies before that. A stored "granted" choice
// from an earlier visit is applied before GTM loads, so returning visitors are
// measured from the first page view. The consent defaults must run before the
// GTM loader, which is why both live in one inline script.
const bootstrap = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
  wait_for_update: 500
});
try {
  if (localStorage.getItem('${CONSENT_STORAGE_KEY}') === 'granted') {
    gtag('consent', 'update', { analytics_storage: 'granted' });
  }
} catch (e) {}
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');
`;

/** Loads Google Tag Manager on the public site only, in production only. */
export default function GoogleTagManager(): React.ReactElement | null {
  if (process.env.NODE_ENV !== 'production') return null;
  return (
    <Script id="gtm-bootstrap" strategy="afterInteractive">
      {bootstrap}
    </Script>
  );
}
