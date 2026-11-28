import React, { useEffect, useState } from 'react';
import {
  CATEGORIES, OPEN_CONSENT_EVENT, acceptAll, rejectAll, saveConsent,
  syncTrackers, useConsent,
} from '../../lib/consent';

// =============================================================================
// First-visit cookie/storage banner + the "Cookie preferences" panel.
//
// Behaviour required by the privacy spec:
//   • Nothing optional runs before a decision — optional toggles start OFF and
//     syncTrackers() only injects consented (currently: zero) trackers.
//   • Accept and Reject are equal in size, weight and position.
//   • The choice is stored, survives reloads, and can be reopened any time
//     (footer "Cookie preferences" → OPEN_CONSENT_EVENT).
//   • Strictly necessary storage (login, cart, checkout, security) is never
//     switched off here and the site stays fully shoppable on "Reject all".
// =============================================================================
export default function ConsentBanner() {
  const consent = useConsent();          // null until a decision is recorded
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState({ preferences: false, analytics: false });

  // Apply any stored consent on boot (no-op today: the tracker registry is
  // empty) and let the footer / policy pages open the panel.
  useEffect(() => {
    syncTrackers();
    const open = () => {
      const current = consent || { preferences: false, analytics: false };
      setDraft({ preferences: current.preferences, analytics: current.analytics });
      setPanelOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, [consent]);

  const saveDraft = () => {
    saveConsent(draft);
    setPanelOpen(false);
  };

  const showBanner = consent === null && !panelOpen;

  return (
    <>
      {showBanner && (
        <div
          role="region"
          aria-label="Cookie consent"
          className="consent-banner"
          style={{
            position: 'fixed', left: 16, right: 16, bottom: 16, zIndex: 1300,
            maxWidth: 720, margin: '0 auto', padding: '18px 20px',
            background: 'var(--bg-surface)', color: 'var(--color-charcoal)',
            border: '1px solid var(--color-border-forest)',
            borderRadius: 'var(--radius-xl, 16px)', boxShadow: 'var(--shadow-xl)',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.6 }}>
            We use strictly necessary storage to keep you signed in, hold your cart and
            secure checkout. Optional storage (remembering your location) and analytics
            run only with your permission —{' '}
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              style={{
                background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                color: 'var(--color-forest)', fontWeight: 700, textDecoration: 'underline',
                font: 'inherit',
              }}
            >
              customise
            </button>
            {' '}or read our <a href="#/cookies" style={{ color: 'var(--color-forest)', fontWeight: 600 }}>Cookie Policy</a>.
          </p>

          {/* Accept and Reject: identical size, weight and spacing. */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            <button
              type="button"
              onClick={() => { acceptAll(); setPanelOpen(false); }}
              style={PRIMARY_BTN}
            >
              Accept all
            </button>
            <button
              type="button"
              onClick={() => { rejectAll(); setPanelOpen(false); }}
              style={{ ...PRIMARY_BTN, background: '#3E4A42' }}
            >
              Reject all
            </button>
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              style={{ ...PRIMARY_BTN, background: 'transparent', color: 'var(--color-forest)', border: '1px solid var(--color-forest)' }}
            >
              Manage preferences
            </button>
          </div>
        </div>
      )}

      {panelOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cookie preferences"
          style={{
            position: 'fixed', inset: 0, zIndex: 1400,
            background: 'var(--bg-overlay)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setPanelOpen(false); }}
        >
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 'var(--radius-xl, 16px)',
            boxShadow: 'var(--shadow-xl)', width: '100%', maxWidth: 560,
            maxHeight: '85vh', overflowY: 'auto', padding: '24px 24px 20px',
          }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-forest)' }}>Cookie preferences</h2>
                <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.55 }}>
                  Choose what NIVA may store on this device. Strictly necessary items are always on —
                  they cover sign-in, cart, checkout and security, and are never used for advertising.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close cookie preferences"
                onClick={() => setPanelOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-charcoal-muted)', fontSize: '1.2rem', lineHeight: 1, padding: 2 }}
              >
                ✕
              </button>
            </div>

            <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {CATEGORIES.map((cat) => {
                const enabled = cat.required ? true : draft[cat.id];
                return (
                  <div key={cat.id} style={{
                    border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md, 12px)',
                    padding: '14px 16px', background: 'var(--bg-surface-subtle, #FAF6EE)',
                  }}>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: cat.required ? 'default' : 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={cat.required}
                        onChange={(e) => setDraft((d) => ({ ...d, [cat.id]: e.target.checked }))}
                        style={{ marginTop: 3, width: 17, height: 17, accentColor: '#183A2A', cursor: cat.required ? 'default' : 'pointer' }}
                      />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontWeight: 700, fontSize: '0.86rem', color: 'var(--color-charcoal)' }}>
                          {cat.title}
                          {cat.required && (
                            <span style={{ marginLeft: 8, fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-sage-dark)' }}>
                              Always on
                            </span>
                          )}
                        </span>
                        <span style={{ display: 'block', marginTop: 4, fontSize: '0.79rem', lineHeight: 1.55, color: 'var(--color-charcoal-muted)' }}>
                          {cat.description}
                        </span>
                        <span style={{ display: 'block', marginTop: 6, fontSize: '0.7rem', color: 'var(--color-charcoal-light)' }}>
                          Stores: {cat.stores}
                        </span>
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>

            <p style={{ margin: '14px 0 0', fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.55 }}>
              NIVA currently sets no analytics or advertising cookies — see the{' '}
              <a href="#/cookies" onClick={() => setPanelOpen(false)} style={{ color: 'var(--color-forest)', fontWeight: 600 }}>
                Cookie Policy
              </a>{' '}
              for the full list of storage we use and how to change your choice later.
            </p>

            {/* Equal-prominence actions: save a custom choice, accept all, reject all. */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
              <button type="button" onClick={saveDraft} style={PRIMARY_BTN}>Save preferences</button>
              <button type="button" onClick={() => { acceptAll(); setPanelOpen(false); }} style={{ ...PRIMARY_BTN, background: '#3E4A42' }}>Accept all</button>
              <button type="button" onClick={() => { rejectAll(); setPanelOpen(false); }} style={{ ...PRIMARY_BTN, background: 'transparent', color: 'var(--color-forest)', border: '1px solid var(--color-forest)' }}>Reject all</button>
            </div>
          </div>
        </div>
      )}

      {/* The banner sits above the fixed mobile nav bar (z-index 890). */}
      <style>{`
        @media (max-width: 768px) {
          .consent-banner { bottom: 78px !important; left: 10px !important; right: 10px !important; }
        }
      `}</style>
    </>
  );
}

// Shared button geometry — Accept and Reject use the SAME size, weight and
// padding so neither choice is visually privileged over the other.
const PRIMARY_BTN = {
  flex: '1 1 150px',
  minHeight: 44,
  padding: '0 18px',
  background: 'var(--color-forest)',
  color: '#fff',
  border: 'none',
  borderRadius: 'var(--radius-md, 12px)',
  fontSize: '0.74rem',
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  fontWeight: 700,
  cursor: 'pointer',
};
