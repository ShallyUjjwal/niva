import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { CheckCircle2, Truck, Sparkles, MapPin, Droplets, Sun, Home, ArrowRight, X } from 'lucide-react';

export default function OrderSuccessModal({ order, onClose }) {
  const { setActiveTab } = useGarden();

  if (!order) return null;

  const handleGoToGarden = () => {
    onClose();
    setActiveTab('my-garden');
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div 
        className="modal-content modal-content-lg" 
        onClick={(e) => e.stopPropagation()}
        style={{ padding: '0', overflow: 'hidden' }}
      >
        {/* Header Bar */}
        <div style={{
          background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
          color: '#FFFFFF',
          padding: '32px 36px',
          position: 'relative'
        }}>
          <button
            onClick={onClose}
            style={{ position: 'absolute', top: '20px', right: '20px', color: '#A9B89F' }}
          >
            <X size={20} />
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(169, 184, 159, 0.25)', color: '#A9B89F', padding: '4px 12px', borderRadius: 'var(--radius-full)', fontSize: '0.78rem', fontWeight: '700', marginBottom: '8px' }}>
            <CheckCircle2 size={14} color="#D4A373" /> Order Confirmed • ID: {order.id}
          </div>

          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.1rem', color: '#F6F2E9', lineHeight: '1.2' }}>
            Your Little World is Growing 🌱
          </h2>
          <p style={{ fontSize: '0.9rem', color: '#D4DDD7', marginTop: '4px' }}>
            Delivering to <strong>{order.deliveryAddress}</strong> ({order.deliverySlot})
          </p>
        </div>

        <div style={{ padding: '32px', maxHeight: '75vh', overflowY: 'auto' }}>
          
          {/* Swiggy-style Live Order Progress Tracker (Spec #34) */}
          <div style={{
            background: 'var(--bg-surface-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px',
            border: '1px solid var(--color-border)',
            marginBottom: '32px'
          }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '18px' }}>
              Live Delivery Status (Swiggy-Powered Dispatch)
            </h4>

            {/* Stepper tracker */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', position: 'relative' }} className="order-stepper">
              
              <div style={{ textAlign: 'center' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px auto', fontSize: '0.8rem', fontWeight: '700' }}>
                  ✓
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-forest)' }}>Order Placed</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>Verified</div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--color-forest)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px auto', fontSize: '0.8rem', fontWeight: '700' }}>
                  ✓
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-forest)' }}>Nursery Soil Packed</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>Fresh & Hydrated</div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--color-terracotta)', color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px auto', fontSize: '0.8rem', fontWeight: '700', animation: 'pulseGlow 2s infinite' }}>
                  🛵
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--color-terracotta)' }}>Out for Delivery</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>Electric Scooter</div>
              </div>

              <div style={{ textAlign: 'center', opacity: 0.5 }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#D2DCD5', color: '#5C5C5C', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px auto', fontSize: '0.8rem', fontWeight: '700' }}>
                  4
                </div>
                <div style={{ fontSize: '0.78rem', fontWeight: '600' }}>Delivered</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>To Society Tower</div>
              </div>

            </div>

            {order.gardenerBooked && (
              <div style={{ marginTop: '20px', padding: '12px 14px', background: 'var(--color-forest-pale)', borderRadius: 'var(--radius-sm)', fontSize: '0.82rem', color: 'var(--color-forest)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={16} color="var(--color-terracotta)" />
                <span>Certified Mali <strong>{order.gardener.name}</strong> is scheduled to visit your flat for installation.</span>
              </div>
            )}
          </div>

          {/* Post-Purchase Experience Guide (Spec #35) */}
          <div style={{ marginBottom: '28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span className="badge badge-sage">Post-Purchase Guide</span>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)' }}>
                "Your plants have arrived 🌱 — Let's get them settled"
              </h3>
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginBottom: '18px' }}>
              We have automatically synced your new plants to your personal <strong>My Garden</strong> dashboard so you never forget watering days.
            </p>

            {/* 3 Step Onboarding Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '14px' }}>
              
              <div style={{ background: 'var(--bg-surface-subtle)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>📦</div>
                <h5 style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>1. Gentle Unboxing</h5>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                  Remove transit paper sleeves gently. Do not disturb the root ball for the first 48 hours.
                </p>
              </div>

              <div style={{ background: 'var(--bg-surface-subtle)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>☀️</div>
                <h5 style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>2. Acclimatization</h5>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                  Place in bright indirect light for 3 days before moving to direct balcony sun.
                </p>
              </div>

              <div style={{ background: 'var(--bg-surface-subtle)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>💧</div>
                <h5 style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>3. First Drink</h5>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                  Water only if top 2 inches of soil feel bone dry to the touch.
                </p>
              </div>

            </div>
          </div>

          {/* Primary CTA: Go to My Garden Dashboard */}
          <div style={{ textAlign: 'center', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
            <button
              onClick={handleGoToGarden}
              className="btn btn-primary btn-lg"
              style={{ padding: '16px 36px' }}
            >
              <Droplets size={18} /> Open My Garden & Track Care Schedules <ArrowRight size={16} />
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
