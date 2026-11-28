// =============================================================================
// NIVA consent store — records the visitor's choice about OPTIONAL cookies,
// localStorage and any future analytics/advertising script.
//
// Grounded in the 26-Oct-2026 audit of this repository (see PRIVACY-READINESS.md):
//   • The Express API sets NO cookies at all (no res.cookie, no Set-Cookie) —
//     the session is a Bearer JWT kept in localStorage under `niva_token`.
//   • No analytics, advertising pixel, tag manager or session-replay script is
//     installed anywhere (index.html, src/**, package.json all verified).
//   • Optional, non-essential data is stored in localStorage instead:
//     only `niva.location` (remembered city/society) qualifies today.
//
// Consent here is therefore about STORAGE and about gating TRACKING that does
// not exist yet — never about switching off shopping, cart, checkout or login,
// which stay strictly necessary and work with every choice (including "reject").
//
// The record itself lives in localStorage so the decision survives reloads; it
// is strictly necessary (it is the proof of what the visitor told us).
// =============================================================================

import { useSyncExternalStore } from 'react';

export const CONSENT_KEY = 'niva.consent';
export const CONSENT_VERSION = 1;

// Categories shown in the preference panel. `necessary` can never be turned
// off — those items are required for the service the visitor asked for.
export const CATEGORIES = [
  {
    id: 'necessary',
    required: true,
    title: 'Strictly necessary',
    description:
      'Sign-in session (JWT), your cart and wishlist, checkout security and this consent record. ' +
      'The site cannot shop, sign you in or remember your choice without them.',
    stores:
      'niva_token · niva.guest.cart · niva.guest.wishlist · niva.consent · session-scoped UI state (niva.tab, niva.vendor, shop/service presets)',
  },
  {
    id: 'preferences',
    required: false,
    title: 'Preferences',
    description:
      'Remembers your chosen city/society across visits so you do not have to pick it again ' +
      'on every page load. The site works normally without it — we simply fall back to the default location.',
    stores: 'niva.location (localStorage, until you clear it)',
  },
  {
    id: 'analytics',
    required: false,
    title: 'Analytics & marketing',
    description:
      'Audience measurement and advertising scripts. None are installed today — this switch ' +
      'gates them so nothing can ever load before you allow it.',
    stores: 'none today',
  },
];

// localStorage keys holding optional preference data. Whenever preferences
// are refused or withdrawn these are deleted (see write()).
const PREFERENCE_KEYS = ['niva.location'];

// -----------------------------------------------------------------------------
// Consent-gated tracker registry.
//
// INTENTIONALLY EMPTY — audited 26 Oct 2026: no GA4/gtag, Meta Pixel, Hotjar,
// Clarity, Segment, PostHog, Plausible or any other tracker exists in this
// codebase, so nothing may be injected. Adding an entry here
// (e.g. { id: 'ga4', category: 'analytics', src: 'https://…' }) is the only
// sanctioned way to introduce tracking: syncTrackers() injects a script only
// after consent for its category has been granted, and removes it again when
// consent is withdrawn. Never load a tracker from anywhere else.
// -----------------------------------------------------------------------------
const TRACKERS = [];
const loadedTrackers = new Set();

export function installedTrackerIds() {
  return TRACKERS.map((t) => t.id);
}

export function syncTrackers(consent = getConsent()) {
  for (const t of TRACKERS) {
    const granted = Boolean(consent && consent[t.category]);
    if (granted && !loadedTrackers.has(t.id)) {
      try {
        const el = document.createElement('script');
        el.id = `niva-tracker-${t.id}`;
        el.src = t.src;
        el.async = true;
        if (t.attrs) for (const [k, v] of Object.entries(t.attrs)) el.setAttribute(k, v);
        document.head.appendChild(el);
        loadedTrackers.add(t.id);
      } catch { /* storage/script blocked — ignore, never break the page */ }
    } else if (!granted && loadedTrackers.has(t.id)) {
      try {
        document.getElementById(`niva-tracker-${t.id}`)?.remove();
      } catch { /* ignore */ }
      loadedTrackers.delete(t.id);
    }
  }
}

// -----------------------------------------------------------------------------
// Read / write
// -----------------------------------------------------------------------------

let cached; // undefined = not read yet, null = no decision recorded
const listeners = new Set();

function parseRecord(raw) {
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw);
    if (!rec || typeof rec !== 'object' || rec.version !== CONSENT_VERSION) return null;
    return {
      version: CONSENT_VERSION,
      necessary: true,
      preferences: rec.preferences === true,
      analytics: rec.analytics === true,
      decidedAt: typeof rec.decidedAt === 'string' ? rec.decidedAt : null,
    };
  } catch {
    return null; // corrupt record → treat as "no decision yet"
  }
}

export function getConsent() {
  if (cached === undefined) {
    try {
      cached = parseRecord(window.localStorage.getItem(CONSENT_KEY));
    } catch {
      cached = null; // storage unavailable (private mode) → undecided
    }
  }
  return cached;
}

// No decision yet → the first-visit banner is shown.
export function hasDecision() {
  return getConsent() !== null;
}

// `necessary` is always true; optional categories are false until (and unless)
// the visitor granted them. Reading before any decision is made returns false
// for optional categories — nothing optional may run pre-consent.
export function hasConsent(category) {
  if (category === 'necessary') return true;
  const record = getConsent();
  return Boolean(record && record[category] === true);
}

export function saveConsent({ preferences, analytics }) {
  const record = {
    version: CONSENT_VERSION,
    necessary: true,
    preferences: preferences === true,
    analytics: analytics === true,
    decidedAt: new Date().toISOString(),
  };
  cached = record;
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify(record));
  } catch { /* private mode — choice still applies to this page view */ }

  // Withdrawing preferences also deletes the data stored under them.
  if (!record.preferences) {
    try {
      for (const key of PREFERENCE_KEYS) window.localStorage.removeItem(key);
    } catch { /* ignore */ }
  }

  for (const listener of listeners) {
    try { listener(record); } catch { /* a listener must not break consent */ }
  }
  syncTrackers(record);
  return record;
}

export const acceptAll = () => saveConsent({ preferences: true, analytics: true });
export const rejectAll = () => saveConsent({ preferences: false, analytics: false });

export function subscribeConsent(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// React binding — re-renders consumers whenever the stored choice changes.
export function useConsent() {
  return useSyncExternalStore(subscribeConsent, getConsent, () => null);
}

// -----------------------------------------------------------------------------
// "Cookie preferences" entry points (footer, policy pages) open the panel.
// A DOM event keeps the trigger decoupled from the panel's own state.
// -----------------------------------------------------------------------------
export const OPEN_CONSENT_EVENT = 'niva:open-consent';

export function openConsentPreferences() {
  try {
    window.dispatchEvent(new CustomEvent(OPEN_CONSENT_EVENT));
  } catch { /* ignore */ }
}
