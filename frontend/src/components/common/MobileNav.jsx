import React, { useState, useRef, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { Compass, Users, Droplets, User as UserIcon, LogIn, LogOut, Package, Heart, UserCog } from 'lucide-react';
import { NivaGlyph } from '../brand/NivaLogo';

// Final MVP mobile navigation: EXPLORE | COMMUNITY | BUILD ★ | GARDEN | ACCOUNT
// Orders/wishlist/profile live inside ACCOUNT — no extra nav items.
export default function MobileNav() {
  const {
    activeTab, setActiveTab, myGardenPlants, user,
    setIsAuthModalOpen, setIsProfileModalOpen, setIsWishlistOpen, logoutUser,
  } = useGarden();
  const [acctOpen, setAcctOpen] = useState(false);
  const acctRef = useRef(null);

  const plantsNeedingWater = myGardenPlants.filter(p => p.lastWateredDaysAgo >= p.waterEveryDays - 1);
  const isAcctActive = activeTab === 'orders';

  useEffect(() => {
    if (!acctOpen) return;
    const onDoc = (e) => {
      if (acctRef.current && !acctRef.current.contains(e.target)) setAcctOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [acctOpen]);

  const linkStyle = (active) => ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '3px',
    color: active ? 'var(--color-forest)' : 'var(--color-charcoal-muted)',
    fontSize: '0.66rem',
    fontWeight: active ? '700' : '500',
    background: 'none',
    border: 'none',
    padding: '4px 2px',
    cursor: 'pointer',
  });

  const accountItems = user
    ? [
        { icon: <UserCog size={15} />, label: 'My Profile', onClick: () => { setAcctOpen(false); setIsProfileModalOpen(true); } },
        { icon: <Package size={15} />, label: 'My Orders', onClick: () => { setAcctOpen(false); setActiveTab('orders'); } },
        { icon: <Heart size={15} />, label: 'My Wishlist', onClick: () => { setAcctOpen(false); setIsWishlistOpen(true); } },
        { icon: <LogOut size={15} />, label: 'Log Out', onClick: () => { setAcctOpen(false); logoutUser(); } },
      ]
    : [
        { icon: <LogIn size={15} />, label: 'Log In / Sign Up', onClick: () => { setAcctOpen(false); setIsAuthModalOpen(true); } },
      ];
  if (user?.role === 'vendor') accountItems.push({ icon: <UserCog size={15} />, label: 'Vendor Portal', onClick: () => { setAcctOpen(false); setActiveTab('vendor-portal'); } });
  if (user?.role === 'admin') accountItems.push({ icon: <UserCog size={15} />, label: 'Admin Dashboard', onClick: () => { setAcctOpen(false); setActiveTab('admin'); } });

  return (
    <div style={{
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      height: '66px',
      background: 'rgba(246, 242, 233, 0.96)',
      backdropFilter: 'blur(14px)',
      borderTop: '1px solid rgba(24, 58, 42, 0.1)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'space-around',
      zIndex: 890,
      padding: '0 8px',
      boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.05)'
    }} className="mobile-nav-bar">

      {/* 1. EXPLORE — discover plants + vendors */}
      <button
        onClick={() => setActiveTab('shop')}
        style={linkStyle(activeTab === 'shop')}
      >
        <Compass size={19} />
        <span>Explore</span>
      </button>

      {/* 2. INSPO — the combined Community + Inspiration destination */}
      <button
        onClick={() => setActiveTab('community')}
        style={linkStyle(activeTab === 'community')}
      >
        <Users size={19} />
        <span>Inspo</span>
      </button>

      {/* 3. Center elevated CTA: BUILD ★ */}
      <button
        onClick={() => setActiveTab('builder')}
        style={{
          position: 'relative',
          top: '-16px',
          width: '54px',
          height: '54px',
          borderRadius: '50%',
          background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-light) 100%)',
          color: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 6px 18px rgba(24, 58, 42, 0.38)',
          border: '3px solid #F6F2E9',
          transition: 'all 0.2s ease',
        }}
        aria-label="Build your garden"
      >
        <NivaGlyph size={22} style={{ marginTop: '2px' }} />
        <span style={{ fontSize: '0.6rem', fontWeight: '800', marginTop: '1px' }}>BUILD</span>
      </button>

      {/* 4. GARDEN */}
      <button
        onClick={() => setActiveTab('my-garden')}
        style={{ ...linkStyle(activeTab === 'my-garden'), position: 'relative' }}
      >
        <Droplets size={19} />
        <span>Garden</span>
        {plantsNeedingWater.length > 0 && (
          <span style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: 'var(--color-terracotta)',
            position: 'absolute',
            top: '0',
            right: '12px'
          }} />
        )}
      </button>

      {/* 5. ACCOUNT — profile menu (orders, wishlist, settings, logout) */}
      <div ref={acctRef} style={{ position: 'relative', display: 'flex' }}>
        <button
          onClick={() => setAcctOpen(o => !o)}
          style={{ ...linkStyle(isAcctActive || acctOpen) }}
          title={user ? (user.fullName || user.email) : 'Log in / Sign up'}
        >
          <UserIcon size={19} />
          <span>Account</span>
          {user && (
            <span style={{
              position: 'absolute', top: '2px', right: '4px',
              width: '7px', height: '7px', borderRadius: '50%',
              background: 'var(--color-forest)', border: '1.5px solid #F6F2E9'
            }} />
          )}
        </button>
        {acctOpen && (
          <div style={{
            position: 'absolute', right: -4, bottom: 'calc(100% + 12px)', zIndex: 950, minWidth: 190,
            background: '#fff', border: '1px solid var(--color-border)', borderRadius: 12,
            boxShadow: '0 12px 32px rgba(0,0,0,0.18)', overflow: 'hidden', padding: 6,
            animation: 'scaleUp 160ms ease forwards',
          }} role="menu">
            {user && (
              <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--color-border)', fontSize: 12.5, color: '#64766b' }}>
                <div style={{ fontWeight: 700, color: '#1d2b22', fontSize: 13.5 }}>{user.fullName || user.email}</div>
                {user.fullName && <div>{user.email}</div>}
              </div>
            )}
            {accountItems.map(mi => (
              <button
                key={mi.label}
                role="menuitem"
                onClick={mi.onClick}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: '9px 10px',
                  background: 'none', border: 'none', fontSize: 13.5, fontWeight: 600,
                  color: '#1d2b22', borderRadius: 8, cursor: 'pointer',
                }}
                onMouseEnter={e => e.currentTarget.style.background = '#f2f7f3'}
                onMouseLeave={e => e.currentTarget.style.background = 'none'}
              >
                {mi.icon}
                {mi.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 768px) {
          .mobile-nav-bar {
            display: flex !important;
          }
        }
      `}</style>
    </div>
  );
}
