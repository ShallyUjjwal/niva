import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorsApi from '../../lib/vendorsApi';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import * as api from '../../lib/api';
import { Star } from 'lucide-react';
import { AVAILABILITY, isSoldOut } from '../../lib/availability';
import ProductCard from '../shop/ProductCard';
import VendorOfferingCarousel from './VendorOfferingCarousel';
import VendorServiceCard from './VendorServiceCard';
import VendorServiceBookingModal from './VendorServiceBookingModal';
import VendorReviews from './VendorReviews';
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
  const { selectedVendorId, setActiveTab, showToast, user, setAuthModalMode, setIsAuthModalOpen, currentSociety, setIsLocationModalOpen } = useGarden();
  const societyId = currentSociety?.dbId || null;
  const [vendor, setVendor] = useState(null);
  // A bookmarked storefront that cannot reach the selected location renders
  // a location message instead of the store (server returns 409 OUT_OF_AREA).
  const [outOfArea, setOutOfArea] = useState(null);
  const [listings, setListings] = useState([]);
  const [vendorServices, setVendorServices] = useState([]);   // §1 services section
  const [bookingService, setBookingService] = useState(null); // service with modal open
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isEnquiryOpen, setIsEnquiryOpen] = useState(false);
  const [enquiryText, setEnquiryText] = useState('');
  const [enquiryBusy, setEnquiryBusy] = useState(false);
  // The send result is announced inside the enquiry modal itself.
  const [enquirySent, setEnquirySent] = useState(false);

  // Escape dismisses the enquiry modal — same affordance as the ✕/backdrop.
  useEffect(() => {
    if (!isEnquiryOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') { setIsEnquiryOpen(false); setEnquirySent(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isEnquiryOpen]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedVendorId) { setVendor(null); setListings([]); setLoadError(null); setLoading(false); return; }

    setLoading(true);
    setLoadError(null);
    setOutOfArea(null);
    setVendor(null);
    vendorsApi.getVendorById(selectedVendorId, { societyId })
      .then(async (v) => {
        if (cancelled) return;
        setVendor(v);
        if (v) {
          // Listings failing must not take down the whole page.
          try {
            const l = await vendorsApi.getVendorOwnListings(v.id, { societyId });
            if (!cancelled) setListings(l);
          } catch (listErr) {
            if (!cancelled) setListings([]);
          }
          // Same for services (§1): a services API failure must not break the
          // storefront — vendors without services simply get an empty list.
          try {
            const s = await vendorServicesApi.getVendorServices(v.slug, { societyId });
            if (!cancelled) setVendorServices(s);
          } catch { if (!cancelled) setVendorServices([]); }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          if (err?.code === 'OUT_OF_AREA') {
            setOutOfArea({ message: err.message });
            return;
          }
          // The page already renders this message with a Retry button — a
          // second copy in a toast is pure duplication.
          setLoadError(err.message || 'Could not load this store.');
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [selectedVendorId, retryNonce, societyId]);

  if (loading) {
    return (
      <div style={{ maxWidth: '600px', margin: '80px auto', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
        Loading store...
      </div>
    );
  }

  if (outOfArea) {
    return (
      <div style={{ maxWidth: '620px', margin: '64px auto', padding: '0 20px' }}>
        <div className="card-base" style={{ padding: '36px 28px', textAlign: 'center' }}>
          <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 52, height: 52, borderRadius: '50%', marginBottom: '14px',
            background: 'rgba(198,40,40,0.08)', color: '#C62828',
          }}>
            <MapPin size={24} />
          </span>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', color: 'var(--color-forest)', marginBottom: '8px' }}>
            Sorry, this store doesn’t currently serve your selected location.
          </h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--color-charcoal-muted)', marginBottom: '6px' }}>
            Try another location or explore other available stores.
          </p>
          {currentSociety?.name && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-light)', marginBottom: '20px' }}>
              Selected location: {currentSociety.name}
            </p>
          )}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '14px' }}>
            <button className="btn btn-primary" onClick={() => setIsLocationModalOpen(true)}>
              Change location
            </button>
            <button className="btn btn-secondary" onClick={() => setActiveTab('vendors')}>
              Explore other stores
            </button>
          </div>
        </div>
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
    // Opening WhatsApp is ordinary navigation — the new tab is the feedback.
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
          src={api.assetUrl(vendor.coverImage)}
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
              src={api.assetUrl(vendor.logoImage)}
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

        {/* Tags + delivery info + service badges (§2 — generated from the
            vendor's actual enabled services, cached on the vendor row) */}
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
          {(vendor.serviceTags || []).map((t) => (
            <span key={`svc-${t}`} className="badge badge-sage" style={{ fontSize: '0.72rem', background: 'rgba(45,106,79,0.12)', color: 'var(--color-forest)' }}>🧑‍🌾 {t}</span>
          ))}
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

        {/* Plants from this vendor (§2, §3) — hidden for services-only vendors.
            ALL listings render in a horizontal carousel; there is no slice()
            anywhere — the viewport decides how many cards are visible, the
            data list is always the vendor's complete catalog. */}
        {vendor.offeringType !== 'services' && (!vendor.serviceability || vendor.serviceability.products) && (
          <>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', marginBottom: '16px' }}>
          🌿 Products · {listings.length} {listings.length === 1 ? 'listing' : 'listings'} from {vendor.businessName}
        </h3>

        {listings.length === 0 ? (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
            This vendor hasn't listed any plants yet.
          </div>
        ) : (
          <VendorOfferingCarousel
            items={listings}
            ariaLabel={`Products from ${vendor.businessName}`}
            renderItem={(listing) => (
              <div style={{ position: 'relative', height: '100%' }}>
                {listing.availability !== AVAILABILITY.IN_STOCK && (
                  <div style={{
                    position: 'absolute',
                    top: '10px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 3,
                    background: isSoldOut(listing) ? 'rgba(198,40,40,0.92)' : 'rgba(212,163,115,0.95)',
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
            )}
          />
        )}
          </>
        )}

        {/* Services from this vendor (§1) — only services the vendor enabled */}
        {vendor.offeringType !== 'products' && vendorServices.length > 0 && (!vendor.serviceability || vendor.serviceability.services) && (
          <>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', margin: '34px 0 4px' }}>
              🧑‍🌾 Services from {vendor.businessName}
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginBottom: '18px' }}>
              Expert gardening help, available from local NIVA vendors.
            </p>
            <div style={{ marginBottom: '30px' }}>
              <VendorOfferingCarousel
                items={vendorServices}
                ariaLabel={`Services from ${vendor.businessName}`}
                renderItem={(svc) => (
                  <VendorServiceCard service={svc} onBook={() => {
                    if (!user) {
                      // The auth modal is the only thing that opens.
                      setAuthModalMode('login');
                      setIsAuthModalOpen(true);
                      return;
                    }
                    setBookingService(svc);
                  }} />
                )}
              />
            </div>
          </>
        )}

        {/* Installation staff associated with this store (§14 — kept separate:
            these are the service providers, not customer reviews) */}
        <InstallersCard vendorSlug={vendor.slug} businessName={vendor.businessName} societyId={societyId} />

        {/* ONE unified Customer Reviews section (§2) — Plants/Services
            segmented selector inside; replaces the old ReviewsCard +
            ServiceReviewsCard blocks */}
        <VendorReviews vendorSlug={vendor.slug} />
      </div>

      {/* Vendor service booking flow (§5) — separate from the NIVA Care
          mock BookingModal so the two flows stay independent */}
      {bookingService && (
        <VendorServiceBookingModal
          service={bookingService}
          vendor={vendor}
          onClose={() => setBookingService(null)}
        />
      )}

      {/* Enquiry Modal */}
      {isEnquiryOpen && (
        <div className="modal-overlay" onClick={() => { setIsEnquiryOpen(false); setEnquirySent(false); }}>
          <form
            className="modal-content niva-enquiry-card"
            onClick={e => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (enquiryBusy || !enquiryText.trim()) return;
              setEnquiryBusy(true);
              try {
                await api.sendEnquiry({ vendorSlug: vendor.slug, message: enquiryText.trim() });
                setEnquiryText('');
                // Success is shown in place; the modal stays open until the
                // customer dismisses it.
                setEnquirySent(true);
              } catch (err) {
                showToast('Could not send', err.message, 'error');
              } finally {
                setEnquiryBusy(false);
              }
            }}
          >
            <div className="niva-enquiry-head">
              <div className="niva-enquiry-identity">
                <span className="niva-enquiry-icon" aria-hidden="true">
                  <MessageCircle size={18} />
                </span>
                <div className="niva-enquiry-heading">
                  <h3 className="niva-enquiry-title">Message {vendor.businessName}</h3>
                  <p className="niva-enquiry-sub">Ask about availability, delivery or pricing.</p>
                </div>
              </div>
              <button
                type="button"
                className="niva-enquiry-close"
                aria-label="Close message composer"
                onClick={() => setIsEnquiryOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="niva-enquiry-body">
            {enquirySent ? (
              <div role="status" className="niva-enquiry-success">
                <span className="niva-enquiry-success-icon" aria-hidden="true">
                  <BadgeCheck size={20} />
                </span>
                <div>
                  <strong>Message sent</strong>
                  <p>{vendor.businessName} has received it in their NIVA inbox and will reply there.</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setIsEnquiryOpen(false); setEnquirySent(false); }}
                  className="btn btn-primary niva-enquiry-done"
                >
                  Done
                </button>
              </div>
            ) : (
            <>
            <p className="niva-enquiry-note">
              <MessageCircle size={15} aria-hidden="true" />
              <span>Your message goes directly to <strong>{vendor.businessName}</strong>'s NIVA inbox.</span>
            </p>
            <label className="niva-enquiry-label" htmlFor="niva-enquiry-message">Your message</label>
            <textarea
              id="niva-enquiry-message"
              className="niva-enquiry-textarea"
              autoFocus
              value={enquiryText}
              maxLength={500}
              onChange={e => setEnquiryText(e.target.value.slice(0, 500))}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit?.();
                }
              }}
              placeholder="Write your message…"
            />
            <div className="niva-enquiry-actions">
              <span
                className={`niva-enquiry-count${enquiryText.length >= 450 ? ' is-near-limit' : ''}`}
                aria-live="polite"
              >
                {enquiryText.length} / 500
              </span>
              <span className="niva-enquiry-hint" aria-hidden="true">
                <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to send
              </span>
              <button
                type="submit"
                disabled={enquiryBusy || !enquiryText.trim()}
                className="btn btn-primary niva-enquiry-send"
              >
                <Send size={16} aria-hidden="true" />
                {enquiryBusy ? 'Sending…' : 'Send message'}
              </button>
            </div>
            </>
            )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ---------------- Installation staff (real backend data) ---------------- */
function InstallersCard({ vendorSlug, businessName, societyId }) {
  const [installers, setInstallers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // A failing installers request must never take the page down.
    api.getVendorInstallers(vendorSlug, { societyId })
      .then(list => { if (!cancelled) setInstallers(list || []); })
      .catch(() => { if (!cancelled) setInstallers([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [vendorSlug, societyId]);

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
              <img src={api.assetUrl(inst.photoUrl)} alt={inst.name}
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
