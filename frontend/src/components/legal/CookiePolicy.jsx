import React from 'react';
import LegalPage, { LegalSection } from './LegalPage';

// Cookie Policy — every statement below maps to something verified in this
// repository on 26 October 2026 (grep of localStorage/sessionStorage/cookie,
// the Express middleware stack, and index.html). Nothing is claimed that the
// code does not do; open legal items are marked for professional review.
const AUDIT_DATE = '26 October 2026';

function StorageTable({ rows }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
      <thead>
        <tr style={{ textAlign: 'left', color: 'var(--color-forest)' }}>
          <th style={th}>Name</th>
          <th style={th}>What it does</th>
          <th style={th}>Kind</th>
          <th style={th}>How long</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td style={td}><code>{r.name}</code></td>
            <td style={td}>{r.purpose}</td>
            <td style={td}>{r.kind}</td>
            <td style={td}>{r.expiry}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const th = {
  padding: '8px 10px', borderBottom: '1px solid var(--color-border-forest)',
  fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 700,
};
const td = { padding: '9px 10px', borderBottom: '1px solid var(--color-border)', verticalAlign: 'top', lineHeight: 1.5 };

export default function CookiePolicy() {
  return (
    <LegalPage
      title="Cookie Policy"
      updated={AUDIT_DATE}
      footerNote="Questions about cookies or storage: support@niva.in. This policy covers niva.in and the NIVA web app only."
    >
      <LegalSection title="The short version">
        <p style={{ margin: 0 }}>
          NIVA does <strong>not set any cookies</strong>. There is no session cookie, no tracking
          cookie and no third-party advertising cookie — the Express backend never sends a
          <code> Set-Cookie</code> header, and the frontend never writes <code>document.cookie</code>.
          Sign-in, your cart and your preferences are kept in your browser's{' '}
          <strong>localStorage</strong> and <strong>sessionStorage</strong> instead. As of{' '}
          {AUDIT_DATE} <strong>no analytics, advertising pixel or tag manager is installed</strong> in
          this app, so there is nothing of that kind to consent to yet — our consent controls are in
          place so that any such script could only ever load after you allow it.
        </p>
      </LegalSection>

      <LegalSection title="Storage we use">
        <p style={{ marginTop: 0, fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
          <strong>Strictly necessary</strong> items keep the service you asked for working —
          signing in, the cart, checkout, security and remembering your cookie choice. They are
          never used for advertising and cannot be switched off in our preferences panel (you can
          still clear them in your browser, which signs you out and empties your guest cart).
        </p>
        <StorageTable
          rows={[
            {
              name: 'niva_token',
              purpose: 'Keeps you signed in. It is a signed JWT sent to the API as an Authorization header.',
              kind: 'Strictly necessary',
              expiry: 'Cleared on sign-out, or automatically when the token expires (7 days by default) or is rejected by the server.',
            },
            {
              name: 'niva.guest.cart',
              purpose: 'Your cart before you sign in. Merged into your account cart at login, then removed.',
              kind: 'Strictly necessary',
              expiry: 'Until it is merged into your account or you clear it.',
            },
            {
              name: 'niva.guest.wishlist',
              purpose: 'Your wishlist before you sign in. Merged into your account wishlist at login.',
              kind: 'Strictly necessary',
              expiry: 'Until it is merged into your account or you clear it.',
            },
            {
              name: 'niva.consent',
              purpose: 'Records your cookie choice so we can honour it on every later visit.',
              kind: 'Strictly necessary',
              expiry: 'Until you clear it in your browser. Clearing it makes the consent banner reappear.',
            },
            {
              name: 'niva.tab, niva.vendor, niva.shop.preset, niva.shop.sort, niva.service.preset',
              purpose: 'Remembers which section/storefront you were on and one-off link presets while the tab is open.',
              kind: 'Strictly necessary (functional)',
              expiry: 'Session only — deleted when you close the browser tab.',
            },
            {
              name: 'niva.location',
              purpose: 'Remembers the city and society you chose so you do not pick it again on every visit.',
              kind: 'Optional — Preferences',
              expiry: 'Until you clear it. Deleted automatically the moment you turn Preferences off.',
            },
          ]}
        />
        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6 }}>
          No other cookies or browser storage are written by NIVA. (An unused legacy module in the
          source tree — <code>frontend/src/data/vendors.js</code> — still contains prototype
          localStorage keys such as <code>urvana_vendor_dynamic_accounts</code>; it is imported only
          by database seed scripts, never by the app, so nothing is written in your browser.)
        </p>
      </LegalSection>

      <LegalSection title="Your choice, and how to change it">
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.88rem' }}>
          <li>On your first visit a banner offers <strong>Accept all</strong>, <strong>Reject all</strong> and <strong>Manage preferences</strong> — all with equal weight.</li>
          <li>Rejecting everything still leaves cart, checkout, sign-in and security fully working; only the optional “remember my location” convenience is withheld.</li>
          <li>You can change your mind at any time: footer → <strong>Cookie preferences</strong>, or the button below, then <strong>Save preferences</strong>. Your new choice applies immediately and on every later visit.</li>
          <li>Clearing your browser's site data removes the stored choice, and the banner will ask again.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Analytics and advertising">
        <p style={{ margin: 0 }}>
          None are installed. We searched the markup, all frontend source and the dependency list
          for Google Analytics/gtag, Google Tag Manager, Meta Pixel, Hotjar, Microsoft Clarity,
          Segment, PostHog, Amplitude, Plausible, Sentry and similar tools —{' '}
          <strong>no matches</strong> as of {AUDIT_DATE}. The consent panel's “Analytics &amp;
          marketing” switch currently gates an empty list, and it stays off by default. If such a
          tool is ever added, it must be registered in the consent registry
          (<code>frontend/src/lib/consent.js</code>) so it can only load after you allow it — and
          this policy will be updated at the same time. <strong>⚠ Needs professional review</strong>{' '}
          before any analytics vendor is adopted (lawful basis, vendor terms, data transfers).
        </p>
      </LegalSection>

      <LegalSection title="Third-party content loaded by the site">
        <p style={{ margin: 0 }}>
          These are content requests, not cookies, and they are not used for advertising by NIVA.
          They do mean your browser connects to these domains when you use the site:
        </p>
        <ul style={{ paddingLeft: 20, fontSize: '0.88rem', marginTop: 8 }}>
          <li>
            <strong>Google Fonts</strong> (fonts.googleapis.com, fonts.gstatic.com) — the site's
            typefaces, loaded from <code>index.html</code>.
          </li>
          <li>
            <strong>Unsplash</strong> (images.unsplash.com) — demonstration/hero imagery used in
            seed data and fallbacks.
          </li>
          <li>
            <strong>Google Maps</strong> (google.com) — only when you click a storefront's
            “directions” link; nothing is loaded until you click.
          </li>
        </ul>
        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6, marginTop: 10 }}>
          <strong>⚠ Needs professional review:</strong> self-hosting the fonts (removing the Google
          Fonts request) is the recommended hardening step and is an open decision. Uploaded product
          photos are served from NIVA's own backend, not from a third-party CDN.
        </p>
      </LegalSection>

      <LegalSection title="Controlling storage in your browser">
        <p style={{ margin: 0 }}>
          Every browser lets you inspect and delete site data (Chrome/Edge: lock icon or
          Settings → Privacy → Cookies and site data; Firefox: padlock → Clear data; Safari:
          Settings → Privacy → Manage website data). Deleting NIVA's data signs you out, empties
          your guest cart and resets the consent banner. Private/incognito windows never persist any
          of it beyond the session.
        </p>
      </LegalSection>

      <LegalSection title="Changes to this policy">
        <p style={{ margin: 0 }}>
          We update this page whenever the site's storage or tracking changes, and we re-run the
          code audit that backs it. The “last reviewed” date at the top always reflects the latest
          audit. For the wider picture — what data we collect and why — see the{' '}
          <a href="#/privacy" style={{ color: 'var(--color-forest)', fontWeight: 600 }}>Privacy Policy</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
