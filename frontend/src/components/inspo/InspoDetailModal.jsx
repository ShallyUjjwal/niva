import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { resolveLookbookProducts } from '../../lib/lookbooks';
import { assetUrl } from '../../lib/api';
import { 
  X, 
  Heart, 
  Bookmark, 
  ShoppingBag, 
  Sparkles, 
  MapPin, 
  Sun, 
  Ruler, 
  Layers, 
  Check, 
  Plus, 
  SlidersHorizontal 
} from 'lucide-react';

export default function InspoDetailModal() {
  const { selectedInspoModal, setSelectedInspoModal, addMultipleToCart, wishlist, toggleWishlist } = useGarden();

  // Resolve the bundle against the live catalog each time a lookbook opens:
  // only slugs with a real product row are orderable, at the LIVE price.
  // Unavailable lines are displayed struck-out and can never be added —
  // sending an unknown slug to checkout fails the entire order server-side.
  // The resolution is keyed by lookbook id; a modal rendered for a different
  // lookbook sees null (loading) instead of the previous lookbook's lines.
  const [resolution, setResolution] = useState(null);

  useEffect(() => {
    if (!selectedInspoModal) return;
    const lookbookId = selectedInspoModal.id;
    let cancelled = false;
    resolveLookbookProducts(selectedInspoModal.products)
      .then(({ available, unavailable: missing }) => {
        if (cancelled) return;
        setResolution({
          forId: lookbookId,
          items: available.map(p => ({ ...p, enabled: true })),
          unavailable: missing,
          failed: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setResolution({ forId: lookbookId, items: [], unavailable: [], failed: true });
      });
    return () => { cancelled = true; };
  }, [selectedInspoModal]);

  if (!selectedInspoModal) return null;

  const inspo = selectedInspoModal;
  const isSaved = wishlist.includes(inspo.id);

  const res = resolution && resolution.forId === inspo.id ? resolution : null;
  const productsList = res ? res.items : [];
  const unavailable = res ? res.unavailable : [];
  const resolveFailed = res ? res.failed : false;

  const activeProducts = productsList.filter(p => p.enabled);
  // Honest math: the bundle total is the sum of the catalog prices of the
  // items the customer keeps. No invented percentage discount — checkout
  // charges per-item prices, so a discounted "bundle price" would be a lie.
  const bundleSubtotal = activeProducts.reduce((sum, p) => sum + (p.price * (p.qty || 1)), 0);

  const toggleProduct = (id) => {
    setResolution(prev => (prev && prev.forId === inspo.id)
      ? { ...prev, items: prev.items.map(p => p.id === id ? { ...p, enabled: !p.enabled } : p) }
      : prev);
  };

  const handleAddAll = () => {
    if (!activeProducts.length) return;
    addMultipleToCart(activeProducts, inspo.title);
    setSelectedInspoModal(null);
  };

  return (
    <div className="modal-overlay" onClick={() => setSelectedInspoModal(null)}>
      <div 
        className="modal-content modal-content-xl" 
        onClick={(e) => e.stopPropagation()}
        style={{ padding: 0, overflow: 'hidden' }}
      >
        {/* Close Button */}
        <button
          onClick={() => setSelectedInspoModal(null)}
          style={{
            position: 'absolute',
            top: '20px',
            right: '20px',
            width: '38px',
            height: '38px',
            borderRadius: '50%',
            background: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10,
            boxShadow: 'var(--shadow-md)'
          }}
        >
          <X size={20} color="var(--color-charcoal)" />
        </button>

        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.2fr 1fr',
          minHeight: '640px',
        }} className="modal-inspo-grid">

          {/* Left: Large High-Res Image with Tagged Plant Hotspots */}
          <div style={{
            position: 'relative',
            background: '#000',
            minHeight: '400px',
            overflow: 'hidden'
          }}>
            <img
              src={assetUrl(inspo.image)}
              alt={inspo.title}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />

            {/* Overlay Badges */}
            <div style={{
              position: 'absolute',
              top: '20px',
              left: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              <span className="badge badge-glass">
                <MapPin size={12} color="var(--color-terracotta)" /> {inspo.location}
              </span>
              <span className="badge badge-forest">
                <Ruler size={12} /> {inspo.dimensions}
              </span>
            </div>

            {/* Hotspot 1 */}
            <div style={{
              position: 'absolute',
              top: '40%',
              left: '32%',
              background: 'var(--color-terracotta)',
              color: '#FFF',
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: '800',
              fontSize: '0.75rem',
              boxShadow: '0 0 0 4px rgba(255, 255, 255, 0.8)',
              animation: 'pulseGlow 2.5s infinite'
            }}>
              1
            </div>

            {/* Hotspot 2 */}
            <div style={{
              position: 'absolute',
              top: '28%',
              right: '28%',
              background: 'var(--color-terracotta)',
              color: '#FFF',
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: '800',
              fontSize: '0.75rem',
              boxShadow: '0 0 0 4px rgba(255, 255, 255, 0.8)',
              animation: 'pulseGlow 2.5s infinite'
            }}>
              2
            </div>

            <div style={{
              position: 'absolute',
              bottom: '20px',
              left: '20px',
              right: '20px',
              background: 'rgba(24, 58, 42, 0.88)',
              backdropFilter: 'blur(8px)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 16px',
              color: '#F6F2E9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.8rem'
            }}>
              <span>☀️ {inspo.sunlight}</span>
              <span>🌿 {inspo.style}</span>
            </div>
          </div>

          {/* Right: Garden Story & "Shop This Garden" Recreator (Spec #17) */}
          <div style={{
            padding: '36px 32px',
            overflowY: 'auto',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span className="badge badge-terracotta">Lookbook Story</span>
                <button
                  onClick={() => toggleWishlist(inspo.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: isSaved ? '#E63946' : 'var(--color-charcoal-muted)', fontWeight: '600' }}
                >
                  <Bookmark size={15} fill={isSaved ? '#E63946' : 'none'} />
                  {isSaved ? 'Saved to Board' : 'Save Inspiration'}
                </button>
              </div>

              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: 'var(--color-forest)', lineHeight: '1.2', marginBottom: '6px' }}>
                {inspo.title}
              </h2>
              <div style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-light)', marginBottom: '16px' }}>
                Created & styled by <strong>{inspo.creator}</strong> • {inspo.likes} plant lovers liked
              </div>

              <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal)', lineHeight: '1.55', marginBottom: '20px' }}>
                {inspo.story}
              </p>

              {/* Plants Used Tags */}
              <div style={{ marginBottom: '24px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>
                  Key Species in This Garden:
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {inspo.plantsUsed.map((p, idx) => (
                    <span key={idx} style={{ background: 'var(--color-forest-pale)', color: 'var(--color-forest)', fontSize: '0.78rem', fontWeight: '600', padding: '4px 10px', borderRadius: 'var(--radius-full)' }}>
                      🌿 {p}
                    </span>
                  ))}
                </div>
              </div>

              {/* Spec #17: "Shop This Garden" Itemized List */}
              <div style={{
                background: 'var(--bg-surface-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '20px',
                border: '1px solid var(--color-border)',
                marginBottom: '20px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                  <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-forest)' }}>
                    Recreate This Garden ({activeProducts.length} items)
                  </h4>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>
                    Uncheck to exclude
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {!resolveFailed && productsList.length === 0 && unavailable.length === 0 && (
                    <div style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', padding: '6px 2px' }}>
                      Checking which items are in stock…
                    </div>
                  )}
                  {resolveFailed && productsList.length === 0 && (
                    <div style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', padding: '6px 2px' }}>
                      The live catalog is unavailable right now, so this bundle can't be added to the cart.
                    </div>
                  )}
                  {productsList.map((prod, idx) => (
                    <label
                      key={prod.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        background: prod.enabled ? '#FFFFFF' : '#F2F2F2',
                        borderRadius: 'var(--radius-sm)',
                        border: `1px solid ${prod.enabled ? 'var(--color-border)' : 'transparent'}`,
                        cursor: 'pointer',
                        opacity: prod.enabled ? 1 : 0.6
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <input
                          type="checkbox"
                          checked={prod.enabled}
                          onChange={() => toggleProduct(prod.id)}
                          style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                        />
                        <span style={{ fontSize: '0.84rem', fontWeight: '600', color: 'var(--color-charcoal)' }}>
                          {prod.qty > 1 ? `${prod.qty}x ` : ''}{prod.name}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.88rem', fontWeight: '700', color: 'var(--color-forest)' }}>
                        ₹{prod.price * (prod.qty || 1)}
                      </span>
                    </label>
                  ))}

                  {/* Bundle lines with no product row in the catalog: shown
                      struck-out, permanently off, never addable. */}
                  {unavailable.map(prod => (
                    <div
                      key={prod.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        background: '#F2F2F2',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid transparent',
                        opacity: 0.6
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <input
                          type="checkbox"
                          checked={false}
                          disabled
                          style={{ accentColor: 'var(--color-forest)', width: '16px', height: '16px' }}
                        />
                        <span style={{ fontSize: '0.84rem', fontWeight: '600', color: 'var(--color-charcoal)', textDecoration: 'line-through' }}>
                          {prod.qty > 1 ? `${prod.qty}x ` : ''}{prod.name}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.78rem', fontWeight: '600', color: 'var(--color-charcoal-muted)' }}>
                        Not in stock
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Add All to Cart Row */}
            <div style={{
              paddingTop: '16px',
              borderTop: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px'
            }}>
              <div>
                <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', display: 'block' }}>
                  Bundle Total
                </span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                  <span style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                    ₹{bundleSubtotal.toLocaleString('en-IN')}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                    {unavailable.length > 0
                      ? `${unavailable.length} out of stock item${unavailable.length > 1 ? 's' : ''} excluded`
                      : 'Catalog prices'}
                  </span>
                </div>
              </div>

              <button
                onClick={handleAddAll}
                disabled={!activeProducts.length}
                className="btn btn-terracotta btn-lg"
                style={{
                  boxShadow: '0 6px 18px rgba(155, 94, 60, 0.35)',
                  padding: '14px 28px',
                  opacity: activeProducts.length ? 1 : 0.55,
                  cursor: activeProducts.length ? 'pointer' : 'not-allowed',
                }}
              >
                <ShoppingBag size={18} /> Add All to Cart
              </button>
            </div>

          </div>

        </div>
      </div>

      <style>{`
        @media (max-width: 860px) {
          .modal-inspo-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
