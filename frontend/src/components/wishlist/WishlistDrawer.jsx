import React, { useMemo, useEffect, useRef, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import {
  PLANTS_DATA,
  SEEDS_DATA,
  GARDEN_INSPO_LOOKBOOKS,
  POTS_AND_SUPPLIES
} from '../../data/mockData';
import {
  X,
  Heart,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Sparkles,
  Check
} from 'lucide-react';

export default function WishlistDrawer() {
  const {
    isWishlistOpen,
    setIsWishlistOpen,
    wishlist,
    toggleWishlist,
    clearWishlist,
    cart,
    addToCart,
    updateCartQty,
    addMultipleToCart,
    setSelectedPlantModal,
    setSelectedInspoModal,
    setActiveTab,
    user
  } = useGarden();

  // ---------------------------------------------------------------
  // Data source of truth:
  // - Logged-in: the server wishlist (GET /api/account/wishlist) returns
  //   FULL joined rows (name/price/image/vendor) for every wishlisted
  //   plant — no catalog paging limits, no ID re-resolution.
  // - Guest: local wishlist ids resolved against the static catalog.
  // Both desktop and mobile render from this same resolved list.
  // ---------------------------------------------------------------
  const [serverItems, setServerItems] = useState(null); // null = not loaded / guest
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isWishlistOpen || !user) { setServerItems(null); setLoadFailed(false); return; }
    let cancelled = false;
    setLoadFailed(false);
    api.getWishlist()
      .then(items => { if (!cancelled) setServerItems(items || []); })
      .catch(() => { if (!cancelled) { setServerItems([]); setLoadFailed(true); } });
    return () => { cancelled = true; };
  }, [isWishlistOpen, user, wishlist]);

  // Guest path: resolve local ids against the static catalog (legacy ids)…
  // …and against the LIVE catalog for every id the static arrays don't know.
  // All three shop catalogs (Plants, Seeds, Pots) are PostgreSQL rows now, so
  // a guest's wishlisted id is a UUID: without this lookup the navbar badge
  // counts an item the drawer then shows as missing ("0 items saved").
  // `null` is cached for ids that no longer resolve, so a removed product
  // never triggers a refetch loop.
  const [remoteGuest, setRemoteGuest] = useState({});
  const resolvingRef = useRef(new Set());

  useEffect(() => {
    if (user) return;
    const isStatic = (id) =>
      PLANTS_DATA.some(p => p.id === id) ||
      SEEDS_DATA.some(s => s.id === id) ||
      POTS_AND_SUPPLIES.some(p => p.id === id) ||
      GARDEN_INSPO_LOOKBOOKS.some(i => i.id === id);
    const pending = wishlist.filter(id =>
      !isStatic(id) && !(id in remoteGuest) && !resolvingRef.current.has(id));
    if (!pending.length) return;

    // No cancellation guard: in dev StrictMode the effect runs twice, and
    // discarding the first result would leave the id stuck in resolvingRef
    // with nothing cached — the item then stays invisible forever. The
    // response is still valid after a re-run, so cache it unconditionally
    // (setState after unmount is a no-op in React 18).
    for (const id of pending) resolvingRef.current.add(id);
    (async () => {
      const rows = await Promise.all(pending.map(async (id) => {
        try {
          const p = await api.getPlant(id);
          return [id, {
            id: p.id,
            name: p.name,
            price: p.price,
            originalPrice: p.compareAtPrice || null,
            image: p.image,
            vendorName: p.vendorName,
            availability: p.availability,
            _type: 'plant',
          }];
        } catch {
          return [id, null]; // deleted/unknown row — hide it, never crash
        }
      }));
      for (const id of pending) resolvingRef.current.delete(id);
      setRemoteGuest(prev => {
        const next = { ...prev };
        for (const [id, row] of rows) next[id] = row;
        return next;
      });
    })();
  }, [wishlist, user, remoteGuest]);

  const guestItems = useMemo(() => {
    if (user) return [];
    return wishlist.map(id => {
      const plant = PLANTS_DATA.find(p => p.id === id);
      if (plant) return { ...plant, _type: 'plant' };
      const seed = SEEDS_DATA.find(s => s.id === id);
      if (seed) return { ...seed, _type: 'seed' };
      const inspo = GARDEN_INSPO_LOOKBOOKS.find(i => i.id === id);
      if (inspo) return { ...inspo, _type: 'inspo' };
      const pot = POTS_AND_SUPPLIES.find(p => p.id === id);
      if (pot) return { ...pot, _type: 'pot' };
      // Real catalog row (Plants / Seeds / Pots) fetched from the API above.
      if (remoteGuest[id]) return remoteGuest[id];
      return null;
    }).filter(Boolean);
  }, [wishlist, user, remoteGuest]);

  // Unified resolved items — recomputed whenever either source changes
  // (no stale-memo dependency gap: serverItems is a real dependency).
  const resolvedItems = useMemo(() => {
    if (user) {
      return (serverItems || []).map(p => ({
        id: p.id,
        name: p.name,
        price: p.price,
        originalPrice: p.compareAtPrice || null,
        image: p.image,
        vendorName: p.vendorName,
        availability: p.availability,
        botanicalName: p.vendorName ? `at ${p.vendorName}` : 'Houseplant',
        _type: 'plant',
      }));
    }
    return guestItems;
  }, [user, serverItems, guestItems]);

  const totalValue = useMemo(() => {
    return resolvedItems.reduce((acc, item) => {
      return acc + (item.price || 0);
    }, 0);
  }, [resolvedItems]);

  if (!isWishlistOpen) return null;

  const loading = user && serverItems === null;

  // Handle Add All Wishlist to Cart
  const handleAddAllToCart = () => {
    if (resolvedItems.length === 0) return;

    resolvedItems.forEach(item => {
      if (item._type === 'inspo') {
        item.products?.forEach(p => {
          addToCart(p, p.qty || 1, 'plant', { silent: true });
        });
      } else {
        addToCart(item, 1, item._type, { silent: true });
      }
    });

    // Silent transfer: the cart badge reflects the new count and the drawer
    // closes. No toast, no confetti, no auto-opened cart.
    setIsWishlistOpen(false);
  };

  return (
    <>
      {/* Backdrop Overlay */}
      <div className="drawer-overlay" onClick={() => setIsWishlistOpen(false)} />

      {/* Slide-in Drawer Container */}
      <div className="drawer-container">

        {/* Drawer Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-surface)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              background: 'var(--color-terracotta-pale)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Heart size={16} color="var(--color-terracotta)" fill="var(--color-terracotta)" />
            </div>
            <div>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', lineHeight: 1, margin: 0 }}>
                My Saved Wishlist
              </h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>
                {loading ? 'Loading…' : `${resolvedItems.length} ${resolvedItems.length === 1 ? 'item' : 'items'} saved`}
              </span>
            </div>
          </div>

          <button
            onClick={() => setIsWishlistOpen(false)}
            aria-label="Close wishlist"
            style={{
              padding: '6px',
              borderRadius: '50%',
              background: 'var(--bg-surface-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={18} color="var(--color-charcoal-light)" />
          </button>
        </div>

        {/* Subheader Banner if items exist */}
        {resolvedItems.length > 0 && (
          <div style={{
            background: 'var(--color-terracotta-pale)',
            padding: '10px 24px',
            borderBottom: '1px solid rgba(155, 94, 60, 0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.8rem'
          }}>
            <span style={{ color: 'var(--color-terracotta-dark)', fontWeight: '600' }}>
              Total Vault Value: <strong>₹{totalValue.toLocaleString('en-IN')}</strong>
            </span>
            <button
              onClick={handleAddAllToCart}
              style={{
                color: 'var(--color-terracotta)',
                fontWeight: '700',
                textDecoration: 'underline',
                cursor: 'pointer',
                background: 'none',
                border: 'none'
              }}
            >
              Add All to Cart →
            </button>
          </div>
        )}

        {/* Wishlist Items List */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          {loading ? (
            /* Loading state */
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              paddingTop: '8px'
            }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{
                  display: 'flex',
                  gap: '14px',
                  padding: '12px',
                  background: 'var(--bg-surface-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-border)'
                }}>
                  <div style={{ width: '74px', height: '74px', borderRadius: 'var(--radius-md)', background: 'var(--color-terracotta-pale)', flexShrink: 0, opacity: 0.6 }} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px' }}>
                    <div style={{ height: '12px', width: '60%', borderRadius: 4, background: 'var(--color-terracotta-pale)', opacity: 0.6 }} />
                    <div style={{ height: '10px', width: '35%', borderRadius: 4, background: 'var(--color-terracotta-pale)', opacity: 0.6 }} />
                  </div>
                </div>
              ))}
            </div>
          ) : resolvedItems.length > 0 ? (
            resolvedItems.map(item => {
              const inCart = cart.find(c => c.id === item.id);
              const qtyInCart = inCart ? inCart.qty : 0;

              return (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    gap: '14px',
                    padding: '12px',
                    background: 'var(--bg-surface-subtle)',
                    borderRadius: 'var(--radius-lg)',
                    border: '1px solid var(--color-border)',
                    position: 'relative',
                    transition: 'all 0.2s ease'
                  }}
                >
                  {/* Item Image */}
                  <div
                    onClick={() => {
                      if (item._type === 'plant' && !user) setSelectedPlantModal(item);
                      if (item._type === 'inspo') setSelectedInspoModal(item);
                    }}
                    style={{
                      width: '74px',
                      height: '74px',
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                      flexShrink: 0,
                      cursor: (item._type === 'inspo' || (item._type === 'plant' && !user)) ? 'pointer' : 'default',
                      background: '#FFF'
                    }}
                  >
                    <img
                      src={api.assetUrl(item.image)}
                      alt={item.name || item.title}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>

                  {/* Item Details */}
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                        <h4 style={{
                          fontSize: '0.92rem',
                          fontWeight: '700',
                          color: 'var(--color-forest)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          margin: 0,
                          cursor: 'default'
                        }}>
                          {item.name || item.title}
                        </h4>

                        {/* Remove from Wishlist */}
                        <button
                          onClick={() => toggleWishlist(item.id)}
                          aria-label="Remove from wishlist"
                          style={{ color: '#C0392B', padding: '2px', flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer' }}
                          title="Remove from wishlist"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                        {item._type === 'plant' && (item.vendorName ? `at ${item.vendorName}` : (item.botanicalName || 'Houseplant'))}
                        {item._type === 'seed' && (item.seedCount || 'Balcony Seeds')}
                        {item._type === 'inspo' && `${item.dimensions || 'Garden Room'}`}
                        {item._type === 'pot' && (item.material || 'Planter')}
                      </div>
                    </div>

                    {/* Price & Quick Add */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                        <span style={{ fontWeight: '800', fontSize: '0.98rem', color: 'var(--color-forest)' }}>
                          ₹{item.price || item.discountedBundlePrice}
                        </span>
                        {(item.originalPrice || item.totalBundlePrice) && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-light)', textDecoration: 'line-through' }}>
                            ₹{item.originalPrice || item.totalBundlePrice}
                          </span>
                        )}
                      </div>

                      {qtyInCart > 0 ? (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          background: 'var(--color-forest)',
                          color: '#FFF',
                          borderRadius: 'var(--radius-full)',
                          padding: '2px 6px',
                          gap: '6px'
                        }}>
                          <button onClick={() => updateCartQty(item.id, -1)} style={{ color: '#FFF', padding: '1px', background: 'none', border: 'none', cursor: 'pointer' }} aria-label="Decrease quantity">
                            <Minus size={11} />
                          </button>
                          <span style={{ fontSize: '0.76rem', fontWeight: '700' }}>{qtyInCart} in Cart</span>
                          <button onClick={() => updateCartQty(item.id, 1)} style={{ color: '#FFF', padding: '1px', background: 'none', border: 'none', cursor: 'pointer' }} aria-label="Increase quantity">
                            <Plus size={11} />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            if (item._type === 'inspo') {
                              addMultipleToCart(item.products, item.title);
                            } else {
                              addToCart(item, 1, item._type);
                            }
                          }}
                          className="btn btn-secondary btn-sm"
                          style={{
                            padding: '4px 10px',
                            fontSize: '0.76rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <ShoppingBag size={12} /> Add to Cart
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            /* Empty State */
            <div style={{
              textAlign: 'center',
              padding: '60px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%'
            }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'var(--color-terracotta-pale)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px'
              }}>
                <Heart size={28} color="var(--color-terracotta)" />
              </div>

              <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: 'var(--color-forest)', marginBottom: '6px' }}>
                {loadFailed ? 'Could not load your wishlist' : 'Your Wishlist is Empty'}
              </h4>

              <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)', maxWidth: '280px', marginBottom: '24px', lineHeight: 1.5 }}>
                {loadFailed
                  ? 'Something went wrong fetching your saved plants. Please try again.'
                  : 'Tap the ❤️ on any plant, seed, or garden lookbook to save it to your wishlist for later.'}
              </p>

              {loadFailed && (
                <button
                  onClick={() => setServerItems(null)}
                  className="btn btn-secondary"
                  style={{ padding: '10px 20px', fontSize: '0.86rem', marginBottom: '10px' }}
                >
                  Retry
                </button>
              )}

              <button
                onClick={() => {
                  setIsWishlistOpen(false);
                  setActiveTab('shop');
                }}
                className="btn btn-primary"
                style={{ padding: '10px 20px', fontSize: '0.86rem' }}
              >
                Browse Plants in Shop
              </button>
            </div>
          )}
        </div>

        {/* Drawer Bottom Actions */}
        {resolvedItems.length > 0 && (
          <div style={{
            padding: '20px 24px',
            borderTop: '1px solid var(--color-border)',
            background: 'var(--bg-surface)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <span style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
                Total Items ({resolvedItems.length})
              </span>
              <span style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                ₹{totalValue.toLocaleString('en-IN')}
              </span>
            </div>

            <button
              onClick={handleAddAllToCart}
              className="btn btn-primary btn-lg"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '14px',
                marginBottom: '8px',
                boxShadow: '0 4px 14px rgba(24, 58, 42, 0.25)'
              }}
            >
              <ShoppingBag size={18} /> Move All to Cart
            </button>

            <button
              onClick={() => {
                if (clearWishlist) clearWishlist();
              }}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                color: 'var(--color-charcoal-light)',
                fontSize: '0.78rem',
                padding: '6px',
                cursor: 'pointer',
                textAlign: 'center'
              }}
            >
              Clear all items
            </button>
          </div>
        )}

      </div>
    </>
  );
}
