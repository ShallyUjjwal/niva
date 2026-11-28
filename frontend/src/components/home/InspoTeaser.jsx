import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { GARDEN_INSPO_LOOKBOOKS } from '../../data/mockData';
import { resolveLookbookProducts } from '../../lib/lookbooks';
import { assetUrl } from '../../lib/api';
import { Sparkles, ArrowRight, Heart, ShoppingBag, Eye, MapPin } from 'lucide-react';

export default function InspoTeaser() {
  const { setActiveTab, setSelectedInspoModal, addMultipleToCart } = useGarden();

  const featuredInspo = GARDEN_INSPO_LOOKBOOKS[0]; // "A Tiny Tropical Balcony Sanctuary"

  // Bundle lines are only orderable if their slug exists in the live
  // catalog — anything else would fail checkout for the WHOLE order. Live
  // names/prices replace the hand-written mock values; if the catalog can't
  // be checked, no purchase CTA is rendered at all.
  const [bundle, setBundle] = useState(null);
  const [bundleFailed, setBundleFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    resolveLookbookProducts(featuredInspo.products)
      .then(res => { if (!cancelled) setBundle(res); })
      .catch(() => { if (!cancelled) setBundleFailed(true); });
    return () => { cancelled = true; };
  }, [featuredInspo]);

  const available = bundle?.available || [];
  const unavailable = bundle?.unavailable || [];
  const bundleTotal = available.reduce((sum, p) => sum + p.price * (p.qty || 1), 0);

  return (
    <section style={{ padding: '40px 0 52px 0', background: 'var(--bg-surface-subtle)' }}>
      <div className="container">
        
        {/* Section Header */}
        <div className="section-header">
          <div>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-terracotta)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14} /> Signature Feature #2
            </span>
            <h2 className="section-title" style={{ marginTop: '4px' }}>
              Garden Inspiration & "Shop The Look"
            </h2>
            <p className="section-subtitle">
              Turn real apartment photos into purchasable garden setups in 1-click.
            </p>
          </div>

          <button
            onClick={() => setActiveTab('community')}
            className="btn btn-secondary btn-sm"
          >
            Explore All Lookbooks <ArrowRight size={15} />
          </button>
        </div>

        {/* Featured Large Lookbook Showcase */}
        <div style={{
          background: 'var(--bg-surface)',
          borderRadius: 'var(--radius-xl)',
          border: '1px solid var(--color-border)',
          overflow: 'hidden',
          display: 'grid',
          gridTemplateColumns: '1.25fr 1fr',
          boxShadow: 'var(--shadow-md)',
        }} className="inspo-teaser-grid">

          {/* Left: Big Real-life Visual Image with Hotspots */}
          <div style={{ position: 'relative', minHeight: '440px' }}>
            <img
              src={assetUrl(featuredInspo.image)}
              alt={featuredInspo.title}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            
            {/* Overlay Tag */}
            <div style={{
              position: 'absolute',
              top: '20px',
              left: '20px',
              background: 'rgba(24, 58, 42, 0.88)',
              backdropFilter: 'blur(8px)',
              color: '#F6F2E9',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.8rem',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              <MapPin size={13} color="#D4A373" /> {featuredInspo.location}
            </div>

            {/* Tag markers matching the itemized list below (decorative) */}
            <div style={{
              position: 'absolute',
              top: '42%',
              left: '28%',
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              background: 'var(--color-terracotta)',
              color: '#FFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 0 4px rgba(255, 255, 255, 0.7)',
              fontSize: '0.75rem',
              fontWeight: '800',
              animation: 'pulseGlow 2s infinite'
            }} title="Monstera Deliciosa">
              1
            </div>

            <div style={{
              position: 'absolute',
              top: '25%',
              right: '25%',
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              background: 'var(--color-terracotta)',
              color: '#FFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 0 4px rgba(255, 255, 255, 0.7)',
              fontSize: '0.75rem',
              fontWeight: '800',
              animation: 'pulseGlow 2s infinite'
            }} title="Areca Palm">
              2
            </div>

            {/* Quick View Button */}
            <button
              onClick={() => setSelectedInspoModal(featuredInspo)}
              style={{
                position: 'absolute',
                bottom: '20px',
                left: '20px',
                background: 'rgba(255, 255, 255, 0.95)',
                color: 'var(--color-forest)',
                padding: '8px 16px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.84rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: 'var(--shadow-md)'
              }}
            >
              <Eye size={15} /> View Full Lookbook & Tips
            </button>
          </div>

          {/* Right: Itemized Breakdown & Add All to Cart */}
          <div style={{
            padding: '36px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'var(--bg-surface)'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span className="badge badge-forest">{featuredInspo.dimensions}</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
                  By <strong>{featuredInspo.creator}</strong>
                </span>
              </div>

              <h3 style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.75rem',
                color: 'var(--color-forest)',
                lineHeight: '1.2',
                marginBottom: '10px'
              }}>
                {featuredInspo.title}
              </h3>

              <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.5', marginBottom: '20px' }}>
                {featuredInspo.story}
              </p>

              {/* Checklist of Items */}
              <div style={{ marginBottom: '24px' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>
                  Recreate This Garden Bundle ({available.length} Items):
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {available.map((prod, idx) => (
                    <div
                      key={prod.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: 'var(--bg-surface-subtle)',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.84rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ width: '18px', height: '18px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', fontSize: '0.68rem', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700' }}>
                          {idx + 1}
                        </span>
                        <span style={{ fontWeight: '600', color: 'var(--color-charcoal)' }}>
                          {prod.qty > 1 ? `${prod.qty}x ` : ''}{prod.name}
                        </span>
                      </div>
                      <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>
                        ₹{prod.price * prod.qty}
                      </span>
                    </div>
                  ))}

                  {/* Bundle lines with no row in the live catalog are shown
                      struck-out and can never be added — never sold. */}
                  {unavailable.map((prod) => (
                    <div
                      key={prod.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: 'var(--bg-surface-subtle)',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '0.84rem',
                        opacity: 0.55
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: '600', color: 'var(--color-charcoal)', textDecoration: 'line-through' }}>
                          {prod.qty > 1 ? `${prod.qty}x ` : ''}{prod.name}
                        </span>
                      </div>
                      <span style={{ fontWeight: '600', color: 'var(--color-charcoal-muted)' }}>
                        Not in stock
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Pricing & 1-Click Action */}
            <div style={{
              paddingTop: '20px',
              borderTop: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              flexWrap: 'wrap'
            }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', display: 'block' }}>
                  Bundle Total
                </span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                    {bundle ? `₹${bundleTotal.toLocaleString('en-IN')}` : '—'}
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)' }}>
                    {bundle && unavailable.length > 0
                      ? `${unavailable.length} item${unavailable.length > 1 ? 's' : ''} out of stock`
                      : 'Current catalog prices'}
                  </span>
                </div>
              </div>

              {!bundleFailed && available.length > 0 && (
                <button
                  onClick={() => addMultipleToCart(available, featuredInspo.title)}
                  className="btn btn-terracotta btn-lg"
                  style={{
                    boxShadow: '0 6px 18px rgba(155, 94, 60, 0.3)',
                    padding: '14px 26px',
                    // At 320px the two-column teaser gives this CTA ~215px; the
                    // label is nowrap by default, so it painted 70px past the
                    // card. Let it wrap and never exceed its column.
                    maxWidth: '100%',
                    whiteSpace: 'normal',
                    lineHeight: 1.25,
                  }}
                >
                  <ShoppingBag size={18} /> Add Entire Garden to Cart
                </button>
              )}
            </div>

          </div>

        </div>

      </div>

      <style>{`
        @media (max-width: 900px) {
          .inspo-teaser-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </section>
  );
}
