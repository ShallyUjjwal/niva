import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { Heart, ShieldCheck, Truck, Sparkles, Mail, ArrowRight, Share2, Globe, MessageCircle } from 'lucide-react';
import { NivaSymbol } from '../brand/NivaLogo';

export default function Footer() {
  const { setActiveTab, setIsWishlistOpen } = useGarden();

  return (
    <footer style={{
      background: 'var(--color-forest-dark)',
      color: '#E4ECE7',
      paddingTop: '64px',
      paddingBottom: '40px',
      marginTop: '60px',
      borderTop: '1px solid rgba(255, 255, 255, 0.08)'
    }}>
      <div className="container">
        
        {/* Brand Promise Row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
          gap: '24px',
          paddingBottom: '48px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          marginBottom: '48px'
        }}>
          <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Truck size={20} color="#A9B89F" />
            </div>
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: '700', color: '#FFF' }}>Potted in Organic Soil</h4>
              <p style={{ fontSize: '0.8rem', color: '#9EAEA2', marginTop: '4px' }}>
                Delivered ready-to-grow. No messy repotting or root disturbance.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <ShieldCheck size={20} color="#A9B89F" />
            </div>
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: '700', color: '#FFF' }}>14-Day Transit Guarantee</h4>
              <p style={{ fontSize: '0.8rem', color: '#9EAEA2', marginTop: '4px' }}>
                If your plant arrives damaged or dies in 14 days, free replacement.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Sparkles size={20} color="#A9B89F" />
            </div>
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: '700', color: '#FFF' }}>Certified Mali Visits</h4>
              <p style={{ fontSize: '0.8rem', color: '#9EAEA2', marginTop: '4px' }}>
                On-demand balcony makeover and pruning at your doorstep.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Heart size={20} color="#A9B89F" />
            </div>
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: '700', color: '#FFF' }}>Society Green Clubs</h4>
              <p style={{ fontSize: '0.8rem', color: '#9EAEA2', marginTop: '4px' }}>
                Connect with plant parents in your apartment society.
              </p>
            </div>
          </div>
        </div>

        {/* Main Footer Columns */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '2fr 1fr 1fr 1.5fr',
          gap: '40px',
          marginBottom: '48px'
        }} className="footer-grid">
          
          {/* Col 1: Brand story */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <NivaSymbol size={36} radius={10} />
              <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', color: '#FFF', letterSpacing: '0.08em', fontWeight: 700 }}>
                NIVA
              </span>
            </div>
            <p style={{ fontSize: '0.88rem', color: '#9EAEA2', lineHeight: '1.6', maxWidth: '320px' }}>
              "Everything you need to grow your little world."
              The modern Indian lifestyle platform reimagining urban balconies, terraces, and living spaces.
            </p>
            <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
              <a href="#community" style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFF' }}>
                <Globe size={17} />
              </a>
              <a href="#community" style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFF' }}>
                <MessageCircle size={17} />
              </a>
              <a href="#community" style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFF' }}>
                <Share2 size={17} />
              </a>
            </div>
          </div>

          {/* Col 2: Signature Features */}
          <div>
            <h5 style={{ color: '#FFF', fontSize: '0.9rem', fontWeight: '700', marginBottom: '16px', letterSpacing: '0.04em' }}>
              EXPERIENCE
            </h5>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.84rem' }}>
              <li>
                <button onClick={() => setActiveTab('builder')} style={{ color: '#A9B89F', textAlign: 'left' }}>
                  🌱 Build My Garden
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('community')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  🖼️ Shop This Garden Look
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('my-garden')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  💧 Plant Care Dashboard
                </button>
              </li>
              <li>
                <button onClick={() => setIsWishlistOpen(true)} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  ❤️ Saved Wishlist
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('community')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  👥 Society Plant Exchange
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('services')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  🛵 Book Urban Gardener
                </button>
              </li>
            </ul>
          </div>

          {/* Col 3: Categories */}
          <div>
            <h5 style={{ color: '#FFF', fontSize: '0.9rem', fontWeight: '700', marginBottom: '16px', letterSpacing: '0.04em' }}>
              URBAN CATALOG
            </h5>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.84rem' }}>
              <li>
                <button onClick={() => setActiveTab('shop')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  Balcony Plants
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('shop')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  Low Light Houseplants
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('seeds')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  Heirloom Herb Seeds
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('shop')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  Khurja Terracotta Pots
                </button>
              </li>
              <li>
                <button onClick={() => setActiveTab('shop')} style={{ color: '#9EAEA2', textAlign: 'left' }}>
                  Lightweight Balcony Soil
                </button>
              </li>
            </ul>
          </div>

          {/* Col 4: Newsletter */}
          <div>
            <h5 style={{ color: '#FFF', fontSize: '0.9rem', fontWeight: '700', marginBottom: '12px', letterSpacing: '0.04em' }}>
              THE URBAN GROWER DISPATCH
            </h5>
            <p style={{ fontSize: '0.8rem', color: '#9EAEA2', marginBottom: '14px', lineHeight: '1.5' }}>
              Join 18,000+ Indian apartment growers. Weekly care tips for monsoon & Delhi heatwaves.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="email"
                placeholder="Enter your email"
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  color: '#FFF',
                  fontSize: '0.84rem',
                  outline: 'none'
                }}
              />
              <button
                className="btn btn-sage btn-sm"
                style={{ padding: '0 16px', borderRadius: 'var(--radius-md)' }}
              >
                <ArrowRight size={16} />
              </button>
            </div>
          </div>

        </div>

        {/* Bottom copyright */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          paddingTop: '24px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          fontSize: '0.78rem',
          color: '#7D8F83'
        }}>
          <div>
            © 2026 NIVA Living Technologies Pvt. Ltd. • Delivering across Noida, Delhi NCR, Bengaluru & Mumbai.
          </div>
          <div>
            "The place where India grows its gardens."
          </div>
        </div>

      </div>

      <style>{`
        @media (max-width: 900px) {
          .footer-grid {
            grid-template-columns: 1fr 1fr !important;
          }
        }
        @media (max-width: 600px) {
          .footer-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </footer>
  );
}
