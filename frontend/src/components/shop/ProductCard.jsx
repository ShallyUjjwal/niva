import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { Star, Heart, Plus, Minus, Sparkles, Sun, Droplets, ShieldCheck, Ruler } from 'lucide-react';
import { isSoldOut } from '../../lib/availability';
import { assetUrl } from '../../lib/api';

export default function ProductCard({ plant, onSelect }) {
  const { cart, addToCart, updateCartQty, wishlist, toggleWishlist, setActivePlantId } = useGarden();

  const isWishlisted = wishlist.includes(plant.id);
  const cartItem = cart.find(i => i.id === plant.id);
  const qtyInCart = cartItem ? cartItem.qty : 0;

  // Catalog rows share one table, so the card adapts its copy to what the
  // item actually is. Plants keep their existing light/difficulty/scale info.
  const catalog = plant.categorySlug === 'seeds' ? 'seeds'
    : plant.categorySlug === 'pots' ? 'pots' : 'plants';
  const isPlant = catalog === 'plants';
  const soldOut = isSoldOut(plant);
  const catalogSummary = catalog === 'seeds'
    ? (plant.seedCount || 'Seed pack')
    : catalog === 'pots' ? (plant.material || 'Pot & supply') : null;

  const handleCardClick = () => {
    if (onSelect) {
      onSelect(plant);
    } else {
      // Full-screen detail page (shareable URL) instead of the cramped modal.
      setActivePlantId(plant.id);
    }
  };

  const handleAddToCart = (e) => {
    e.stopPropagation();
    addToCart(plant, 1, 'plant');
  };

  const handleWishlistClick = (e) => {
    e.stopPropagation();
    toggleWishlist(plant.id);
  };

  return (
    <div
      onClick={handleCardClick}
      className="card-base"
      style={{
        display: 'flex',
        flexDirection: 'column',
        cursor: 'pointer',
        height: '100%',
        position: 'relative'
      }}
    >
      {/* Top Image Container */}
      <div style={{
        position: 'relative',
        height: '240px',
        background: 'var(--bg-surface-subtle)',
        overflow: 'hidden',
        borderTopLeftRadius: 'var(--radius-lg)',
        borderTopRightRadius: 'var(--radius-lg)'
      }}>
        <img
          src={assetUrl(plant.image)}
          alt={plant.name}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transition: 'transform 0.35s ease'
          }}
          onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.06)'}
          onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1.0)'}
        />

        {/* Floating Badges */}
        <div style={{
          position: 'absolute',
          top: '12px',
          left: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          zIndex: 2
        }}>
          {plant.badges && plant.badges.slice(0, 2).map((badge, idx) => (
            <span
              key={idx}
              className={`badge ${badge.includes('Pet') ? 'badge-sage' : badge.includes('Bestseller') ? 'badge-terracotta' : 'badge-forest'}`}
              style={{ fontSize: '0.68rem', backdropFilter: 'blur(6px)' }}
            >
              {badge}
            </span>
          ))}
        </div>

        {/* Wishlist Button */}
        <button
          onClick={handleWishlistClick}
          style={{
            position: 'absolute',
            top: '12px',
            right: '12px',
            width: '34px',
            height: '34px',
            borderRadius: '50%',
            background: 'rgba(255, 255, 255, 0.88)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
            zIndex: 2,
            transition: 'all 0.2s ease'
          }}
        >
          <Heart size={16} color={isWishlisted ? '#E63946' : '#5C5C5C'} fill={isWishlisted ? '#E63946' : 'none'} />
        </button>

        {/* Scale Hint Badge — plants only; seeds/pots have no plant height */}
        {isPlant && <div style={{
          position: 'absolute',
          bottom: '10px',
          right: '10px',
          background: 'rgba(24, 58, 42, 0.85)',
          backdropFilter: 'blur(4px)',
          color: '#F6F2E9',
          padding: '3px 8px',
          borderRadius: 'var(--radius-full)',
          fontSize: '0.68rem',
          fontWeight: '600',
          display: 'flex',
          alignItems: 'center',
          gap: '4px'
        }}>
          <Ruler size={11} color="#A9B89F" /> {plant.currentHeightCm || '35–45 cm'}
        </div>}
      </div>

      {/* Product Information Body */}
      <div style={{
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        justifyContent: 'space-between'
      }}>
        <div>
          {/* Rating & Reviews — new catalog rows have no reviews yet */}
          {plant.reviewsCount > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'var(--color-gold-pale)', padding: '2px 6px', borderRadius: '4px' }}>
                <Star size={12} fill="#D4A373" color="#D4A373" />
                <span style={{ fontSize: '0.75rem', fontWeight: '800', color: '#8C561B' }}>
                  {plant.rating}
                </span>
              </div>
              <span style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-light)' }}>
                ({plant.reviewsCount} reviews)
              </span>
            </div>
          ) : (
            <div style={{ marginBottom: '6px' }}>
              <span className="badge badge-sage" style={{ fontSize: '0.68rem' }}>New</span>
            </div>
          )}

          {/* Plant Name & Botanical Subtitle */}
          <h3 style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '1.22rem',
            color: 'var(--color-forest)',
            lineHeight: '1.25',
            marginBottom: '4px'
          }}>
            {plant.name}
          </h3>

          {plant.botanicalName && (
            <div style={{ fontSize: '0.78rem', fontStyle: 'italic', color: 'var(--color-charcoal-muted)', marginBottom: '10px' }}>
              {plant.botanicalName}
            </div>
          )}

          {/* Key Plant Requirements Meta Matrix.
              minmax(0, 1fr) rather than 1fr: a bare 1fr track floors at its
              content's min-content width, so the nowrap light-requirement text
              forced this grid (and the card, and the page) wider than the
              column. minmax(0,…) lets the track shrink and the existing
              ellipsis truncation actually run. */}
          {isPlant ? (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
              gap: '6px',
              background: 'var(--bg-surface-subtle)',
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.74rem',
              color: 'var(--color-charcoal-muted)',
              marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                <Sun size={12} color="var(--color-terracotta)" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                  {plant.light?.split('(')[0] || 'Indirect Light'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                <ShieldCheck size={12} color="var(--color-forest)" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{plant.difficulty || 'Easy'}</span>
              </div>
            </div>
          ) : (
            <div style={{
              background: 'var(--bg-surface-subtle)',
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.74rem',
              color: 'var(--color-charcoal-muted)',
              marginBottom: '12px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {catalogSummary}
            </div>
          )}

          {/* Delivery estimate */}
          <div style={{ fontSize: '0.74rem', color: 'var(--color-success)', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '14px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-success)' }} />
            {plant.deliveryEstimate || (isPlant ? 'Delivery tomorrow' : 'Home delivery available')}
          </div>
        </div>

        {/* Pricing & Add to Cart Bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: '12px',
          borderTop: '1px solid var(--color-border)'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
              <span style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                ₹{plant.price}
              </span>
              {plant.originalPrice && (
                <span style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-light)', textDecoration: 'line-through' }}>
                  ₹{plant.originalPrice}
                </span>
              )}
            </div>
            <span style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>
              {isPlant ? 'incl. 6" pot & soil' : catalog === 'seeds' ? 'Seed pack' : 'Pot & supply'}
            </span>
          </div>

          {qtyInCart === 0 ? (
            <button
              onClick={handleAddToCart}
              disabled={soldOut}
              className="btn btn-primary btn-sm"
              style={{
                padding: '8px 16px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.84rem',
                fontWeight: '700',
                opacity: soldOut ? 0.5 : 1,
                cursor: soldOut ? 'default' : 'pointer',
              }}
            >
              {soldOut ? 'Sold out' : <><Plus size={15} /> Add</>}
            </button>
          ) : (
            <div
              onClick={(e) => e.stopPropagation()}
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
                onClick={(e) => {
                  e.stopPropagation();
                  updateCartQty(plant.id, -1);
                }}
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
                onClick={(e) => {
                  e.stopPropagation();
                  updateCartQty(plant.id, 1);
                }}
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
          )}
        </div>

      </div>
    </div>
  );
}
