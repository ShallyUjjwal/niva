import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { Sparkles, ArrowRight, Sun, Maximize2, ShieldCheck, CheckCircle2, HeartHandshake } from 'lucide-react';

export default function BuildGardenCTA() {
  const { setActiveTab } = useGarden();

  return (
    <section style={{ padding: '24px 0 48px 0' }}>
      <div className="container">
        
        <div style={{
          position: 'relative',
          borderRadius: 'var(--radius-xl)',
          overflow: 'hidden',
          background: 'linear-gradient(135deg, #FAF6EE 0%, #EFE9DC 100%)',
          border: '2px solid rgba(24, 58, 42, 0.12)',
          padding: '48px 48px',
          display: 'grid',
          gridTemplateColumns: '1.2fr 0.8fr',
          gap: '40px',
          alignItems: 'center',
          boxShadow: 'var(--shadow-lg)'
        }} className="builder-cta-container">

          {/* Left Column: Vision & Action */}
          <div>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'var(--color-terracotta-pale)',
              color: 'var(--color-terracotta)',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: '700',
              marginBottom: '14px',
              letterSpacing: '0.04em',
              textTransform: 'uppercase'
            }}>
              <Sparkles size={14} /> Signature Feature #1
            </div>

            <h2 style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 'clamp(2rem, 3.5vw, 3rem)',
              color: 'var(--color-forest)',
              lineHeight: '1.15',
              marginBottom: '14px'
            }}>
              Build your garden.
            </h2>

            <p style={{
              fontSize: '1.1rem',
              color: 'var(--color-charcoal)',
              lineHeight: '1.5',
              marginBottom: '20px'
            }}>
              "Tell us about your space. We'll help you choose what actually grows there."
            </p>

            {/* Value checklist */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '28px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.9rem', color: 'var(--color-forest-dark)' }}>
                <CheckCircle2 size={18} color="var(--color-forest)" />
                <span>Takes into account apartment orientation, floor height & sunlight</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.9rem', color: 'var(--color-forest-dark)' }}>
                <CheckCircle2 size={18} color="var(--color-forest)" />
                <span>Generates matched bundle with pots, stands, soil & plants</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.9rem', color: 'var(--color-forest-dark)' }}>
                <CheckCircle2 size={18} color="var(--color-forest)" />
                <span>Optional 1-click doorstep installation by certified gardener</span>
              </div>
            </div>

            {/* Main CTA */}
            <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                onClick={() => setActiveTab('builder')}
                className="btn btn-primary btn-lg"
                style={{
                  boxShadow: '0 8px 24px rgba(24, 58, 42, 0.3)',
                  padding: '16px 36px',
                  fontSize: '1.05rem',
                }}
              >
                <Sparkles size={18} color="#D4A373" /> Build My Garden Now
              </button>

              <span style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>
                ⚡ 60-Second Interactive Quiz
              </span>
            </div>
          </div>

          {/* Right Column: Visual Interactive Quiz Teaser Card */}
          <div style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px',
            boxShadow: 'var(--shadow-md)',
            border: '1px solid var(--color-border)',
            position: 'relative'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-charcoal-muted)', textTransform: 'uppercase' }}>
                Quick Preview
              </span>
              <span className="badge badge-forest">Step 1 of 6</span>
            </div>

            <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)', marginBottom: '14px' }}>
              Where are you growing?
            </h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
              <div style={{
                background: 'var(--color-forest-pale)',
                border: '2px solid var(--color-forest)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 12px',
                textAlign: 'center',
                color: 'var(--color-forest)',
                fontWeight: '700',
                fontSize: '0.88rem'
              }}>
                🌿 Balcony
              </div>
              <div style={{
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 12px',
                textAlign: 'center',
                color: 'var(--color-charcoal)',
                fontWeight: '600',
                fontSize: '0.88rem'
              }}>
                🛋️ Living Room
              </div>
              <div style={{
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 12px',
                textAlign: 'center',
                color: 'var(--color-charcoal)',
                fontWeight: '600',
                fontSize: '0.88rem'
              }}>
                🛏️ Bedroom
              </div>
              <div style={{
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 12px',
                textAlign: 'center',
                color: 'var(--color-charcoal)',
                fontWeight: '600',
                fontSize: '0.88rem'
              }}>
                🏢 Terrace / Penthouse
              </div>
            </div>

            <div style={{
              background: 'rgba(24, 58, 42, 0.04)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.8rem',
              color: 'var(--color-forest-dark)'
            }}>
              <span>Calculates light, wind & pot scale</span>
              <button
                onClick={() => setActiveTab('builder')}
                style={{ fontWeight: '700', color: 'var(--color-terracotta)', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                Start <ArrowRight size={13} />
              </button>
            </div>

          </div>

        </div>

      </div>

      <style>{`
        @media (max-width: 860px) {
          .builder-cta-container {
            grid-template-columns: 1fr !important;
            padding: 28px 20px !important;
          }
        }
      `}</style>
    </section>
  );
}
