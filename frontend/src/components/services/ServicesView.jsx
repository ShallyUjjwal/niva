import React, { useEffect, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { getAllServices } from '../../lib/vendorServicesApi';
import * as api from '../../lib/api';
import { isSocietyCovered, describeAreas } from '../../lib/coverage';
import WaitlistCard from '../common/WaitlistCard';
import { Wrench, Star, Clock, CheckCircle2, ArrowRight } from 'lucide-react';

// Footer deep links (Book a Gardener, Pest Control, …) preset a serviceKey
// via sessionStorage right before navigating here. Match on serviceKey — the
// real catalog rows are keyed by it, not by the old mock `srv-*` ids.
const PRESET_KEY = 'niva.service.preset';

export default function ServicesView() {
  const { setActiveServiceForBooking, setIsBookingModalOpen, currentSociety } = useGarden();
  const societyId = currentSociety?.dbId || null;
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [coverage, setCoverage] = useState([]);

  const handleBookService = (service) => {
    setActiveServiceForBooking(service);
    setIsBookingModalOpen(true);
  };

  useEffect(() => {
    let cancelled = false;
    getAllServices({ societyId })
      .then((rows) => {
        if (cancelled) return;
        setServices(Array.isArray(rows) ? rows : []);
        setLoading(false);
        let preset = null;
        try { preset = window.sessionStorage.getItem(PRESET_KEY); } catch { /* private mode */ }
        if (!preset) return;
        try { window.sessionStorage.removeItem(PRESET_KEY); } catch { /* private mode */ }
        const svc = rows.find((s) => s.serviceKey === preset);
        if (svc) {
          setActiveServiceForBooking(svc);
          setIsBookingModalOpen(true);
        }
      })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [societyId]);

  // The areas vendors actually reach — decides whether to offer the waitlist.
  useEffect(() => {
    let cancelled = false;
    api.getServiceCoverage()
      .then((res) => { if (!cancelled) setCoverage(res?.areas || []); })
      .catch(() => { if (!cancelled) setCoverage([]); });
    return () => { cancelled = true; };
  }, []);

  const areaLabels = coverage.map((a) => a.label);
  // Unknown coverage (still loading, or the request failed) must never be
  // presented as "we don't serve you" — only a confirmed gap is.
  const societyServed = areaLabels.length === 0
    ? true
    : isSocietyCovered(currentSociety?.name, areaLabels);

  return (
    <div style={{ padding: '24px 0 60px 0' }}>
      <div className="container">
        
        {/* Banner */}
        <div style={{
          background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
          color: '#FFFFFF',
          borderRadius: 'var(--radius-xl)',
          padding: '40px',
          marginBottom: '36px',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '24px'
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
              <Wrench size={14} color="#D4A373" /> NIVA Guaranteed Services
            </div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.4rem', color: '#F6F2E9', lineHeight: '1.2' }}>
              Urban Gardening & Installation Services
            </h1>
            <p style={{ fontSize: '0.92rem', color: '#D4DDD7', maxWidth: '540px', marginTop: '4px' }}>
              From full balcony garden makeovers to routine expert gardener (mali) pruning, organic pest protection, and soil repotting.
            </p>
          </div>

          <div style={{
            background: 'rgba(255, 255, 255, 0.1)',
            backdropFilter: 'blur(8px)',
            borderRadius: 'var(--radius-md)',
            padding: '18px 24px',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            fontSize: '0.84rem',
            color: '#E4ECE7',
            maxWidth: '320px'
          }}>
            <div style={{ fontWeight: '700', color: '#D4A373', marginBottom: '4px' }}>🛡️ How booking works</div>
            <div>• Pay after the service is done — no advance</div>
            <div>• Your slot is confirmed by the vendor before it's locked in</div>
            <div>• Price is validated server-side at booking, never overcharged</div>
          </div>
        </div>

        {/* Coverage notice — these services exist, but not at this society
            yet. Saying so plainly (and offering the waitlist) is better than
            letting a customer pick a slot the server will reject. */}
        {!loading && !societyServed && services.length === 0 && (
          <div style={{ marginBottom: '28px' }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-forest)',
              marginBottom: '10px',
            }}>
              <CheckCircle2 size={15} color="var(--color-forest)" />
              Garden services aren’t available at {currentSociety?.name} yet — we currently serve{' '}
              {describeAreas(areaLabels)}.
            </div>
            <WaitlistCard
              key={currentSociety?.id || currentSociety?.name}
              society={currentSociety?.name}
              city={currentSociety?.city}
              source="services_view"
              servedAreas={areaLabels}
            />
          </div>
        )}

        {/* Services Cards Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))',
          gap: '24px'
        }}>
          {loading && (
            <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.9rem' }}>
              Loading services offered near you…
            </p>
          )}
          {!loading && services.length === 0 && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="card-base" style={{ padding: '32px', textAlign: 'center' }}>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-forest)' }}>
                  No services available in your area yet
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginTop: '6px' }}>
                  We're onboarding gardening partners. Tell us where you garden and we'll come to you first.
                </p>
              </div>
              <WaitlistCard
                key={currentSociety?.id || currentSociety?.name || 'any'}
                society={currentSociety?.name}
                editableSociety={!currentSociety?.name}
                city={currentSociety?.city}
                source="services_view"
                servedAreas={areaLabels}
              />
            </div>
          )}
          {services.map(service => (
            <div
              key={service.id}
              className="card-base"
              style={{
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                position: 'relative'
              }}
            >
              <div>
                {/* Header: vendor + real rating */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                  <span className="badge badge-forest">{service.vendorName}</span>
                  {service.reviewsCount > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.82rem', fontWeight: '700', color: 'var(--color-charcoal)' }}>
                      <Star size={14} fill="#D4A373" color="#D4A373" />
                      <span>{service.rating}</span>
                      <span style={{ color: 'var(--color-charcoal-light)', fontWeight: '400' }}>({service.reviewsCount})</span>
                    </div>
                  ) : (
                    <span style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-light)' }}>New</span>
                  )}
                </div>

                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', lineHeight: '1.25', marginBottom: '6px' }}>
                  {service.emoji} {service.name}
                </h3>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: '14px', lineHeight: '1.45' }}>
                  {service.description}
                </p>

                {/* Duration */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--color-terracotta)', fontWeight: '700', marginBottom: '16px' }}>
                  <Clock size={13} /> Duration: {service.durationLabel}
                </div>

                {/* Service area coverage */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)', marginBottom: '24px' }}>
                  <CheckCircle2 size={15} color="var(--color-forest)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>
                    {service.areas && service.areas.length > 0
                      ? `Serves: ${service.areas.join(', ')}`
                      : 'Online consultation'}
                  </span>
                </div>
              </div>

              {/* Price & Book Button */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: '16px',
                borderTop: '1px solid var(--color-border)'
              }}>
                <div>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', display: 'block' }}>
                    {service.priceType === 'starting' ? 'Starting at' : 'Fixed rate'}
                  </span>
                  <span style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                    ₹{service.price}
                  </span>
                </div>

                <button
                  onClick={() => handleBookService(service)}
                  className="btn btn-primary btn-sm"
                >
                  Book Slot <ArrowRight size={14} />
                </button>
              </div>

            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
