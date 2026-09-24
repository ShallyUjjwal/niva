import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorsApi from '../../lib/vendorsApi';
import * as api from '../../lib/api';
import { Star } from 'lucide-react';
import ProductCard from '../shop/ProductCard';
import {
  ArrowLeft,
  BadgeCheck,
  MapPin,
  Clock,
  Phone,
  MessageCircle,
  Navigation,
  Truck,
  Store,
  Send,
  Wrench,
  X,
} from 'lucide-react';

export default function VendorStorefront() {
  const { selectedVendorId, setActiveTab, showToast } = useGarden();
  const [vendor, setVendor] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isEnquiryOpen, setIsEnquiryOpen] = useState(false);
  const [enquiryText, setEnquiryText] = useState('');
  const [enquiryBusy, setEnquiryBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!selectedVendorId) { setVendor(null); setListings([]); setLoadError(null); setLoading(false); return; }

    setLoading(true);
    setLoadError(null);
    vendorsApi.getVendorById(selectedVendorId)
      .then(async (v) => {
        if (cancelled) return;
        setVendor(v);
        if (v) {
          // Listings failing must not take down the whole page.
          try {
            const l = await vendorsApi.getVendorOwnListings(v.id);
            if (!cancelled) setListings(l);
          } catch (listErr) {
            if (!cancelled) setListings([]);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err.message || 'Could not load this store.');
          showToast('Could not load store', err.message || 'Please try again.');
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [selectedVendorId, retryNonce]);

  if (loading) {
    return (
      <div style={{ maxWidth: '600px', margin: '80px auto', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
        Loading store...
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ maxWidth: '600px', margin: '80px auto', textAlign: 'center' }}>
        <p style={{ color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
          Couldn't load this store — {loadError}
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => setRetryNonce(n => n + 1)}>
            Retry
          </button>
          <button className="btn btn-secondary" onClick={() => setActiveTab('vendors')}>
            Browse Nearby Vendors
          </button>
        </div>
      </div>
    );
  }

  if (!vendor) {
    return (
      <div style={{ maxWidth: '600px', margin: '80px auto', textAlign: 'center' }}>
        <p style={{ color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
          {selectedVendorId ? 'Vendor not found — it may have been removed or is no longer available.' : 'No vendor selected.'}
        </p>
        <button className="btn btn-primary" onClick={() => setActiveTab('vendors')}>
          Browse Nearby Vendors
        </button>
      </div>
    );
  }

  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${vendor.latitude ?? ''},${vendor.longitude ?? ''}`;
  const digits = (vendor?.whatsapp || vendor?.phone || '').replace(/[^\d]/g, '');
  const whatsappUrl = digits ? `https://wa.me/${digits}` : null;

  const handleContact = () => {
    if (!whatsappUrl) {
      showToast('No WhatsApp available', `${vendor.businessName} hasn't added a WhatsApp number yet.`, 'error');
      return;
    }
    showToast('Opening WhatsApp 💬', `Connecting you with ${vendor.businessName}...`);
    window.open(whatsappUrl, '_blank');
  };

  return (
    <div style={{ paddingBottom: '80px' }}>
      {/* Back Bar */}
      <div style={{ maxWidth: '1180px', margin: '0 auto', padding: '18px 20px 0' }}>
        <button
          onClick={() => setActiveTab('vendors')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.85rem',
            fontWeight: '600',
            color: 'var(--color-forest)',
          }}
        >
          <ArrowLeft size={16} /> All Vendors
        </button>
      </div>

      {/* Cover / Header */}
      <div style={{ position: 'relative', height: '220px', marginTop: '14px', overflow: 'hidden' }}>
        <img
          src={vendor.coverImage}
          alt={vendor.businessName}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to top, rgba(24,58,42,0.75), rgba(24,58,42,0.05))',
        }} />
      </div>

      <div style={{ maxWidth: '1180px', margin: '0 auto', padding: '0 20px' }}>
        {/* Store Header Card */}
        <div className="card-base" style={{
          marginTop: '-56px',
          position: 'relative',
          zIndex: 2,
          padding: '22px 24px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '20px',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
            <img
              src={vendor.logoImage}
              alt=""
              style={{ width: '72px', height: '72px', borderRadius: 'var(--radius-lg)', objectFit: 'cover', border: '3px solid #fff', boxShadow: '0 2px 10px rgba(0,0,0,0.15)' }}
            />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-forest)' }}>
                  {vendor.businessName}
                </h1>
                {vendor.verified && <BadgeCheck size={18} color="var(--color-forest)" fill="rgba(24,58,42,0.15)" />}
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)', marginBottom: '8px', maxWidth: '440px' }}>
                {vendor.tagline}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'var(--color-gold-pale)', padding: '2px 7px', borderRadius: '4px' }}>
                    <Star size={11} fill="#D4A373" color="#D4A373" />
                    <span style={{ fontWeight: '800', color: '#8C561B' }}>{vendor.rating}</span>
                  </div>
                  <span>({vendor.reviewsCount})</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <MapPin size={13} /> {vendor.distanceKm} km · {vendor.area}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={13} /> {vendor.openingHours}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Store size={13} /> {listings.length} plants listed
                </div>
              </div>
            </div>
          </div>

          {/* Actions — wrap instead of overflowing on narrow screens */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignSelf: 'center', justifyContent: 'flex-start' }}>
            <a
              href={`tel:${vendor.phone}`}
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}
            >
              <Phone size={15} /> Call
            </a>
            <button
              onClick={handleContact}
              className="btn btn-primary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}
            >
              <MessageCircle size={15} /> WhatsApp
            </button>
            <button
              onClick={() => setIsEnquiryOpen(true)}
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}
            >
              <Send size={15} /> Message
            </button>
            <a
              href={directionsUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}
            >
              <Navigation size={15} /> Directions
            </a>
          </div>
        </div>

        {/* Tags + delivery info */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '18px 0' }}>
          {vendor.tags.map((tag, i) => (
            <span key={i} className="badge badge-sage" style={{ fontSize: '0.72rem' }}>{tag}</span>
          ))}
          {vendor.deliveryAvailable && (
            <span className="badge badge-forest" style={{ fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Truck size={11} /> Delivery Available
            </span>
          )}
          {vendor.pickupAvailable && (
            <span className="badge badge-terracotta" style={{ fontSize: '0.72rem' }}>Store Pickup</span>
          )}
        </div>

        {/* About */}
        <div className="card-base" style={{ padding: '20px 24px', marginBottom: '28px' }}>
          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
            About {vendor.businessName}
          </h3>
          <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.6', marginBottom: '10px' }}>
            {vendor.description}
          </p>
          <div style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <MapPin size={13} /> {vendor.address}, {vendor.area}, {vendor.city} {vendor.pincode}
          </div>
        </div>

        {/* Plants from this vendor */}
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', marginBottom: '16px' }}>
          Plants available from {vendor.businessName}
        </h3>

        {listings.length === 0 ? (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
            This vendor hasn't listed any plants yet.
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))',
            gap: '20px',
          }}>
            {listings.map(listing => (
              <div key={listing.id} style={{ position: 'relative' }}>
                {listing.availability !== 'In Stock' && (
                  <div style={{
                    position: 'absolute',
                    top: '10px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 3,
                    background: listing.availability === 'Out of Stock' ? 'rgba(198,40,40,0.92)' : 'rgba(212,163,115,0.95)',
                    color: '#fff',
                    fontSize: '0.68rem',
                    fontWeight: '700',
                    padding: '3px 10px',
                    borderRadius: 'var(--radius-full)',
                  }}>
                    {listing.availability}
                  </div>
                )}
                <ProductCard plant={listing} />
              </div>
            ))}
          </div>
        )}

        {/* Installation staff associated with this store */}
        <InstallersCard vendorSlug={vendor.slug} businessName={vendor.businessName} />

        {/* Reviews moved below the product grid so plants stay above the fold */}
        <ReviewsCard vendorSlug={vendor.slug} rating={vendor.rating} reviewsCount={vendor.reviewsCount} />
      </div>

      {/* Enquiry Modal */}
      {isEnquiryOpen && (
        <div className="modal-overlay" onClick={() => setIsEnquiryOpen(false)}>
          <form
            className="modal-content"
            style={{ maxWidth: 460 }}
            onClick={e => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (enquiryBusy || !enquiryText.trim()) return;
              setEnquiryBusy(true);
              try {
                await api.sendEnquiry({ vendorSlug: vendor.slug, message: enquiryText.trim() });
                showToast('Message sent ✉️', `${vendor.businessName} will get back to you soon.`);
                setEnquiryText('');
                setIsEnquiryOpen(false);
              } catch (err) {
                showToast('Could not send', err.message, 'error');
              } finally {
                setEnquiryBusy(false);
              }
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', color: 'var(--color-forest)' }}>
                Message {vendor.businessName}
              </h3>
              <button onClick={() => setIsEnquiryOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                <X size={18} />
              </button>
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: 12 }}>
              Ask about availability, delivery or pricing — your message goes to
              {' '}{vendor.businessName}'s NIVA inbox.
            </p>
            <textarea
              autoFocus
              value={enquiryText}
              maxLength={500}
              onChange={e => setEnquiryText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit?.();
                }
              }}
              placeholder="e.g. Hi! Do you deliver a Monstera to Sector 93 this week?"
              style={{
                width: '100%', minHeight: 110, padding: '11px 13px', borderRadius: 10,
                border: '1px solid var(--color-border)', fontSize: 14, resize: 'vertical',
                boxSizing: 'border-box', marginBottom: 4,
              }}
            />
            <div style={{ fontSize: '0.7rem', color: 'var(--color-charcoal-muted)', textAlign: 'right', marginBottom: 10 }}>
              {enquiryText.length}/500 · Ctrl+Enter to send
            </div>
            <button
              type="submit"
              disabled={enquiryBusy || !enquiryText.trim()}
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', opacity: enquiryBusy || !enquiryText.trim() ? 0.6 : 1 }}
            >
              {enquiryBusy ? 'Sending…' : 'Send Message'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/* ---------------- Reviews (real backend data) ---------------- */
function ReviewsCard({ vendorSlug, rating, reviewsCount }) {
  const { user, showToast, setIsAuthModalOpen } = useGarden();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.getVendorReviews(vendorSlug)
      .then(list => { if (!cancelled) setReviews(list); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [vendorSlug]);

  const submit = async () => {
    setBusy(true);
    try {
      await api.postReview({ vendorSlug, rating: stars, comment: comment.trim() || null });
      const list = await api.getVendorReviews(vendorSlug);
      setReviews(list);
      setShowForm(false);
      setComment('');
      showToast('Review posted ⭐', 'Thanks for helping other plant parents!');
    } catch (err) {
      showToast('Could not post review', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-base" style={{ padding: '20px 24px', marginBottom: '28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-forest)', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Star size={16} fill="#D4A373" color="#D4A373" />
          {Number(rating).toFixed(1)} · {reviewsCount} customer review{reviewsCount === 1 ? '' : 's'}
        </h3>
        {user && !showForm && (
          <button className="btn btn-secondary btn-sm" onClick={() => setShowForm(true)}>
            Write a Review
          </button>
        )}
      </div>

      {showForm && (
        <div style={{ background: 'var(--bg-surface-subtle)', borderRadius: 'var(--radius-md)', padding: 14, marginBottom: 14 }}>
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
            placeholder="How were the plants and service? (optional)"
            style={{ width: '100%', minHeight: 70, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--color-border)', fontSize: 13.5, resize: 'vertical', boxSizing: 'border-box', marginBottom: 10 }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={submit} disabled={busy}>
              {busy ? 'Posting…' : 'Post Review'}
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </div>
      )}

      {!user && !loading && (
        <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
          <button onClick={() => setIsAuthModalOpen(true)} style={{ background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem', padding: 0 }}>
            Log in
          </button>{' '}to review this store.
        </p>
      )}

      {loading && <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>Loading reviews…</p>}

      {!loading && reviews.length === 0 && (
        <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>No reviews yet — be the first to share your experience.</p>
      )}

      {reviews.map(r => (
        <div key={r.id} style={{ borderTop: '1px solid var(--color-border)', paddingTop: 10, marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 4, marginBottom: 3 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <Star key={n} size={12} fill={n <= r.rating ? '#D4A373' : 'none'} color="#D4A373" />
            ))}
            <span style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', marginLeft: 6 }}>
              {r.customer_name || 'Customer'} · {new Date(r.created_at).toLocaleDateString('en-IN')}
            </span>
          </div>
          {r.comment && <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal)', margin: 0 }}>{r.comment}</p>}
          {r.vendorReply && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-forest)', margin: '6px 0 0', background: 'var(--color-forest-pale)', padding: '6px 10px', borderRadius: 8 }}>
              <strong>Store reply:</strong> {r.vendorReply}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Installation staff (real backend data) ---------------- */
function InstallersCard({ vendorSlug, businessName }) {
  const [installers, setInstallers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // A failing installers request must never take the page down.
    api.getVendorInstallers(vendorSlug)
      .then(list => { if (!cancelled) setInstallers(list || []); })
      .catch(() => { if (!cancelled) setInstallers([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [vendorSlug]);

  if (loading) return null; // silent — section is optional
  if (installers.length === 0) return null;

  return (
    <div className="card-base" style={{ padding: '20px 24px', marginBottom: 28 }}>
      <h3 style={{
        fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-forest)',
        margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8,
      }}>
        <Wrench size={16} /> Installation & Setup Team
      </h3>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', margin: '0 0 14px' }}>
        Certified installation staff associated with {businessName}. Book them
        for balcony setups, repotting and garden makeovers.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))', gap: 12 }}>
        {installers.map(inst => (
          <div
            key={inst.id}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: 12,
              border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)',
              background: '#fff',
            }}
          >
            {inst.photoUrl ? (
              <img src={inst.photoUrl} alt={inst.name}
                style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              <div style={{
                width: 44, height: 44, borderRadius: '50%', flexShrink: 0,
                background: 'var(--color-forest-pale, #e7efe7)', color: 'var(--color-forest)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 800, fontSize: '0.95rem',
              }}>
                {inst.name.split(' ').map(w => w[0]).slice(0, 2).join('')}
              </div>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-charcoal)' }}>
                {inst.name}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>
                {inst.experienceYears}+ yrs experience
              </div>
              {inst.specialities?.length > 0 && (
                <div style={{ fontSize: '0.72rem', color: 'var(--color-forest)', marginTop: 2,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {inst.specialities.slice(0, 3).join(' · ')}
                </div>
              )}
            </div>
            {inst.phone && (
              <a
                href={`tel:${inst.phone}`}
                title={`Call ${inst.name}`}
                style={{
                  width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'var(--color-forest-pale, #e7efe7)', color: 'var(--color-forest)',
                }}
              >
                <Phone size={15} />
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
