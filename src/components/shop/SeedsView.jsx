import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { SEEDS_DATA } from '../../data/mockData';
import { Sprout, ShoppingBag, Plus, Minus, Sun, Clock, Sparkles, CheckCircle2, ShieldCheck, Heart } from 'lucide-react';

export default function SeedsView() {
  const { cart, addToCart, updateCartQty, wishlist, toggleWishlist } = useGarden();
  const [activeCategory, setActiveCategory] = useState('All');

  const categories = ['All', 'Herbs', 'Vegetables', 'Flowers', 'Microgreens'];

  const filteredSeeds = SEEDS_DATA.filter(seed => {
    if (activeCategory === 'All') return true;
    return seed.category === activeCategory;
  });

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">
        
        {/* Banner */}
        <div style={{
          background: 'linear-gradient(135deg, #183A2A 0%, #2D5A42 100%)',
          color: '#FFFFFF',
          borderRadius: 'var(--radius-xl)',
          padding: '36px 40px',
          marginBottom: '32px',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '20px'
        }}>
          <div>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(169, 184, 159, 0.25)',
              color: '#F6F2E9',
              padding: '4px 12px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.78rem',
              fontWeight: '700',
              marginBottom: '10px'
            }}>
              <Sprout size={14} color="#D4A373" /> Heirloom & Non-GMO
            </div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.4rem', color: '#F6F2E9', lineHeight: '1.2' }}>
              Organic Seeds Marketplace
            </h1>
            <p style={{ fontSize: '0.92rem', color: '#D4DDD7', maxWidth: '520px', marginTop: '4px' }}>
              Grow fresh Italian basil, juicy balcony cherry tomatoes, fragrant genda, and 7-day kitchen microgreens from high-germination seed stocks.
            </p>
          </div>

          <div style={{
            background: 'rgba(255, 255, 255, 0.1)',
            backdropFilter: 'blur(8px)',
            borderRadius: 'var(--radius-md)',
            padding: '16px 20px',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            fontSize: '0.82rem',
            color: '#E4ECE7'
          }}>
            <div style={{ fontWeight: '700', color: '#D4A373', marginBottom: '4px' }}>🌱 The NIVA Seed Promise</div>
            <div>• 88–95% Lab Tested Germination</div>
            <div>• Sourced from Organic Himalayan growers</div>
            <div>• Free QR code video sowing guide included</div>
          </div>
        </div>

        {/* Category Pills */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '28px', overflowX: 'auto', paddingBottom: '4px' }}>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`filter-chip ${activeCategory === cat ? 'active' : ''}`}
            >
              {cat === 'Herbs' ? '🌿 Herbs' : cat === 'Vegetables' ? '🍅 Vegetables' : cat === 'Flowers' ? '🌸 Flowers' : cat === 'Microgreens' ? '🌱 Microgreens' : 'All Seeds'}
            </button>
          ))}
        </div>

        {/* Seeds Product Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))',
          gap: '24px'
        }}>
          {filteredSeeds.map(seed => (
            <div
              key={seed.id}
              className="card-base"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '24px',
                position: 'relative'
              }}
            >
              <div>
                {/* Image + Seed Count Badge */}
                <div style={{
                  position: 'relative',
                  height: '180px',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  marginBottom: '16px',
                  background: 'var(--bg-surface-subtle)'
                }}>
                  <img
                    src={seed.image}
                    alt={seed.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  
                  <div style={{ position: 'absolute', top: '10px', left: '10px' }}>
                    <span className="badge badge-forest" style={{ fontSize: '0.72rem' }}>
                      {seed.seedCount}
                    </span>
                  </div>

                  <button
                    onClick={() => toggleWishlist(seed.id)}
                    style={{
                      position: 'absolute',
                      top: '10px',
                      right: '10px',
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      background: 'rgba(255, 255, 255, 0.9)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                    }}
                  >
                    <Heart size={15} color={wishlist.includes(seed.id) ? '#E63946' : '#5C5C5C'} fill={wishlist.includes(seed.id) ? '#E63946' : 'none'} />
                  </button>
                </div>

                {/* Seed Title & Botanical */}
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)', lineHeight: '1.25' }}>
                  {seed.name}
                </h3>
                <div style={{ fontSize: '0.78rem', fontStyle: 'italic', color: 'var(--color-charcoal-muted)', marginBottom: '8px' }}>
                  {seed.botanicalName}
                </div>

                <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal)', lineHeight: '1.4', marginBottom: '14px' }}>
                  {seed.description}
                </p>

                {/* Spec #14: Critical Seed Specs Matrix */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                  background: 'var(--bg-surface-subtle)',
                  padding: '12px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.74rem',
                  color: 'var(--color-charcoal)',
                  marginBottom: '16px'
                }}>
                  <div>
                    <span style={{ color: 'var(--color-charcoal-light)', display: 'block', fontWeight: '700' }}>GERMINATION</span>
                    <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>{seed.germinationPeriod}</span>
                  </div>

                  <div>
                    <span style={{ color: 'var(--color-charcoal-light)', display: 'block', fontWeight: '700' }}>HARVEST IN</span>
                    <span style={{ fontWeight: '700', color: 'var(--color-forest)' }}>{seed.expectedHarvest}</span>
                  </div>

                  <div>
                    <span style={{ color: 'var(--color-charcoal-light)', display: 'block', fontWeight: '700' }}>SUNLIGHT</span>
                    <span style={{ fontWeight: '600' }}>{seed.sunlight}</span>
                  </div>

                  <div>
                    <span style={{ color: 'var(--color-charcoal-light)', display: 'block', fontWeight: '700' }}>CONTAINER</span>
                    <span style={{ fontWeight: '600' }}>{seed.containerSuitability}</span>
                  </div>
                </div>
              </div>

              {/* Price & Add to Cart */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: '14px',
                borderTop: '1px solid var(--color-border)'
              }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                  <span style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                    ₹{seed.price}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-light)', textDecoration: 'line-through' }}>
                    ₹{seed.originalPrice}
                  </span>
                </div>

                {(() => {
                  const cartItem = cart.find(i => i.id === seed.id);
                  const qtyInCart = cartItem ? cartItem.qty : 0;

                  return qtyInCart === 0 ? (
                    <button
                      onClick={() => addToCart(seed, 1, 'seed')}
                      className="btn btn-primary btn-sm"
                      style={{ padding: '8px 16px', fontWeight: '700' }}
                    >
                      <Plus size={15} /> Add Pack
                    </button>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        background: 'var(--color-forest)',
                        color: 'var(--bg-primary)',
                        borderRadius: 'var(--radius-full)',
                        boxShadow: '0 3px 10px rgba(24, 58, 42, 0.25)',
                        overflow: 'hidden'
                      }}
                    >
                      <button
                        onClick={() => updateCartQty(seed.id, -1)}
                        style={{
                          width: '32px',
                          height: '32px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#FFFFFF',
                          cursor: 'pointer',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                        title="Decrease quantity"
                      >
                        <Minus size={14} />
                      </button>
                      <span style={{ minWidth: '22px', textAlign: 'center', fontWeight: '800', fontSize: '0.88rem', padding: '0 2px' }}>
                        {qtyInCart}
                      </span>
                      <button
                        onClick={() => updateCartQty(seed.id, 1)}
                        style={{
                          width: '32px',
                          height: '32px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#FFFFFF',
                          cursor: 'pointer',
                          transition: 'background 0.15s ease'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                        title="Increase quantity"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  );
                })()}
              </div>

            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
