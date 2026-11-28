import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { NivaSymbol } from '../brand/NivaLogo';
import {
  LayoutDashboard, Store, Users, ShoppingBag, Tags, FileWarning,
  Menu, X, LogOut, CreditCard, Settings, MessageSquare, Sprout, Wallet,
} from 'lucide-react';

const NAV = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'listings', label: 'Plants', icon: Sprout },
  { id: 'vendors', label: 'Vendors', icon: Store },
  { id: 'users', label: 'Customers', icon: Users },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'settlements', label: 'Settlements', icon: Wallet },
  { id: 'categories', label: 'Categories', icon: Tags },
  { id: 'community', label: 'Community', icon: MessageSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

// Business console for platform admins: sidebar on desktop, drawer on mobile.
// Deliberately shares the VendorShell layout pattern (one system, two portals).
export default function AdminShell({ page, onNavigate, children }) {
  const { user, logoutUser } = useGarden();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const current = NAV.some(n => n.id === page) ? page : 'overview';

  const go = (id) => {
    setDrawerOpen(false);
    onNavigate(id);
  };

  const navList = (
    <nav style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
      {NAV.map(({ id, label, icon: Icon }) => {
        const active = id === current;
        return (
          <button
            key={id}
            onClick={() => go(id)}
            style={{
              display: 'flex', alignItems: 'center', gap: '11px',
              padding: '10px 14px', borderRadius: 'var(--radius-md)',
              fontSize: '0.9rem', fontWeight: active ? 700 : 500,
              color: active ? '#fff' : 'rgba(255,255,255,0.72)',
              background: active ? 'rgba(255,255,255,0.14)' : 'transparent',
              border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%',
            }}
          >
            <Icon size={17} /> {label}
          </button>
        );
      })}
    </nav>
  );

  const brand = (
    <div style={{ padding: '20px 16px 14px', borderBottom: '1px solid rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', gap: 10 }}>
      <NivaSymbol size={30} radius={8} />
      <div>
        <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', letterSpacing: '0.06em', lineHeight: 1 }}>NIVA</div>
        <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.55)', marginTop: 2, letterSpacing: '0.14em' }}>
          ADMIN CONSOLE
        </div>
      </div>
    </div>
  );

  const footer = (
    <div style={{ padding: '14px 16px', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#fff', marginBottom: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {user?.email || 'Admin'}
      </div>
      <button
        onClick={() => { setDrawerOpen(false); logoutUser?.(); }}
        style={{
          display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.8rem', fontWeight: 600,
          color: 'rgba(255,255,255,0.75)', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0,
        }}
      >
        <LogOut size={14} /> Sign out
      </button>
    </div>
  );

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f4f2ec' }}>
      <aside
        className="admin-sidebar"
        style={{
          display: 'flex', flexDirection: 'column', width: '240px', flexShrink: 0,
          background: 'linear-gradient(180deg, #263238 0%, #1c262b 100%)',
          position: 'sticky', top: 0, height: '100vh', overflowY: 'auto',
        }}
      >
        {brand}
        <div style={{ padding: '12px 10px', flex: 1, display: 'flex', flexDirection: 'column' }}>{navList}</div>
        {footer}
      </aside>

      <div className="admin-shell-main" style={{ flex: 1, minWidth: 0 }}>
        <div
          className="admin-mobile-bar"
          style={{
            display: 'none', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 16px', background: '#263238', position: 'sticky', top: 0, zIndex: 60,
          }}
        >
          <button
            onClick={() => setDrawerOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'transparent', border: 'none', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.9rem' }}
          >
            <Menu size={20} /> {NAV.find(n => n.id === current)?.label}
          </button>
          <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.78rem' }}>NIVA Admin</span>
        </div>

        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1100, display: 'flex' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ width: '260px', background: '#263238', height: '100%', display: 'flex', flexDirection: 'column' }}
            >
              <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '10px' }}>
                <button onClick={() => setDrawerOpen(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
                  <X size={20} />
                </button>
              </div>
              {brand}
              <div style={{ padding: '12px 10px', flex: 1, display: 'flex', flexDirection: 'column' }}>{navList}</div>
              {footer}
            </div>
          </div>
        )}

        <main style={{ padding: '26px clamp(14px, 4vw, 34px) 60px', maxWidth: '1100px', margin: '0 auto', width: '100%' }}>
          {children}
        </main>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .admin-sidebar { display: none !important; }
          .admin-mobile-bar { display: flex !important; }
        }
      `}</style>
    </div>
  );
}
