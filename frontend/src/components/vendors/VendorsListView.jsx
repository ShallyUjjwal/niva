import React, { useState, useEffect, useMemo } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorsApi from '../../lib/vendorsApi';
import { getAllServices } from '../../lib/vendorServicesApi';
import { assetUrl } from '../../lib/api';
import {
  Search,
  MapPin,
  Star,
  BadgeCheck,
  Clock,
  Truck,
  Store,
  ArrowRight,
} from 'lucide-react';

const SORT_OPTIONS = [
  { id: 'distance', label: 'Nearest' },
  { id: 'rating', label: 'Top Rated' },
  { id: 'plants', label: 'Most Plants' },
];

// "28.5355° N, 77.3910° E" -> { lat, lng } — same convention used by
// scripts/seed.mjs, so the origin point matches what's in the database.
function parseCoords(coordsStr) {
  if (!coordsStr) return null;
  const m = coordsStr.match(/(-?\d+(?:\.\d+)?)°\s*N,\s*(-?\d+(?:\.\d+)?)°\s*E/i);
  if (!m) return null;
  return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
}

export default function VendorsListView() {
  const { currentSociety, currentCity, setActiveTab, setSelectedVendorId, user, setActiveServiceForBooking, setIsBookingModalOpen, setIsLocationModalOpen } = useGarden();
  const societyId = currentSociety?.dbId || null;
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('distance');
  const [rawVendors, setRawVendors] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    // Real DB societies carry latitude/longitude; the legacy mock shape
    // only has the "28.5355° N, …" string, so fall back to parsing it.
    const origin = (currentSociety?.latitude != null && currentSociety?.longitude != null)
      ? { lat: currentSociety.latitude, lng: currentSociety.longitude }
      : parseCoords(currentSociety?.coords);

    vendorsApi.getAllVendors({
      ...(origin ? { lat: origin.lat, lng: origin.lng } : {}),
      societyId,
    })
      .then(async (vendors) => {
        // Live mode already returns plantsListed from the nearby_vendors()
        // RPC; mock mode doesn't, so fill it in per-vendor in that case.
        const withCounts = await Promise.all(vendors.map(async (v) => {
          if (v.plantsListed !== undefined) return v;
          const listings = await vendorsApi.getVendorOwnListings(v.id);
          return { ...v, plantsListed: listings.length };
        }));
        if (!cancelled) setRawVendors(withCounts);
      })
      .catch((err) => { if (!cancelled) setLoadError(err.message || 'Could not load vendors.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [currentSociety, societyId]);

  // Real service offerings (from approved vendors) for the services strip —
  // same live rows ServicesView/Explore render, so prices and availability
  // match what booking actually enforces.
  useEffect(() => {
    let cancelled = false;
    getAllServices({ societyId })
      .then((rows) => { if (!cancelled) setServices(Array.isArray(rows) ? rows : []); })
      .catch(() => { /* strip simply stays empty if the catalog is unreachable */ });
    return () => { cancelled = true; };
  }, [societyId]);

  const vendors = useMemo(() => {
    let list = [...rawVendors];

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(v =>
        v.businessName.toLowerCase().includes(q) ||
        v.area?.toLowerCase().includes(q) ||
        v.tags?.some(t => t.toLowerCase().includes(q))
      );
    }

    switch (sortBy) {
      case 'rating':
        list = list.sort((a, b) => b.rating - a.rating);
        break;
      case 'plants':
        list = list.sort((a, b) => b.plantsListed - a.plantsListed);
        break;
      default:
        list = list.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    }

    return list;
  }, [rawVendors, search, sortBy]);

  const openStore = (vendorId) => {
    setSelectedVendorId(vendorId);
    setActiveTab('vendor-store');
  };

  if (loading) {
    return (
      <div style={{ maxWidth: '1180px', margin: '0 auto', padding: '80px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
        Loading plant stores near you...
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ maxWidth: '1180px', margin: '0 auto', padding: '80px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
        Couldn't load vendors — {loadError}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1180px', margin: '0 auto', padding: '32px 20px 80px' }}>
      {/* Header */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '0.78rem',
          fontWeight: '700',
          color: 'var(--color-forest)',
          background: 'rgba(24, 58, 42, 0.08)',
          padding: '5px 12px',
          borderRadius: 'var(--radius-full)',
          marginBottom: '12px',
        }}>
          <MapPin size={13} /> {currentSociety?.name || 'Your area'}, {currentCity?.name}
        </div>
        <h1 style={{
          fontFamily: 'var(--font-serif)',
          fontSize: '2.1rem',
          color: 'var(--color-forest)',
          marginBottom: '6px',
        }}>
          Plant stores near you
        </h1>
        <p style={{ fontSize: '0.95rem', color: 'var(--color-charcoal-muted)' }}>
          {vendors.length} local vendors carrying plants close to your society. Compare prices, hours and ratings before you visit or order.
        </p>
      </div>

      {!societyId && (
        <div className="card-base" style={{ padding: '16px 20px', marginBottom: '18px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)' }}>
            Select your delivery location to see only stores that can serve you.
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => setIsLocationModalOpen(true)}>
            Choose location
          </button>
        </div>
      )}

      {/* Search + Sort Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        alignItems: 'center',
        marginBottom: '24px',
      }}>
        <div style={{
          flex: '1 1 280px',
          position: 'relative',
        }}>
          <Search size={16} color="var(--color-charcoal-light)" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendors by name or area..."
            style={{
              width: '100%',
              padding: '11px 14px 11px 38px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-border)',
              fontSize: '0.88rem',
              background: '#fff',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {SORT_OPTIONS.map(opt => (
            <button
              key={opt.id}
              onClick={() => setSortBy(opt.id)}
              style={{
                padding: '8px 14px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.82rem',
                fontWeight: sortBy === opt.id ? '700' : '500',
                color: sortBy === opt.id ? '#FFFFFF' : 'var(--color-charcoal)',
                background: sortBy === opt.id ? 'var(--color-forest)' : 'var(--bg-surface-subtle)',
                border: '1px solid ' + (sortBy === opt.id ? 'var(--color-forest)' : 'var(--color-border)'),
                whiteSpace: 'nowrap',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vendor Cards Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))',
        gap: '20px',
      }}>
        {vendors.map(vendor => (
          <div
            key={vendor.id}
            onClick={() => openStore(vendor.id)}
            className="card-base"
            style={{ cursor: 'pointer', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
          >
            {/* Cover Image */}
            <div style={{ position: 'relative', height: '140px', overflow: 'hidden' }}>
              <img
                src={assetUrl(vendor.coverImage)}
                alt={vendor.businessName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <div style={{
                position: 'absolute',
                top: '10px',
                left: '10px',
                background: vendor.isOpenNow ? 'rgba(46, 125, 50, 0.92)' : 'rgba(90, 90, 90, 0.85)',
                color: '#fff',
                fontSize: '0.68rem',
                fontWeight: '700',
                padding: '3px 9px',
                borderRadius: 'var(--radius-full)',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#fff' }} />
                {vendor.isOpenNow ? 'Open Now' : 'Closed'}
              </div>
              <div style={{
                position: 'absolute',
                top: '10px',
                right: '10px',
                background: 'rgba(255,255,255,0.92)',
                color: 'var(--color-forest)',
                fontSize: '0.72rem',
                fontWeight: '800',
                padding: '3px 9px',
                borderRadius: 'var(--radius-full)',
              }}>
                {vendor.distanceKm} km away
              </div>
            </div>

            {/* Body */}
            <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)' }}>
                  {vendor.businessName}
                </h3>
                {vendor.verified && (
                  <BadgeCheck size={16} color="var(--color-forest)" fill="rgba(24,58,42,0.15)" />
                )}
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', marginBottom: '10px' }}>
                {vendor.area}, {vendor.city}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px', fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'var(--color-gold-pale)', padding: '2px 7px', borderRadius: '4px' }}>
                  <Star size={11} fill="#D4A373" color="#D4A373" />
                  <span style={{ fontWeight: '800', color: '#8C561B' }}>{vendor.rating}</span>
                </div>
                <span>({vendor.reviewsCount} reviews)</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <Store size={12} /> {vendor.plantsListed} plants
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
                {vendor.tags.slice(0, 2).map((tag, i) => (
                  <span key={i} className="badge badge-sage" style={{ fontSize: '0.66rem' }}>{tag}</span>
                ))}
              </div>

              <div style={{
                marginTop: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: '12px',
                borderTop: '1px solid var(--color-border)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', color: 'var(--color-charcoal-muted)' }}>
                  {vendor.deliveryAvailable ? (
                    <><Truck size={13} /> Delivers</>
                  ) : (
                    <><Clock size={13} /> {vendor.openingHours}</>
                  )}
                </div>
                <span style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  color: 'var(--color-forest)',
                }}>
                  View Store <ArrowRight size={14} />
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {vendors.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--color-charcoal-muted)' }}>
          {search.trim()
            ? <>No vendors match "{search}". Try a different search.</>
            : societyId
              ? (
                <>
                  <p style={{ marginBottom: '12px', fontWeight: 600, color: 'var(--color-forest)' }}>
                    No stores currently serve {currentSociety?.name}.
                  </p>
                  <p style={{ marginBottom: '14px' }}>Try another location to see the stores that can reach you.</p>
                  <button className="btn btn-primary btn-sm" onClick={() => setIsLocationModalOpen(true)}>
                    Change location
                  </button>
                </>
              )
              : (
                <>
                  <p style={{ marginBottom: '12px' }}>Select your location to see the stores that can serve you.</p>
                  <button className="btn btn-primary btn-sm" onClick={() => setIsLocationModalOpen(true)}>
                    Choose location
                  </button>
                </>
              )}
        </div>
      )}

      {/* Services strip — services are part of the NIVA marketplace. Reuses
          the existing ServicesView data/booking flow (no second system). */}
      <div style={{ marginTop: '44px', paddingTop: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: 'var(--color-forest)', margin: 0 }}>
              Services from NIVA partners
            </h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-charcoal-muted)', margin: '3px 0 0' }}>
              Installation, gardening and maintenance — booked through the same vendors you shop from.
            </p>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveTab('services')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            All Services <ArrowRight size={14} />
          </button>
        </div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))',
          gap: '16px',
        }}>
          {services.slice(0, 3).map(service => (
            <button
              key={service.id}
              onClick={() => { setActiveServiceForBooking(service); setIsBookingModalOpen(true); }}
              className="card-base"
              style={{
                padding: '18px 20px',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <span className="badge badge-forest" style={{ alignSelf: 'flex-start' }}>{service.vendorName}</span>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.08rem', color: 'var(--color-forest)', margin: 0 }}>
                {service.emoji} {service.name}
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', margin: 0, lineHeight: 1.45 }}>
                {service.description}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: '8px', borderTop: '1px solid var(--color-border)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Clock size={12} /> {service.durationLabel}
                </span>
                <span style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                  {service.priceType === 'starting' ? 'from ' : ''}₹{service.price}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Seller acquisition footer — a customer account must not see this;
          a signed-out visitor or an existing vendor still can. */}
      {user?.role !== 'customer' && (
      <div className="card-base" style={{
        marginTop: '40px',
        padding: '24px 28px',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '16px',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: 'var(--color-forest)',
      }}>
        <div>
          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: '#fff', marginBottom: '4px' }}>
            Run a plant nursery or store?
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.8)' }}>
            List your shop on NIVA and reach customers searching near you.
          </p>
        </div>
        <button
          className="btn"
          onClick={() => setActiveTab('vendor-portal')}
          style={{ background: '#fff', color: 'var(--color-forest)', fontWeight: '700', padding: '10px 20px' }}
        >
          Sell on NIVA
        </button>
      </div>
      )}
    </div>
  );
}
