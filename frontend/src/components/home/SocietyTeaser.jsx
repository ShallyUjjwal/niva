import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { PLANT_EXCHANGE_LISTINGS } from '../../data/mockData';
import { Users, Building, Sparkles, ArrowRight, MapPin, Tag } from 'lucide-react';
import { assetUrl, API_BASE } from '../../lib/api';

export default function SocietyTeaser() {
  const { setActiveTab, currentSociety, currentCity, setIsLocationModalOpen } = useGarden();

  // Real store count near the selected society — from the existing
  // nearby_vendors endpoint. Shown as "—" while unknown/failed rather
  // than any fabricated member/post/event statistics (Phase 3). The result
  // is keyed by coordinate so a stale society's count can never display.
  const [nearbyData, setNearbyData] = useState(null); // { key, count }
  const societyKey = (currentSociety?.latitude != null && currentSociety?.longitude != null)
    ? `${currentSociety.latitude},${currentSociety.longitude}`
    : null;
  const nearbyCount = (nearbyData && nearbyData.key === societyKey) ? nearbyData.count : null;
  useEffect(() => {
    if (!societyKey) return undefined;
    let cancelled = false;
    const [lat, lng] = societyKey.split(',');
    const qs = new URLSearchParams({ lat, lng, radiusKm: '10' });
    if (currentSociety?.dbId) qs.set('societyId', currentSociety.dbId);
    fetch(`${API_BASE}/api/vendors?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows) => { if (!cancelled) setNearbyData({ key: societyKey, count: rows.length }); })
      .catch(() => { /* unknown — the UI shows "—" instead of inventing a number */ });
    return () => { cancelled = true; };
  }, [societyKey]);

  return (
    <section style={{ padding: '40px 0 52px 0', background: 'var(--bg-surface-subtle)' }}>
      <div className="container">
        
        {/* Section Header */}
        <div className="section-header">
          <div>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Users size={14} /> Hyperlocal Community
            </span>
            <h2 className="section-title" style={{ marginTop: '4px' }}>
              Gardens & Plant Exchange Near You
            </h2>
            <p className="section-subtitle">
              Connect with fellow plant lovers inside <strong>{currentSociety.name}</strong>.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setIsLocationModalOpen(true)}
              className="btn btn-secondary btn-sm"
            >
              <Building size={14} /> Switch Society
            </button>
            <button
              onClick={() => setActiveTab('community')}
              className="btn btn-sage btn-sm"
            >
              Open Society Hub <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* 2-Column Banner + Exchange Listings */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1.35fr',
          gap: '24px',
          alignItems: 'stretch'
        }} className="society-teaser-grid">

          {/* Left: Society Club Card */}
          <div style={{
            background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
            color: '#FFFFFF',
            borderRadius: 'var(--radius-lg)',
            padding: '32px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: 'var(--shadow-md)',
            position: 'relative',
            overflow: 'hidden'
          }}>
            <div style={{
              position: 'absolute',
              right: '-20px',
              bottom: '-20px',
              opacity: 0.08,
              fontSize: '12rem',
              fontFamily: 'var(--font-serif)',
              pointerEvents: 'none'
            }}>
              🌿
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                <span className="badge badge-sage">Active Society Hub</span>
                <span style={{ fontSize: '0.74rem', color: '#A9B89F' }}>{currentSociety?.city || currentCity?.name}</span>
              </div>

              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.8rem', lineHeight: '1.2', color: '#F6F2E9', marginBottom: '8px' }}>
                {currentSociety.name}
              </h3>
              <p style={{ fontSize: '0.86rem', color: '#C8D5CC', lineHeight: '1.4' }}>
                Official resident plant parents circle. Share cutting propagations, swap pots, and coordinate gardener visits together.
              </p>
            </div>

            {/* Stats Row — real, location-derived facts only */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px',
              background: 'rgba(255, 255, 255, 0.08)',
              borderRadius: 'var(--radius-md)',
              padding: '14px',
              margin: '24px 0',
              textAlign: 'center'
            }}>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#F6F2E9' }}>{currentSociety?.city || '—'}</div>
                <div style={{ fontSize: '0.68rem', color: '#A9B89F', textTransform: 'uppercase' }}>Your City</div>
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#D4A373' }}>
                  {nearbyCount == null ? '—' : nearbyCount}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#A9B89F', textTransform: 'uppercase' }}>Stores within 10 km</div>
              </div>
            </div>

            <button
              onClick={() => setActiveTab('community')}
              className="btn btn-sage"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Join Resident Discussion <ArrowRight size={16} />
            </button>
          </div>

          {/* Right: Live Local Plant Exchange Listings */}
          <div style={{
            background: 'var(--bg-surface)',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-border)',
            padding: '24px',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)' }}>
                  Neighbor Plant Exchange (Free & Trades)
                </h4>
                <span style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>
                  Within 2 km
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {PLANT_EXCHANGE_LISTINGS.map(item => (
                  <div
                    key={item.id}
                    onClick={() => setActiveTab('community')}
                    style={{
                      display: 'flex',
                      gap: '14px',
                      alignItems: 'center',
                      padding: '12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-surface-subtle)',
                      border: '1px solid var(--color-border)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--color-forest)'}
                    onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--color-border)'}
                  >
                    <img
                      src={assetUrl(item.image)}
                      alt={item.title}
                      style={{ width: '64px', height: '64px', borderRadius: 'var(--radius-sm)', objectFit: 'cover', flexShrink: 0 }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
                        <span className={`badge ${item.type === 'Free' ? 'badge-success' : item.type === 'Exchange' ? 'badge-gold' : 'badge-terracotta'}`} style={{ fontSize: '0.68rem' }}>
                          {item.type}
                        </span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)' }}>
                          {item.distance}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.86rem', fontWeight: '700', color: 'var(--color-forest)', lineHeight: '1.3' }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                        Listed by {item.lister}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ paddingTop: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
              <span>Have extra cuttings? Share with neighbors.</span>
              <button
                onClick={() => setActiveTab('community')}
                style={{ color: 'var(--color-terracotta)', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                List a Cutting <ArrowRight size={14} />
              </button>
            </div>

          </div>

        </div>

      </div>

      <style>{`
        @media (max-width: 860px) {
          .society-teaser-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </section>
  );
}
