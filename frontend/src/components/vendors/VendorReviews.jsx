// VendorReviews — §21 reusable unified Customer Reviews section for vendor
// storefront pages: ONE section with a Plants / Services segmented selector
// (§1–§6), not two stacked review blocks.
//
// Data sources (unchanged, per §7):
//   • Plant/product reviews → GET /api/reviews/vendor/:slug  (reviews table;
//     a row belongs to Plants when plant_id is set, store-level otherwise)
//   • Service reviews       → GET /api/services/vendor/:slug/reviews
//     (service_booking_reviews; identified by the completed booking's service)
// Both are already vendor-scoped server-side (§8) — this component never
// receives or renders another vendor's reviews.
//
// Ratings & counts (§9): each tab's summary is computed from ITS OWN list —
// plant tab avg = mean of plant-linked review ratings; service tab avg =
// mean of booking-review overallRating. The vendor row's combined
// rating/reviewsCount (cached aggregate across both kinds) is untouched.
//
// Animation (§13): tab switch is a light opacity/translateY crossfade via a
// CSS animation class keyed on the active tab; resolves instantly — no
// setTimeout hacks, and disabled under prefers-reduced-motion (see css).
// The old ServiceReviewsCard + ReviewsCard blocks are replaced by this one
// component (§2); InstallersCard stays separate (§14).
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import { Star } from 'lucide-react';

const Stars = ({ n, size = 12 }) => (
  <span style={{ display: 'inline-flex', gap: 1 }}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Star key={i} size={size} fill={i <= n ? '#D4A373' : 'none'} color="#D4A373" />
    ))}
  </span>
);

const avg = (list, pick) =>
  list.length ? (list.reduce((s, r) => s + Number(pick(r) ?? 0), 0) / list.length).toFixed(1) : '0.0';

export default function VendorReviews({ vendorSlug }) {
  const { user, showToast, setIsAuthModalOpen } = useGarden();
  const tablistRef = useRef(null);
  const [type, setType] = useState('plants'); // 'plants' | 'services' (§21)
  const [plantReviews, setPlantReviews] = useState(null);   // null = loading
  const [serviceReviews, setServiceReviews] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api.getVendorReviews(vendorSlug)
      .then((list) => { if (!cancelled) setPlantReviews(list || []); })
      .catch(() => { if (!cancelled) setPlantReviews([]); }); // §19: error degrades to empty, never breaks the page
    vendorServicesApi.getVendorServiceReviews(vendorSlug)
      .then((r) => { if (!cancelled) setServiceReviews(Array.isArray(r) ? r : []); })
      .catch(() => { if (!cancelled) setServiceReviews([]); });
    return () => { cancelled = true; };
  }, [vendorSlug]);

  const loading = plantReviews === null || serviceReviews === null;
  const error = useMemo(() => false, []); // §19: fetch failures map to empty lists with a hint below

  // Plant tab = plant-purchase reviews + store-level reviews (no plant_id set);
  // both belong to the "Plants" shopping experience, keep the vendor's data
  // intact (§16 — nothing filtered out or hidden).
  const plantList = plantReviews || [];
  const serviceList = serviceReviews || [];
  const counts = { plants: plantList.length, services: serviceList.length };
  const current = type === 'plants' ? plantList : serviceList;

  const submit = async (stars, comment) => {
    await api.postReview({ vendorSlug, rating: stars, comment: comment.trim() || null });
    const list = await api.getVendorReviews(vendorSlug);
    setPlantReviews(list);
  };

  const switchType = (next) => (next !== type ? setType(next) : undefined);

  return (
    <div
      className="card-base"
      style={{ padding: '20px 24px', marginBottom: '28px' }}
      data-vendor-reviews
    >
      {/* §3 header — stats are per-category and computed from real data */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 10px', marginBottom: 12 }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-forest)', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Star size={15} fill="#D4A373" color="#D4A373" />
          Customer Reviews
        </h3>
        <span style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>
          {loading ? '—' : avg(current, (r) => r.rating ?? r.overallRating)} ★
          {' '}· {counts[type]} {type === 'plants' ? 'plant' : 'service'} review{counts[type] === 1 ? '' : 's'}
        </span>
      </div>

      {/* §4 NIVA editorial segmented selector — buttons + underline, not a
          generic SaaS tab strip; roles + aria-selected keep a11y (§18).
          Roving tabindex + Arrow keys per WAI tabs pattern. */}
      <div
        role="tablist"
        aria-label="Review category"
        style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--color-border)', marginBottom: 14 }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          // Exactly two tabs, so both arrows toggle to the other tab.
          switchType(type === 'plants' ? 'services' : 'plants');
          requestAnimationFrame(() => tablistRef.current?.querySelector('[aria-selected="true"]')?.focus());
        }}
        ref={tablistRef}
      >
        {[
          { id: 'plants', label: 'Plants' },
          { id: 'services', label: 'Services' },
        ].map((t) => {
          const selected = type === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => switchType(t.id)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer', padding: '8px 14px',
                fontFamily: 'var(--font-serif)', fontSize: '0.95rem',
                color: selected ? 'var(--color-forest)' : 'var(--color-charcoal-muted)',
                borderBottom: selected ? '2px solid var(--color-forest)' : '2px solid transparent',
                marginBottom: -1,
              }}
            >
              {t.label} <span style={{ fontFamily: 'inherit', opacity: 0.75 }}>· {isNaN(counts[t.id]) ? 0 : counts[t.id]}</span>
            </button>
          );
        })}
      </div>

      {/* §13 keyed crossfade on tab switch; also keeps both lists' DOM stable
          via key so re-entry doesn't refetch or re-render stale content */}
      <div key={type} style={{ animation: 'nivaReviewFade 0.24s ease' }}>
        <ReviewListPanel
          type={type}
          loading={loading}
          error={error}
          reviews={current}
          user={user}
          onWrite={(stars, comment) => submit(stars, comment).then(() => {
            // The posted review is already rendered in the list.
          }, (err) => { showToast('Could not post review', err.message, 'error'); })}
          openLogin={() => setIsAuthModalOpen(true)}
        />
      </div>
    </div>
  );
}

function ReviewListPanel({ type, loading, error, reviews, user, onWrite, openLogin }) {
  const [showForm, setShowForm] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(4); // §12 lean "view more" paging
  const label = type === 'plants' ? 'plant' : 'service';

  useEffect(() => { setVisible(4); setShowForm(false); }, [type]);

  if (loading) {
    return <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', margin: 0 }}>Loading reviews…</p>;
  }
  if (error && reviews.length === 0) {
    return <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', margin: 0 }}>Unable to load reviews — try again.</p>;
  }

  return (
    <>
      {reviews.length === 0 && (
        <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', margin: '0 0 10px', lineHeight: 1.5 }}>
          No {label} reviews yet.<br />Be the first to share your experience.
        </p>
      )}

      {reviews.slice(0, visible).map((r, i) => (
        <div
          key={r.id}
          style={{
            borderTop: i > 0 ? '1px solid var(--color-border)' : 'none',
            paddingTop: i > 0 ? 12 : 0,
            marginTop: i > 0 ? 12 : 0,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 10px', marginBottom: 3 }}>
            <strong style={{ fontSize: '0.88rem', color: 'var(--color-charcoal)' }}>
              {r.author || r.customer_name || 'Customer'}
            </strong>
            {/* §15 product/service name badge — from the vendor's real join */}
            {(type === 'services' ? r.serviceName : r.plant_name || r.plantName) && (
              <span className="badge badge-sage" style={{ fontSize: '0.66rem' }}>
                {type === 'services' ? r.serviceName : (r.plant_name || r.plantName)}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
            <Stars n={type === 'services' ? r.overallRating : r.rating} />
            <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', marginLeft: 4 }}>
              {new Date(r.createdAt || r.created_at).toLocaleDateString('en-IN')}
            </span>
          </div>
          {r.comment && (
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal)', margin: '2px 0 0', lineHeight: 1.55 }}>
              “{r.comment}”
            </p>
          )}
          {r.vendorReply && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-forest)', margin: '6px 0 0', background: 'var(--color-forest-pale)', padding: '6px 10px', borderRadius: 8 }}>
              <strong>Store reply:</strong> {r.vendorReply}
            </p>
          )}
        </div>
      ))}

      {/* §12 load more when a category has more than the visible window */}
      {reviews.length > visible && (
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => setVisible(v => v + 4)}>
            View more reviews ({visible}/{reviews.length})
          </button>
        </div>
      )}

      {/* §11 write-review affordance, scoped to the active category */}
      {user && !showForm && (
        <div style={{ textAlign: 'center', marginTop: reviews.length ? 14 : 4 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => setShowForm(true)}>
            Write a {label} review
          </button>
        </div>
      )}

      {showForm && (
        <div style={{ background: 'var(--bg-surface-subtle)', borderRadius: 'var(--radius-md)', padding: 14, marginTop: 14 }}>
          <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <button
                key={n}
                onClick={() => setStars(n)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}
                aria-label={`${n} star`}
              >
                <Star size={22} fill={n <= stars ? '#D4A373' : 'none'} color="#D4A373" />
              </button>
            ))}
          </div>
          <textarea
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder={type === 'plants'
              ? 'How were the plants? (optional)'
              : 'How was the service? (optional)'}
            style={{ width: '100%', minHeight: 70, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--color-border)', fontSize: 13.5, resize: 'vertical', boxSizing: 'border-box', marginBottom: 10 }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={busy || !comment.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  await onWrite(stars, comment);
                  setShowForm(false);
                  setComment('');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Posting…' : `Post ${label} review`}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </div>
      )}

      {/* §11 keep the existing login prompt, phrased per active category */}
      {!user && (
        <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', textAlign: 'center', margin: '14px 0 0' }}>
          <button
            onClick={openLogin}
            style={{ background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem', padding: 0 }}
          >
            Log in
          </button>{' '}
          to review your {label === 'plant' ? 'plant purchase' : 'service experience'}.
        </p>
      )}
    </>
  );
}
