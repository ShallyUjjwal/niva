import React from 'react';
import { openConsentPreferences } from '../../lib/consent';

// Shared shell for the static legal pages (Privacy Policy / Cookie Policy).
// Plain verified copy only — no data collection, no tracking, no requests
// beyond the site's own assets.
export default function LegalPage({ title, updated, children, footerNote }) {
  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '44px 24px 32px', color: 'var(--color-charcoal)' }}>
      <a
        href="#/"
        style={{
          fontSize: '0.74rem', letterSpacing: '0.14em', textTransform: 'uppercase',
          fontWeight: 700, color: 'var(--color-forest)', textDecoration: 'none',
        }}
      >
        ← NIVA home
      </a>

      <h1 style={{ margin: '18px 0 6px', fontSize: '1.9rem', color: 'var(--color-forest)', lineHeight: 1.2 }}>
        {title}
      </h1>
      <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
        Last reviewed: {updated} · NIVA Living Technologies Pvt. Ltd.
      </p>

      <div style={{
        margin: '20px 0 0', padding: '14px 16px', borderRadius: 'var(--radius-md, 12px)',
        background: 'var(--color-warning-pale, #FEF3E6)', border: '1px solid rgba(192,114,23,0.25)',
        fontSize: '0.82rem', lineHeight: 1.6,
      }}>
        <strong>⚠ Review status:</strong> this page describes what the NIVA codebase actually does,
        verified by a code audit on 26 October 2026. It is not legal advice, and NIVA does not claim
        any regulatory certification. Anything marked <strong>⚠ needs professional review</strong> is
        an open item that must be confirmed by counsel before launch.
      </div>

      <div style={{ marginTop: 28, fontSize: '0.9rem', lineHeight: 1.75 }}>{children}</div>

      <div style={{
        marginTop: 36, paddingTop: 22, borderTop: '1px solid var(--color-border)',
        display: 'flex', flexWrap: 'wrap', gap: 10,
      }}>
        <button
          type="button"
          onClick={openConsentPreferences}
          style={{
            minHeight: 44, padding: '0 18px', background: 'var(--color-forest)', color: '#fff',
            border: 'none', borderRadius: 'var(--radius-md, 12px)', cursor: 'pointer',
            fontSize: '0.74rem', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700,
          }}
        >
          Change cookie preferences
        </button>
        <a
          href="#/cookies"
          style={{
            minHeight: 44, padding: '0 18px', display: 'inline-flex', alignItems: 'center',
            border: '1px solid var(--color-forest)', color: 'var(--color-forest)',
            borderRadius: 'var(--radius-md, 12px)', textDecoration: 'none',
            fontSize: '0.74rem', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700,
          }}
        >
          Cookie Policy
        </a>
        <a
          href="#/privacy"
          style={{
            minHeight: 44, padding: '0 18px', display: 'inline-flex', alignItems: 'center',
            border: '1px solid var(--color-forest)', color: 'var(--color-forest)',
            borderRadius: 'var(--radius-md, 12px)', textDecoration: 'none',
            fontSize: '0.74rem', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700,
          }}
        >
          Privacy Policy
        </a>
      </div>

      {footerNote && (
        <p style={{ marginTop: 18, fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6 }}>
          {footerNote}
        </p>
      )}
    </div>
  );
}

// Small heading used inside the legal pages.
export function LegalSection({ title, children }) {
  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem', color: 'var(--color-forest)' }}>{title}</h2>
      {children}
    </section>
  );
}

// A definition-style row (label → value) used by the storage tables.
export function LegalRow({ label, children }) {
  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid var(--color-border)' }}>
      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--color-charcoal)' }}>{label}</div>
      <div style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.6, marginTop: 3 }}>
        {children}
      </div>
    </div>
  );
}
