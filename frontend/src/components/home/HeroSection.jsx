import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { Sparkles, ArrowRight, Compass, MapPin, ShieldCheck, Truck, Star } from 'lucide-react';

export default function HeroSection() {
  const { setActiveTab, currentCity, currentSociety, setIsLocationModalOpen } = useGarden();

  return (
    <section style={{ position: 'relative', overflow: 'hidden', padding: '24px 0 48px 0' }}>
      <div className="container">
        
        {/* Main Hero Card */}
        <div style={{
          position: 'relative',
          borderRadius: 'var(--radius-xl)',
          overflow: 'hidden',
          background: 'linear-gradient(135deg, #183A2A 0%, #0E2419 100%)',
          color: '#FFFFFF',
          minHeight: '520px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '48px 48px',
          boxShadow: 'var(--shadow-xl)',
          border: '1px solid rgba(255, 255, 255, 0.1)'
        }} className="hero-box">

          {/* Background Decorative Plant Image Overlay */}
          <div style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            width: '60%',
            backgroundImage: 'url("https://images.unsplash.com/photo-1592150621744-aca64f48394a?auto=format&fit=crop&w=1400&q=85")',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            opacity: 0.62,
            mixBlendMode: 'luminosity',
            maskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%)',
            WebkitMaskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.85) 45%, black 100%)',
            pointerEvents: 'none'
          }} className="hero-bg-overlay" />

          {/* Top Row: Floating location & live badge */}
          <div style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            {/* Location Selector Pill */}
            <button
              onClick={() => setIsLocationModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(255, 255, 255, 0.14)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                padding: '8px 16px',
                borderRadius: 'var(--radius-full)',
                color: '#F6F2E9',
                fontSize: '0.84rem',
                cursor: 'pointer',
                transition: 'all 0.2s ease'
              }}
            >
              <MapPin size={14} color="#D4A373" />
              <span>Delivering to: <strong>{currentSociety?.name ? currentSociety.name.split(',')[0] : currentCity.name}</strong></span>
              <span style={{ fontSize: '0.72rem', color: '#A9B89F', background: 'rgba(0,0,0,0.25)', padding: '2px 8px', borderRadius: 'var(--radius-full)' }}>
                4h Delivery
              </span>
            </button>

            {/* Social Proof Pill */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(255, 255, 255, 0.1)',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.78rem',
              color: '#E4ECE7'
            }} className="hide-on-mobile">
              <div style={{ display: 'flex', color: '#D4A373' }}>
                {[...Array(5)].map((_, i) => <Star key={i} size={12} fill="#D4A373" />)}
              </div>
              <span>4.9★ Rated by 12,000+ Society Residents</span>
            </div>
          </div>

          {/* Hero Main Copy & CTAs */}
          <div style={{ position: 'relative', zIndex: 2, maxWidth: '640px', margin: '40px 0' }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(169, 184, 159, 0.2)',
              color: '#A9B89F',
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              fontSize: '0.82rem',
              fontWeight: '700',
              marginBottom: '18px',
              letterSpacing: '0.04em',
              textTransform: 'uppercase'
            }}>
              <Sparkles size={14} color="#D4A373" /> Urban Gardening Reimagined
            </div>

            <h1 style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 'clamp(2.5rem, 5vw, 4.2rem)',
              lineHeight: '1.08',
              letterSpacing: '-0.02em',
              color: '#F6F2E9',
              marginBottom: '18px'
            }}>
              Grow a little wild.
            </h1>

            <p style={{
              fontSize: 'clamp(1rem, 1.8vw, 1.25rem)',
              color: '#D4DDD7',
              lineHeight: '1.5',
              marginBottom: '32px',
              fontWeight: '400'
            }}>
              Plants, seeds, ideas and everything you need to make your apartment balcony or living room greener.
            </p>

            {/* CTAs */}
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
              <button
                onClick={() => setActiveTab('shop')}
                className="btn btn-sage btn-lg"
                style={{
                  background: '#F6F2E9',
                  color: 'var(--color-forest)',
                  fontWeight: '700',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
                }}
              >
                Explore Plants <ArrowRight size={18} />
              </button>

              <button
                onClick={() => setActiveTab('inspo')}
                className="btn btn-secondary btn-lg"
                style={{
                  background: 'rgba(255, 255, 255, 0.12)',
                  borderColor: 'rgba(255, 255, 255, 0.25)',
                  color: '#FFFFFF',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <Compass size={18} /> Get Garden Ideas
              </button>

              <button
                onClick={() => setActiveTab('builder')}
                className="btn btn-terracotta btn-lg"
                style={{
                  boxShadow: '0 8px 24px rgba(155, 94, 60, 0.4)',
                }}
              >
                <Sparkles size={18} /> Build My Garden
              </button>
            </div>
          </div>

          {/* Bottom Hero Trust Highlights */}
          <div style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            alignItems: 'center',
            gap: '24px',
            flexWrap: 'wrap',
            paddingTop: '24px',
            borderTop: '1px solid rgba(255, 255, 255, 0.12)',
            fontSize: '0.84rem',
            color: '#B5C4B9'
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Truck size={15} color="#A9B89F" /> Potted in Organic Soil
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={15} color="#A9B89F" /> 14-Day Free Replacement
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={15} color="#A9B89F" /> Certified Mali Installation Available
            </span>
          </div>

        </div>

      </div>

      <style>{`
        @media (max-width: 768px) {
          .hero-box {
            padding: 28px 20px !important;
            min-height: auto !important;
          }
          .hero-bg-overlay {
            width: 100% !important;
            opacity: 0.35 !important;
          }
        }
      `}</style>
    </section>
  );
}
