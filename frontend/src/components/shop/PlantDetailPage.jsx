import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import * as vendorsApi from '../../lib/vendorsApi';
import { isSoldOut } from '../../lib/availability';
import {
  ChevronRight, Star, Heart, ShoppingBag, ChevronDown, Store, MapPin,
  Truck, Plus, Minus, Wrench,
} from 'lucide-react';

// Plant product-detail page: contained gallery + strong info hierarchy on
// desktop, single-column swipe-friendly layout on mobile. Calm below-fold
// sections (About / Plant Care / Specifications / Vendor / Reviews). All
// functionality (cart, wishlist, buy now, reviews, installers, similar
// plants) preserved on the real backend data.

const GOLD = '#D4A373';
const HAIR = 'var(--color-border)';
const MUTED = 'var(--color-charcoal-muted)';
const INK = 'var(--color-charcoal)';
const FALLBACK_IMG = 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=1400&q=80';

// ---------- tiny shared pieces ----------

function Stars({ value, size = 12 }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2 }} aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map(n => (
        <Star key={n} size={size} fill={n <= Math.round(value) ? GOLD : 'none'} color={GOLD} />
      ))}
    </span>
  );
}

function MicroLabel({ children }) {
  return (
    <div style={{
      fontSize: '0.66rem', letterSpacing: '0.18em', textTransform: 'uppercase',
      color: MUTED, fontWeight: 600,
    }}>
      {children}
    </div>
  );
}

function SectionTitle({ children, center = false }) {
  return (
    <h2 style={{
      fontSize: '0.8rem', letterSpacing: '0.16em', textTransform: 'uppercase',
      fontWeight: 600, color: INK, margin: '0 0 18px', textAlign: center ? 'center' : 'left',
    }}>
      {children}
    </h2>
  );
}

function Accordion({ title, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ borderTop: `1px solid ${HAIR}` }}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{
          width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '16px 0', background: 'none', border: 'none', cursor: 'pointer',
          fontSize: '0.78rem', letterSpacing: '0.14em', textTransform: 'uppercase',
          fontWeight: 600, color: INK, textAlign: 'left',
        }}
      >
        {title}
        <ChevronDown size={15} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {open && <div style={{ padding: '0 0 18px', fontSize: '0.86rem', lineHeight: 1.7, color: MUTED }}>{children}</div>}
    </div>
  );
}

// ---------- review form ----------

function ReviewForm({ plantId, onPosted }) {
  const { showToast, user, setIsAuthModalOpen } = useGarden();
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <p style={{ fontSize: '0.82rem', color: MUTED }}>
        <button
          onClick={() => setIsAuthModalOpen(true)}
          style={{ background: 'none', border: 'none', color: INK, fontWeight: 700, cursor: 'pointer', fontSize: '0.82rem', padding: 0, textDecoration: 'underline' }}
        >
          Log in
        </button>{' '}to review this plant.
      </p>
    );
  }

  const submit = async () => {
    setBusy(true);
    try {
      await api.postReview({ plantId, rating: stars, comment: comment.trim() || null });
      setComment('');
      // The new review appears in the list via onPosted() — no toast needed.
      onPosted();
    } catch (err) {
      showToast('Could not post review', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ borderTop: `1px solid ${HAIR}`, paddingTop: 14, marginTop: 14 }}>
      <MicroLabel>Write a review</MicroLabel>
      <div style={{ display: 'flex', gap: 4, margin: '10px 0' }}>
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} onClick={() => setStars(n)} aria-label={`${n} star`}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
            <Star size={18} fill={n <= stars ? GOLD : 'none'} color={GOLD} />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={e => setComment(e.target.value)}
        placeholder="How is the plant doing in your home? (optional)"
        style={{
          width: '100%', minHeight: 64, padding: '10px 0', border: 'none', borderBottom: `1px solid ${HAIR}`,
          fontSize: 13.5, resize: 'none', boxSizing: 'border-box', marginBottom: 12,
          background: 'transparent', color: INK, outline: 'none', fontFamily: 'inherit',
        }}
      />
      <button
        onClick={submit}
        disabled={busy}
        style={{
          background: INK, color: '#fff', border: 'none', cursor: busy ? 'default' : 'pointer',
          padding: '11px 28px', fontSize: '0.72rem', letterSpacing: '0.16em', textTransform: 'uppercase',
          fontWeight: 600, opacity: busy ? 0.6 : 1,
        }}
      >
        {busy ? 'Posting…' : 'Post Review'}
      </button>
    </div>
  );
}

// ---------- page ----------

export default function PlantDetailPage({ plantId }) {
  const {
    setActiveTab, setSelectedVendorId, addToCart, wishlist, toggleWishlist, buyNow, setActivePlantId,
  } = useGarden();
  const [plant, setPlant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // A deep link whose slug belongs to several nurseries is not an error: the
  // API answers 409 with the listings, and the page asks which one is meant
  // instead of quietly opening an arbitrary vendor's price and stock.
  const [ambiguousListings, setAmbiguousListings] = useState(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [gallery, setGallery] = useState([]);
  const [activeImg, setActiveImg] = useState(0);
  const [qty, setQty] = useState(1);
  const [reviews, setReviews] = useState([]);
  const [similar, setSimilar] = useState([]);
  const [installers, setInstallers] = useState([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setPlant(null);
    setAmbiguousListings(null);
    setQty(1);
    setActiveImg(0);
    api.getPlant(plantId)
      .then(async (p) => {
        if (cancelled) return;
        setPlant(p);
        const imgs = (p.images || []).map(i => i.url).filter(Boolean);
        setGallery(imgs.length ? imgs : (p.image ? [p.image] : []));
        // Related data must never take the page down.
        api.getPlantReviews(p.id).then(list => { if (!cancelled) setReviews(list || []); }).catch(() => {});
        // Tiered recommendations so the section is never empty: same category
        // first, then the vendor's other plants, then top plants catalog-wide.
        (async () => {
          const collect = res => (res.plants || [])
            .filter(x => x.id !== p.id && x.name !== p.name)
            .map(r => ({
              ...r,
              ...r.attributes,
              gallery: (r.images || []).map(i => i.url).filter(Boolean),
              vendor: r.vendorName,
              vendorSlug: r.vendorSlug,
            }));
          const merge = (list, extra) => {
            for (const item of extra) {
              if (list.length >= 8) break;
              if (!list.some(x => x.id === item.id)) list.push(item);
            }
            return list;
          };
          let list = [];
          try { list = merge(list, collect(await api.browsePlants({ category: p.categorySlug || undefined, pageSize: 60 }))); } catch { }
          if (!cancelled && list.length < 4) {
            try { list = merge(list, collect(await api.browsePlants({ vendor: p.vendorSlug || undefined, pageSize: 60 }))); } catch { }
          }
          if (!cancelled && list.length < 8) {
            try { list = merge(list, collect(await api.browsePlants({ pageSize: 60 }))); } catch { }
          }
          if (!cancelled) setSimilar(list);
        })();
        if (p.vendorSlug) {
          vendorsApi.getVendorInstallers(p.vendorSlug)
            .then(list => { if (!cancelled) setInstallers(list || []); })
            .catch(() => {});
        }
      })
      .catch(err => {
        if (cancelled) return;
        if (err.code === 'AMBIGUOUS_PLANT_SLUG' && Array.isArray(err.candidates)) {
          setAmbiguousListings(err.candidates);
          return;
        }
        setLoadError(err.message || 'Could not load this plant.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [plantId, retryNonce]);

  const refreshReviews = () => {
    if (!plant) return;
    api.getPlantReviews(plant.id).then(setReviews).catch(() => {});
  };

  const openStorefront = () => {
    if (!plant?.vendorSlug) return;
    setSelectedVendorId(plant.vendorSlug);
    setActiveTab('vendor-store');
  };

  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  const handleAdd = () => {
    addToCart(plant, qty, 'plant');
  };

  const handleBuyNow = () => {
    // Auth-gated direct purchase: guests are parked at login with product +
    // quantity preserved, then returned to checkout (see GardenContext).
    buyNow(plant, qty);
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 600, margin: '90px auto', textAlign: 'center', color: MUTED }}>
        Loading plant…
      </div>
    );
  }
  if (ambiguousListings) {
    return (
      <div style={{ maxWidth: 720, margin: '90px auto', padding: '0 16px' }}>
        <h2 style={{ marginBottom: 8 }}>This plant is sold by more than one nursery</h2>
        <p style={{ color: MUTED, marginBottom: 20 }}>
          Prices, stock and delivery are per nursery, so pick the one you want to order from.
        </p>
        <div style={{ display: 'grid', gap: 12 }}>
          {ambiguousListings.map((c) => (
            <button
              key={c.id}
              className="btn btn-secondary"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, textAlign: 'left' }}
              onClick={() => setActivePlantId(c.id)}
            >
              <span>
                <strong>{c.vendorName || 'Nursery'}</strong>
                {c.vendorCity ? <span style={{ color: MUTED }}> · {c.vendorCity}</span> : null}
                <span style={{ display: 'block', color: MUTED, fontSize: 13 }}>
                  {isSoldOut(c) ? 'Out of stock' : `${c.quantity} in stock`}
                </span>
              </span>
              <span style={{ fontWeight: 600 }}>₹{Number(c.price).toLocaleString('en-IN')}</span>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 20 }}>
          <button className="btn btn-secondary" onClick={() => setActiveTab('shop')}>Back to Shop</button>
        </div>
      </div>
    );
  }
  if (loadError || !plant) {
    return (
      <div style={{ maxWidth: 600, margin: '90px auto', textAlign: 'center' }}>
        <p style={{ color: MUTED, marginBottom: 16 }}>
          {loadError || 'Plant not found — it may have been removed.'}
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => setRetryNonce(n => n + 1)}>Retry</button>
          <button className="btn btn-secondary" onClick={() => setActiveTab('shop')}>Browse Shop</button>
        </div>
      </div>
    );
  }

  const attrs = plant.attributes || {};
  // Catalog rows share one table; adapt the detail copy to the product type.
  const catalog = plant.categorySlug === 'seeds' ? 'seeds'
    : plant.categorySlug === 'pots' ? 'pots' : 'plants';
  const isPlant = catalog === 'plants';
  const catalogLabel = catalog === 'seeds' ? 'Seeds' : catalog === 'pots' ? 'Pots' : 'Plants';
  const aboutLabel = catalog === 'seeds' ? 'About this seed pack'
    : catalog === 'pots' ? 'About this pot & supply' : 'About this plant';
  const outOfStock = isSoldOut(plant);
  const lowStock = !outOfStock && plant.quantity > 0 && plant.quantity <= 5;
  const wishlisted = wishlist.includes(plant.id);
  const images = gallery.length ? gallery : [FALLBACK_IMG];
  const mainImage = images[Math.min(activeImg, images.length - 1)];

  // Plant-only care facts. Seeds/pots describe themselves through specs below
  // (light/water/difficulty are null on those rows, and "Plant Care" would be
  // the wrong heading for a planter).
  const careRows = (isPlant ? [
    { icon: 'Light', value: plant.light },
    { icon: 'Water', value: plant.water },
    { icon: 'Difficulty', value: plant.difficulty },
    { icon: 'Size', value: plant.size },
  ] : []).filter(r => r.value);

  const catalogSpecRows = catalog === 'seeds' ? [
    { label: 'Seed type', value: attrs.seedType },
    { label: 'Pack size', value: attrs.seedCount },
    { label: 'Germination', value: attrs.germinationPeriod },
    { label: 'Growing season', value: attrs.growingSeason },
    { label: 'Sunlight', value: attrs.sunlight },
    { label: 'Harvest', value: attrs.expectedHarvest },
    { label: 'Container', value: attrs.containerSuitability },
  ] : catalog === 'pots' ? [
    { label: 'Material', value: attrs.material },
    { label: 'Drainage hole', value: attrs.drainageHole ? 'Yes' : 'No' },
    { label: 'Matching saucer', value: attrs.matchingSaucer ? 'Included' : 'Not included' },
  ] : [];

  const specRows = [
    ...catalogSpecRows,
    { label: 'Botanical name', value: attrs.botanicalName },
    { label: 'Category', value: plant.categoryName || plant.category },
    { label: 'Size', value: plant.size },
    { label: 'Delivery', value: attrs.deliveryEstimate },
    { label: 'Pet safe', value: attrs.petFriendly ? 'Yes' : undefined },
    { label: 'Availability', value: outOfStock ? 'Out of stock' : plant.availability },
    { label: 'In stock', value: plant.quantity > 0 ? `${plant.quantity} units` : undefined },
  ].filter(r => r.value);

  return (
    <div style={{ background: 'var(--bg-surface)', paddingBottom: 90 }}>

      {/* ---------- breadcrumb ---------- */}
      <nav aria-label="Breadcrumb" style={{ maxWidth: 1280, margin: '0 auto', padding: '18px 24px 0' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 600 }}>
          <button onClick={() => setActiveTab('home')} style={{ color: MUTED, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', letterSpacing: 'inherit', textTransform: 'inherit' }}>Home</button>
          <ChevronRight size={11} color={MUTED} />
          <button onClick={() => setActiveTab('shop')} style={{ color: MUTED, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', letterSpacing: 'inherit', textTransform: 'inherit' }}>{catalogLabel}</button>
          <ChevronRight size={11} color={MUTED} />
          <span style={{ color: INK, maxWidth: 'min(220px, 35vw)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{plant.name}</span>
        </div>
      </nav>

      {/* ---------- gallery + info ---------- */}
      <div className="pdp-main" style={{ maxWidth: 1280, margin: '18px auto 0', padding: '0 24px' }}>

        {/* LEFT — contained gallery: main image + thumbnail strip */}
        <div style={{ maxWidth: 620 }}>
          <img
            key={mainImage}
            src={api.assetUrl(mainImage)}
            alt={plant.name}
            style={{
              width: '100%', display: 'block', objectFit: 'cover',
              minHeight: 380, maxHeight: 560, borderRadius: 14,
              background: 'var(--bg-surface-subtle)',
            }}
          />
          {images.length > 1 && (
            <div className="pdp-thumbs" role="tablist" aria-label="Product images">
              {images.map((url, i) => (
                <button
                  key={i}
                  role="tab"
                  aria-selected={i === activeImg}
                  className={`pdp-thumb${i === activeImg ? ' active' : ''}`}
                  onClick={() => setActiveImg(i)}
                  aria-label={`View image ${i + 1}`}
                >
                  <img src={api.assetUrl(url)} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT — purchase information */}
        <div className="pdp-sticky">
          <h1 style={{
            fontFamily: 'var(--font-sans)', fontSize: '1.6rem', fontWeight: 600,
            letterSpacing: '0.01em', color: INK, margin: '0 0 6px', lineHeight: 1.2,
          }}>
            {plant.name}
          </h1>

          <a
            href="#reviews"
            onClick={(e) => { e.preventDefault(); scrollTo('reviews'); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, textDecoration: 'none', margin: '0 0 14px', cursor: 'pointer' }}
          >
            <Stars value={plant.rating} />
            <span style={{ fontSize: '0.75rem', color: MUTED }}>
              {Number(plant.rating).toFixed(1)} ({plant.reviewsCount})
            </span>
          </a>

          {/* price */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span style={{ fontSize: '1.5rem', fontWeight: 700, color: INK }}>₹{plant.price}</span>
            {plant.compareAtPrice && plant.compareAtPrice > plant.price && (
              <span style={{ fontSize: '0.95rem', color: MUTED, textDecoration: 'line-through' }}>
                ₹{plant.compareAtPrice}
              </span>
            )}
          </div>
          <p style={{ fontSize: '0.72rem', color: MUTED, margin: '2px 0 14px' }}>
            inclusive of all taxes
          </p>

          {/* availability — real backend data */}
          <p style={{
            fontSize: '0.8rem', fontWeight: 600, margin: '0 0 16px',
            display: 'flex', gap: 7, alignItems: 'center', color: outOfStock ? '#B3402A' : '#2F6B3C',
          }}>
            <span style={{
              width: 7, height: 7, borderRadius: '50%',
              background: outOfStock ? '#B3402A' : '#2F6B3C', flexShrink: 0,
            }} />
            {outOfStock ? 'Out of stock' : (plant.availability || 'Available')}
          </p>

          {/* short description */}
          {plant.description && (
            <>
              <p style={{
                fontSize: '0.88rem', lineHeight: 1.65, color: INK, margin: '0 0 8px',
                display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
              }}>
                {plant.description}
              </p>
              <button
                onClick={() => scrollTo('about')}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700, color: INK, textDecoration: 'underline', textUnderlineOffset: 3, marginBottom: 18 }}
              >
                More details
              </button>
            </>
          )}

          {/* vendor */}
          <div style={{ borderTop: `1px solid ${HAIR}`, borderBottom: `1px solid ${HAIR}`, padding: '12px 0', margin: '0 0 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <MicroLabel>Sold by</MicroLabel>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: INK, marginTop: 3 }}>{plant.vendorName}</div>
            </div>
            <button
              onClick={openStorefront}
              style={{
                background: 'none', border: `1px solid ${INK}`, color: INK, cursor: 'pointer',
                padding: '8px 14px', fontSize: '0.66rem', letterSpacing: '0.14em',
                textTransform: 'uppercase', fontWeight: 600, flexShrink: 0,
              }}
            >
              View Store
            </button>
          </div>

          {/* quantity + primary action */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
            <div style={{ display: 'flex', alignItems: 'center', border: `1px solid ${HAIR}`, flexShrink: 0 }}>
              <button onClick={() => setQty(q => Math.max(1, q - 1))} aria-label="Decrease quantity"
                style={{ width: 38, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Minus size={13} />
              </button>
              <span style={{ width: 30, textAlign: 'center', fontSize: '0.9rem', fontWeight: 600 }}>{qty}</span>
              <button
                onClick={() => setQty(q => Math.min(Math.max(1, plant.quantity || 99), q + 1))}
                aria-label="Increase quantity" disabled={outOfStock || qty >= (plant.quantity || 99)}
                style={{ width: 38, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: outOfStock || qty >= (plant.quantity || 99) ? 0.35 : 1 }}>
                <Plus size={13} />
              </button>
            </div>
            <button
              disabled={outOfStock}
              onClick={handleAdd}
              style={{
                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
                background: INK, color: '#fff', border: 'none', cursor: outOfStock ? 'default' : 'pointer',
                padding: '15px 10px', fontSize: '0.72rem', letterSpacing: '0.16em',
                textTransform: 'uppercase', fontWeight: 600, opacity: outOfStock ? 0.45 : 1,
                transition: 'opacity 0.2s',
              }}
            >
              <ShoppingBag size={14} /> {outOfStock ? 'Sold Out' : 'Add to Cart'}
            </button>
            <button
              onClick={() => toggleWishlist(plant.id)}
              aria-label="Toggle wishlist"
              style={{
                width: 46, flexShrink: 0, border: `1px solid ${HAIR}`, background: 'none', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Heart size={16} fill={wishlisted ? '#C62828' : 'none'} color={wishlisted ? '#C62828' : INK} />
            </button>
          </div>

          {/* buy now — existing checkout flow */}
          {!outOfStock && (
            <button
              onClick={handleBuyNow}
              style={{
                width: '100%', marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
                background: 'var(--color-forest)', color: '#fff', border: 'none', cursor: 'pointer',
                padding: '14px 10px', fontSize: '0.72rem', letterSpacing: '0.16em',
                textTransform: 'uppercase', fontWeight: 700,
              }}
            >
              Buy Now · ₹{plant.price * qty}
            </button>
          )}

          {lowStock && (
            <p style={{ fontSize: '0.74rem', color: '#8C561B', margin: '12px 0 0' }}>
              Only {plant.quantity} left in stock — order soon.
            </p>
          )}
        </div>
      </div>

      {/* ---------- below the fold: calm information sections ---------- */}
      <div style={{ maxWidth: 1100, margin: '64px auto 0', padding: '0 24px' }}>

        {/* about */}
        <div id="about" style={{ maxWidth: 720 }}>
          <SectionTitle>{aboutLabel}</SectionTitle>
          {attrs.botanicalName && (
            <p style={{ fontStyle: 'italic', color: MUTED, fontSize: '0.9rem', margin: '0 0 10px' }}>
              {attrs.botanicalName}
            </p>
          )}
          {plant.description && (
            <p style={{ fontSize: '0.92rem', lineHeight: 1.75, color: INK, margin: 0 }}>
              {plant.description}
            </p>
          )}
          {(attrs.badges || []).length > 0 && (
            <p style={{ fontSize: '0.8rem', color: MUTED, margin: '14px 0 0' }}>
              {attrs.badges.join(' · ')}
            </p>
          )}
        </div>

        {/* plant care */}
        {careRows.length > 0 && (
          <div style={{ marginTop: 44, maxWidth: 720 }}>
            <Accordion title="Plant Care" defaultOpen>
              {careRows.map(r => (
                <div key={r.icon} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                  <span style={{ color: MUTED }}>{r.icon}</span>
                  <span style={{ color: INK, fontWeight: 500 }}>{r.value}</span>
                </div>
              ))}
            </Accordion>
          </div>
        )}

        {/* specifications */}
        {specRows.length > 0 && (
          <div style={{ marginTop: 44, maxWidth: 720 }}>
            <SectionTitle>Specifications</SectionTitle>
            <div style={{ borderTop: `1px solid ${HAIR}` }}>
              {specRows.map(r => (
                <div key={r.label} style={{
                  display: 'flex', justifyContent: 'space-between', gap: 20,
                  padding: '10px 0', borderBottom: `1px solid ${HAIR}`, fontSize: '0.86rem',
                }}>
                  <span style={{ color: MUTED }}>{r.label}</span>
                  <span style={{ color: INK, fontWeight: 500, textAlign: 'right' }}>{r.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* vendor information */}
        <div style={{ marginTop: 44, maxWidth: 720 }}>
          <SectionTitle>About the nursery</SectionTitle>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 28px', alignItems: 'center', fontSize: '0.88rem', color: INK }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
              <Store size={14} /> {plant.vendorName}
            </span>
            {plant.vendorRating > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Stars value={plant.vendorRating} size={11} />
                <span style={{ fontSize: '0.76rem', color: MUTED }}>{Number(plant.vendorRating).toFixed(1)}</span>
              </span>
            )}
            {plant.vendorArea && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: MUTED }}><MapPin size={12} /> {plant.vendorArea}</span>}
            {plant.vendorDeliveryAvailable && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: MUTED }}><Truck size={12} /> Home delivery</span>}
            {plant.vendorPickupAvailable && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: MUTED }}><Store size={12} /> Store pickup</span>}
          </div>
          <button
            onClick={openStorefront}
            style={{
              marginTop: 14, background: 'none', border: `1px solid ${INK}`, color: INK,
              cursor: 'pointer', padding: '9px 18px', fontSize: '0.68rem',
              letterSpacing: '0.16em', textTransform: 'uppercase', fontWeight: 600,
            }}
          >
            Visit {plant.vendorName}
          </button>
        </div>

        {/* services — installation staff from this vendor (when available),
            plus a link into the existing gardener/maintenance booking flow.
            Reuses the existing vendor_installers + services system rather
            than a separate page. */}
        <div style={{ marginTop: 44, maxWidth: 720 }}>
          <Accordion title="Services" defaultOpen={installers.length > 0}>
            {installers.length > 0 && (
              <>
                <p style={{ margin: '0 0 10px', fontSize: '0.8rem' }}>
                  Certified setup staff from {plant.vendorName}.
                </p>
                {installers.map(inst => (
                  <div key={inst.id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    gap: 10, padding: '9px 0', borderTop: `1px solid ${HAIR}`,
                  }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem', color: INK }}>{inst.name}</div>
                      <div style={{ fontSize: '0.74rem', color: MUTED }}>
                        {inst.experienceYears}+ yrs{inst.specialities?.length ? ` · ${inst.specialities.join(', ')}` : ''}
                      </div>
                    </div>
                    {inst.phone && (
                      <a
                        href={`tel:${inst.phone}`}
                        style={{
                          background: 'none', border: `1px solid ${INK}`, color: INK, textDecoration: 'none',
                          padding: '6px 14px', fontSize: '0.66rem', letterSpacing: '0.14em',
                          textTransform: 'uppercase', fontWeight: 600,
                        }}
                      >
                        Call
                      </a>
                    )}
                  </div>
                ))}
              </>
            )}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
              padding: '9px 0', borderTop: installers.length > 0 ? `1px solid ${HAIR}` : 'none',
            }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.84rem', color: INK }}>Gardener & Maintenance</div>
                <div style={{ fontSize: '0.74rem', color: MUTED }}>
                  Book planting, pruning or ongoing care for your home.
                </div>
              </div>
              <button
                onClick={() => setActiveTab('services')}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: 'none', border: `1px solid ${INK}`, color: INK, cursor: 'pointer',
                  padding: '6px 14px', fontSize: '0.66rem', letterSpacing: '0.14em',
                  textTransform: 'uppercase', fontWeight: 600, flexShrink: 0,
                }}
              >
                <Wrench size={12} /> Book
              </button>
            </div>
          </Accordion>
        </div>
      </div>

      {/* ---------- reviews ---------- */}
      <div id="reviews" style={{ maxWidth: 760, margin: '64px auto 0', padding: '0 24px' }}>
        <SectionTitle center>Reviews ({reviews.length})</SectionTitle>
        <p style={{ textAlign: 'center', fontSize: '0.8rem', color: MUTED, margin: '0 0 26px' }}>
          {reviews.length === 0
            ? 'No reviews yet — be the first to share how this plant is doing.'
            : `${Number(plant.rating).toFixed(1)} out of 5 from ${reviews.length} plant parent${reviews.length === 1 ? '' : 's'}.`}
        </p>

        <ReviewForm plantId={plant.id} onPosted={refreshReviews} />

        {reviews.map(r => (
          <div key={r.id} style={{ borderTop: `1px solid ${HAIR}`, paddingTop: 16, marginTop: 16 }}>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center', marginBottom: 6 }}>
              <Stars value={r.rating} size={11} />
              <span style={{ fontSize: '0.72rem', color: MUTED, marginLeft: 6, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {r.customerName || 'Customer'} · {new Date(r.createdAt).toLocaleDateString('en-IN')}
              </span>
            </div>
            {r.comment && <p style={{ fontSize: '0.88rem', margin: 0, color: INK, lineHeight: 1.6 }}>{r.comment}</p>}
            {r.vendorReply && (
              <p style={{ fontSize: '0.8rem', color: INK, margin: '10px 0 0', borderLeft: `2px solid ${INK}`, paddingLeft: 12 }}>
                <strong style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Store reply</strong><br />
                {r.vendorReply}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* ---------- you may also like — one-line horizontal scroll ---------- */}
      {similar.length > 0 && (
        <div style={{ maxWidth: 1280, margin: '72px auto 0', padding: '0 24px' }}>
          <SectionTitle>You May Also Like</SectionTitle>
          <div className="pdp-recs">
            {similar.map(sp => (
              <button
                key={sp.id}
                className="pdp-rec-card"
                onClick={() => { window.location.hash = `#/plants/${sp.id}`; window.scrollTo(0, 0); }}
                style={{ cursor: 'pointer', textAlign: 'left', background: 'none', border: 'none', padding: 0 }}
              >
                <img
                  src={api.assetUrl(sp.gallery[0] || sp.image)}
                  alt={sp.name}
                  style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', display: 'block', borderRadius: 12, background: 'var(--bg-surface-subtle)' }}
                />
                <div style={{ paddingTop: 10 }}>
                  <div style={{ fontSize: '0.78rem', color: INK, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sp.name}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: INK }}>₹{sp.price}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.7rem', color: MUTED }}>
                      <Star size={9} fill={GOLD} color={GOLD} /> {Number(sp.rating).toFixed(1)}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
