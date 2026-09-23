import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { SERVICES_DATA } from '../../data/mockData';
import { Wrench, Star, Clock, CheckCircle2, ShieldCheck, Sparkles, ArrowRight } from 'lucide-react';

export default function ServicesView() {
  const { setActiveServiceForBooking, setIsBookingModalOpen } = useGarden();

  const handleBookService = (service) => {
    setActiveServiceForBooking(service);
    setIsBookingModalOpen(true);
  };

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
              <Wrench size={14} color="#D4A373" /> Urban Company Style Guaranteed Services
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
            color: '#E4ECE7'
          }}>
            <div style={{ fontWeight: '700', color: '#D4A373', marginBottom: '4px' }}>🛡️ The NIVA Service Standard</div>
            <div>• Certified Master Malis (Background Verified)</div>
            <div>• 100% Organic Cold-Pressed Pest Shields</div>
            <div>• Free 14-Day Repeat Service Guarantee</div>
          </div>
        </div>

        {/* Services Cards Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))',
          gap: '24px'
        }}>
          {SERVICES_DATA.map(service => (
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
                {/* Header tag & rating */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                  <span className="badge badge-forest">{service.badge}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.82rem', fontWeight: '700', color: 'var(--color-charcoal)' }}>
                    <Star size={14} fill="#D4A373" color="#D4A373" />
                    <span>{service.rating}</span>
                    <span style={{ color: 'var(--color-charcoal-light)', fontWeight: '400' }}>({service.reviewsCount})</span>
                  </div>
                </div>

                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)', lineHeight: '1.25', marginBottom: '6px' }}>
                  {service.title}
                </h3>
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: '14px', lineHeight: '1.45' }}>
                  {service.subtitle}
                </p>

                {/* Duration */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--color-terracotta)', fontWeight: '700', marginBottom: '16px' }}>
                  <Clock size={13} /> Duration: {service.duration}
                </div>

                {/* Included Features */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
                  {service.features.map((feat, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', color: 'var(--color-charcoal)' }}>
                      <CheckCircle2 size={15} color="var(--color-forest)" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <span>{feat}</span>
                    </div>
                  ))}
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
                    Fixed Rate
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
