import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { SERVICES_DATA } from '../../data/mockData';
import { Sparkles, ArrowRight, Star, Clock, ShieldCheck, Wrench } from 'lucide-react';

export default function ServicesTeaser() {
  const { setActiveTab, setActiveServiceForBooking, setIsBookingModalOpen } = useGarden();

  const handleBookClick = (service) => {
    setActiveServiceForBooking(service);
    setIsBookingModalOpen(true);
  };

  return (
    <section style={{ padding: '48px 0 56px 0' }}>
      <div className="container">
        
        {/* Section Header */}
        <div className="section-header">
          <div>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Wrench size={14} /> Urban Company Style Services
            </span>
            <h2 className="section-title" style={{ marginTop: '4px' }}>
              Doorstep Garden Care & Installation
            </h2>
            <p className="section-subtitle">
              Certified horticulturists and master malis at your service. Same-day visits available.
            </p>
          </div>

          <button
            onClick={() => setActiveTab('services')}
            className="btn btn-secondary btn-sm"
          >
            View All Services <ArrowRight size={15} />
          </button>
        </div>

        {/* Services Cards Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))',
          gap: '24px'
        }}>
          {SERVICES_DATA.slice(0, 3).map(service => (
            <div
              key={service.id}
              className="card-base"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '24px',
                position: 'relative'
              }}
            >
              <div>
                {/* Header row */}
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '14px' }}>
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
                <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px', lineHeight: '1.4' }}>
                  {service.subtitle}
                </p>

                {/* Duration & Features */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--color-terracotta)', fontWeight: '600', marginBottom: '14px' }}>
                  <Clock size={13} /> Duration: {service.duration}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
                  {service.features.slice(0, 3).map((feat, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--color-charcoal)' }}>
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--color-forest)' }} />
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
                    Starting at
                  </span>
                  <span style={{ fontSize: '1.3rem', fontWeight: '800', color: 'var(--color-forest)' }}>
                    ₹{service.price}
                  </span>
                </div>

                <button
                  onClick={() => handleBookClick(service)}
                  className="btn btn-primary btn-sm"
                >
                  Book Slot <ArrowRight size={14} />
                </button>
              </div>

            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
