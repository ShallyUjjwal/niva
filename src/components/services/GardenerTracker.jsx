import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { 
  X, 
  MapPin, 
  Phone, 
  MessageSquare, 
  Star, 
  Clock, 
  CheckCircle, 
  ShieldCheck, 
  Navigation,
  Sparkles
} from 'lucide-react';

export default function GardenerTracker() {
  const { 
    isGardenerTrackerOpen, 
    setIsGardenerTrackerOpen, 
    activeGardenerBooking, 
    currentSociety, 
    currentCity,
    showToast 
  } = useGarden();

  const [eta, setEta] = useState(18);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    { sender: 'gardener', text: 'Namaste! I am on my electric scooter with the potting soil and organic neem spray.' },
    { sender: 'gardener', text: 'Will enter via Gate 2 of your society.' }
  ]);
  const [userMsg, setUserMsg] = useState('');

  // Simulate ETA decreasing slightly
  useEffect(() => {
    if (eta > 2) {
      const timer = setInterval(() => setEta(e => Math.max(2, e - 1)), 20000);
      return () => clearInterval(timer);
    }
  }, [eta]);

  if (!isGardenerTrackerOpen || !activeGardenerBooking) return null;

  const gardener = activeGardenerBooking.gardener;

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!userMsg.trim()) return;
    setChatMessages(prev => [...prev, { sender: 'user', text: userMsg }]);
    setUserMsg('');
    setTimeout(() => {
      setChatMessages(prev => [...prev, { sender: 'gardener', text: 'Noted! See you in a few minutes.' }]);
    }, 1200);
  };

  return (
    <div className="modal-overlay" onClick={() => setIsGardenerTrackerOpen(false)}>
      <div 
        className="modal-content modal-content-lg" 
        onClick={(e) => e.stopPropagation()}
        style={{ padding: 0, overflow: 'hidden' }}
      >
        {/* Header Bar */}
        <div style={{
          padding: '18px 24px',
          background: 'var(--color-forest-dark)',
          color: '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="badge badge-sage">Live Dispatch</span>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: '#F6F2E9' }}>
              Your Gardener is on the way
            </h3>
          </div>

          <button onClick={() => setIsGardenerTrackerOpen(false)} style={{ color: '#A9B89F' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.2fr 1fr',
          minHeight: '480px'
        }} className="tracker-grid">

          {/* Left: Animated Map Simulation */}
          <div style={{
            background: '#E5E9E2',
            position: 'relative',
            minHeight: '340px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden'
          }}>
            {/* Map Roads Vector Simulation */}
            <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.4 }} viewBox="0 0 400 400">
              <path d="M 50,0 Q 150,200 350,400" stroke="#8DA293" strokeWidth="24" fill="none" />
              <path d="M 0,220 Q 200,180 400,280" stroke="#CBD8CF" strokeWidth="18" fill="none" />
              <path d="M 280,0 L 280,400" stroke="#FFFFFF" strokeWidth="12" fill="none" />
            </svg>

            {/* Destination Pin (User Society) */}
            <div style={{
              position: 'absolute',
              top: '25%',
              right: '25%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              zIndex: 3
            }}>
              <div style={{
                background: 'var(--color-forest)',
                color: '#FFF',
                padding: '4px 10px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.72rem',
                fontWeight: '700',
                boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                whiteSpace: 'nowrap',
                marginBottom: '4px'
              }}>
                📍 {currentSociety.name.split(',')[0]}
              </div>
              <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: 'var(--color-forest)', border: '2px solid #FFF' }} />
            </div>

            {/* Moving Gardener Pin */}
            <div style={{
              position: 'absolute',
              bottom: '30%',
              left: '35%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              zIndex: 4,
              animation: 'floatGentle 3s ease-in-out infinite'
            }}>
              <div style={{
                background: 'var(--color-terracotta)',
                color: '#FFF',
                padding: '4px 12px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.75rem',
                fontWeight: '800',
                boxShadow: '0 4px 14px rgba(155, 94, 60, 0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                marginBottom: '4px'
              }}>
                🛵 Ramesh (ETA {eta} mins)
              </div>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: '#FFFFFF',
                border: '3px solid var(--color-terracotta)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(0,0,0,0.25)'
              }}>
                <Navigation size={18} color="var(--color-terracotta)" />
              </div>
            </div>

            {/* Bottom Live Route Status Bar */}
            <div style={{
              position: 'absolute',
              bottom: '16px',
              left: '16px',
              right: '16px',
              background: 'rgba(255, 255, 255, 0.94)',
              backdropFilter: 'blur(8px)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: 'var(--shadow-md)',
              zIndex: 5
            }}>
              <div>
                <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', fontWeight: '700' }}>
                  Current Location
                </span>
                <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)' }}>
                  {gardener.currentLocation}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--color-terracotta)' }}>
                  {eta} Mins
                </span>
              </div>
            </div>

          </div>

          {/* Right: Gardener Profile, Service Details & Chat */}
          <div style={{
            padding: '28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'var(--bg-surface)'
          }}>
            <div>
              {/* Profile Row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px' }}>
                <img
                  src={gardener.photo}
                  alt={gardener.name}
                  style={{ width: '64px', height: '64px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--color-forest)' }}
                />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <h4 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-forest)' }}>
                      {gardener.name}
                    </h4>
                    <ShieldCheck size={16} color="var(--color-forest)" />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', marginTop: '2px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', color: '#D4A373', fontWeight: '700' }}>
                      <Star size={13} fill="#D4A373" /> {gardener.rating}
                    </span>
                    <span style={{ color: 'var(--color-charcoal-muted)' }}>• {gardener.visits}</span>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-light)', marginTop: '2px' }}>
                    {gardener.vehicle}
                  </div>
                </div>
              </div>

              {/* Call & Chat Action buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '20px' }}>
                <button
                  onClick={() => showToast('Calling Ramesh...', 'Connecting to +91 98184 21901')}
                  className="btn btn-secondary btn-sm"
                  style={{ justifyContent: 'center' }}
                >
                  <Phone size={14} /> Call Mali
                </button>
                <button
                  onClick={() => setChatOpen(!chatOpen)}
                  className="btn btn-sage btn-sm"
                  style={{ justifyContent: 'center', fontWeight: '700' }}
                >
                  <MessageSquare size={14} /> {chatOpen ? 'Hide Chat' : 'Chat with Mali'}
                </button>
              </div>

              {/* Chat Window Toggle */}
              {chatOpen && (
                <div style={{
                  background: 'var(--bg-surface-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '14px',
                  border: '1px solid var(--color-border)',
                  marginBottom: '18px'
                }}>
                  <div style={{ maxHeight: '120px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '10px' }}>
                    {chatMessages.map((m, idx) => (
                      <div
                        key={idx}
                        style={{
                          alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                          background: m.sender === 'user' ? 'var(--color-forest)' : '#FFFFFF',
                          color: m.sender === 'user' ? '#FFFFFF' : 'var(--color-charcoal)',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          fontSize: '0.78rem',
                          maxWidth: '85%'
                        }}
                      >
                        {m.text}
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleSendChat} style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      value={userMsg}
                      onChange={(e) => setUserMsg(e.target.value)}
                      placeholder="Type a quick note..."
                      style={{ flex: 1, padding: '6px 10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--color-border)', fontSize: '0.78rem', outline: 'none' }}
                    />
                    <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '6px 12px' }}>
                      Send
                    </button>
                  </form>
                </div>
              )}

              {/* Service Specs */}
              <div style={{
                background: 'var(--bg-surface-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '14px',
                border: '1px solid var(--color-border)'
              }}>
                <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-light)', textTransform: 'uppercase', fontWeight: '700', marginBottom: '4px' }}>
                  Booking Details
                </div>
                <div style={{ fontWeight: '700', fontSize: '0.92rem', color: 'var(--color-forest)' }}>
                  {activeGardenerBooking.service?.title || 'Balcony Garden Makeover'}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                  Scheduled: {activeGardenerBooking.date} • {activeGardenerBooking.timeSlot}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                  Address: {activeGardenerBooking.address}
                </div>
              </div>
            </div>

            {/* Done button */}
            <div style={{ paddingTop: '16px', borderTop: '1px solid var(--color-border)', marginTop: '16px' }}>
              <button
                onClick={() => setIsGardenerTrackerOpen(false)}
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                Close Tracking View
              </button>
            </div>

          </div>

        </div>
      </div>

      <style>{`
        @media (max-width: 860px) {
          .tracker-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
