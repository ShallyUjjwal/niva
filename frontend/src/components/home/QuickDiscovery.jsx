import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { QUICK_DISCOVERY_CATEGORIES } from '../../data/categories';
import { ArrowRight, Sparkles } from 'lucide-react';

export default function QuickDiscovery() {
  const { setActiveTab, setSearchQuery } = useGarden();

  const handleCategoryClick = (cat) => {
    if (cat.id === 'herbs-seeds') {
      setActiveTab('seeds');
    } else {
      setSearchQuery(cat.title.toLowerCase());
      setActiveTab('shop');
    }
  };

  return (
    <section style={{ padding: '36px 0 48px 0' }}>
      <div className="container">
        
        {/* Section Header */}
        <div className="section-header">
          <div>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-terracotta)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14} /> Curated Collections
            </span>
            <h2 className="section-title" style={{ marginTop: '4px' }}>
              What are you looking for?
            </h2>
            <p className="section-subtitle">
              Tailored for Indian apartment light conditions, pets, and micro-climates.
            </p>
          </div>

          <button
            onClick={() => setActiveTab('shop')}
            className="btn btn-secondary btn-sm"
          >
            View All Catalog <ArrowRight size={15} />
          </button>
        </div>

        {/* Large Visual Photography Cards Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))',
          gap: '20px'
        }}>
          {QUICK_DISCOVERY_CATEGORIES.map(cat => (
            <div
              key={cat.id}
              onClick={() => handleCategoryClick(cat)}
              className="card-base"
              style={{
                position: 'relative',
                height: '280px',
                cursor: 'pointer',
                overflow: 'hidden',
                borderRadius: 'var(--radius-lg)',
              }}
            >
              {/* Background Image */}
              <img
                src={cat.image}
                alt={cat.title}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1.0)'}
              />

              {/* Gradient Vignette Overlay */}
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(180deg, rgba(24, 58, 42, 0.1) 0%, rgba(14, 36, 25, 0.85) 100%)',
                pointerEvents: 'none'
              }} />

              {/* Top Tag Pill */}
              <div style={{
                position: 'absolute',
                top: '16px',
                left: '16px',
                zIndex: 2,
              }}>
                <span className="badge badge-glass" style={{ fontSize: '0.72rem', fontWeight: '700' }}>
                  {cat.tag}
                </span>
              </div>

              {/* Bottom Details */}
              <div style={{
                position: 'absolute',
                bottom: '18px',
                left: '18px',
                right: '18px',
                zIndex: 2,
                color: '#FFFFFF'
              }}>
                <div style={{ fontSize: '0.75rem', color: '#A9B89F', fontWeight: '600', marginBottom: '2px' }}>
                  {cat.count}
                </div>
                <h3 style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '1.35rem',
                  lineHeight: '1.2',
                  color: '#F6F2E9'
                }}>
                  {cat.title}
                </h3>
                <p style={{
                  fontSize: '0.78rem',
                  color: '#D2DCD5',
                  marginTop: '4px',
                  lineHeight: '1.35'
                }}>
                  {cat.subtitle}
                </p>
              </div>

            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
