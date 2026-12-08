// Google Tag Manager container for workbuckle.com (account "Work Buckle").
// The GA4 property (measurement ID G-QLTFWCH6FQ) is configured inside this
// container, so tags change in GTM without a code release.
export const GTM_ID = 'GTM-NWR5BVRL';

/** localStorage key holding the visitor's analytics choice. */
export const CONSENT_STORAGE_KEY = 'wb-analytics-consent';

/** Window event that reopens the cookie banner (footer "Cookie settings"). */
export const OPEN_CONSENT_EVENT = 'wb:open-cookie-settings';

export type ConsentChoice = 'granted' | 'denied';
