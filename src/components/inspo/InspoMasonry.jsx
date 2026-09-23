import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { GARDEN_INSPO_LOOKBOOKS } from '../../data/mockData';
import { Sparkles, Heart, ShoppingBag, Eye, MapPin, Bookmark } from 'lucide-react';

export default function InspoMasonry() {
  const { setSelectedInspoModal, wishlist, toggleWishlist } = useGarden();
  const [activeFilter, setActiveFilter] = useState('all');

  const filterTabs = [
    { id: 'all', label: 'All Inspirations' },
    { id: 'balcony', label: 'Balcony Gardens' },
    { id: 'minimal', label: 'Minimalist WFH' },
    { id: 'kitchen', label: 'Kitchen Windowsills' },
    { id: 'terrace', label: 'Terrace Lounges' },
  ];

  const filteredLookbooks = GARDEN_INSPO_LOOKBOOKS.filter(item => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'balcony') return item.dimensions.toLowerCase().includes('balcony');
    if (activeFilter === 'minimal') return item.style.toLowerCase().includes('modern') || item.style.toLowerCase().includes('minimal');
    if (activeFilter === 'kitchen') return item.dimensions.toLowerCase().includes('window');
    if (activeFilter === 'terrace') return item.dimensions.toLowerCase().includes('rooftop') || item.dimensions.toLowerCase().includes('terrace');
    return true;
  });

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">
        
        {/* Editorial Header */}
        <div style={{ textAlign: 'center', marginBottom: '36px', maxWidth: '680px', margin: '0 auto 36px auto' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'var(--color-terracotta-pale)',
            color: 'var(--color-terracotta)',
            padding: '6px 16px',
            borderRadius: 'var(--radius-full)',
            fontSize: '0.82rem',
            fontWeight: '700',
            marginBottom: '10px'
          }}>
            <Sparkles size={14} /> Pinterest-Inspired Lookbooks
          </div>

          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.5rem', color: 'var(--color-forest)', lineHeight: '1.15' }}>
            Garden Inspiration & Lookbooks
          </h1>
          <p style={{ fontSize: '0.95rem', color: 'var(--color-charcoal-muted)', marginTop: '6px' }}>
            Every garden you see was built in a real Indian apartment. Click any photo to inspect the exact plants, pots, stands, and recreate the look in 1-click.
          </p>

          {/* Filter Pills */}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '24px', flexWrap: 'wrap' }}>
            {filterTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                className={`filter-chip ${activeFilter === tab.id ? 'active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Pinterest-style Masonry Visual Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))',
          gap: '28px'
        }}>
          {filteredLookbooks.map(item => {
            const isSaved = wishlist.includes(item.id);
            return (
              <div
                key={item.id}
                onClick={() => setSelectedInspoModal(item)}
                className="card-base"
                style={{
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  position: 'relative'
                }}
              >
                {/* Visual Image Container */}
                <div style={{ position: 'relative', height: '320px', overflow: 'hidden' }}>
                  <img
                    src={item.image}
                    alt={item.title}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transition: 'transform 0.4s ease'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1.0)'}
                  />

                  {/* Location badge */}
                  <div style={{
                    position: 'absolute',
                    top: '14px',
                    left: '14px',
                    zIndex: 2
                  }}>
                    <span className="badge badge-glass" style={{ fontSize: '0.72rem' }}>
                      <MapPin size={12} color="var(--color-terracotta)" /> {item.location.split(',')[0]}
                    </span>
                  </div>

                  {/* Bookmark Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWishlist(item.id);
                    }}
                    style={{
                      position: 'absolute',
                      top: '14px',
                      right: '14px',
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      background: 'rgba(255, 255, 255, 0.9)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      zIndex: 2,
                      boxShadow: 'var(--shadow-sm)'
                    }}
                  >
                    <Bookmark size={16} color={isSaved ? '#E63946' : '#5C5C5C'} fill={isSaved ? '#E63946' : 'none'} />
                  </button>

                  {/* Dimension tag */}
                  <div style={{
                    position: 'absolute',
                    bottom: '12px',
                    left: '14px',
                    background: 'rgba(24, 58, 42, 0.85)',
                    backdropFilter: 'blur(6px)',
                    color: '#F6F2E9',
                    padding: '3px 10px',
                    borderRadius: 'var(--radius-full)',
                    fontSize: '0.72rem',
                    fontWeight: '600'
                  }}>
                    {item.dimensions}
                  </div>
                </div>

                {/* Body Details */}
                <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--color-charcoal-light)', marginBottom: '6px' }}>
                      <span>By <strong>{item.creator}</strong></span>
                      <span>❤️ {item.likes} saves</span>
                    </div>

                    <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', lineHeight: '1.25', marginBottom: '8px' }}>
                      {item.title}
                    </h3>

                    <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.45', marginBottom: '14px' }}>
                      {item.story.slice(0, 110)}...
                    </p>

                    {/* Plant badges preview */}
                    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginBottom: '16px' }}>
                      {item.plantsUsed.slice(0, 3).map((p, idx) => (
                        <span key={idx} style={{ background: 'var(--bg-surface-subtle)', color: 'var(--color-forest)', fontSize: '0.72rem', fontWeight: '600', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--color-border)' }}>
                          {p}
                        </span>
                      ))}
                      {item.plantsUsed.length > 3 && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', padding: '2px 4px' }}>
                          +{item.plantsUsed.length - 3} more
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Recreate & Price action row */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingTop: '14px',
                    borderTop: '1px solid var(--color-border)'
                  }}>
                    <div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--color-charcoal-light)', display: 'block' }}>
                        Complete Look
                      </span>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                        <span style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                          ₹{item.discountedBundlePrice}
                        </span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-light)', textDecoration: 'line-through' }}>
                          ₹{item.totalBundlePrice}
                        </span>
                      </div>
                    </div>

                    <button
                      className="btn btn-sage btn-sm"
                      style={{ fontWeight: '700' }}
                    >
                      <ShoppingBag size={14} /> Shop This Look
                    </button>
                  </div>

                </div>

              </div>
            );
          })}
        </div>

      </div>
    </div>
  );
}
