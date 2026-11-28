import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { NivaSymbol } from '../brand/NivaLogo';
import { VENDOR_PAGES } from '../../routes';
import { navigateToHash } from '../../lib/router';
import {
  LayoutDashboard, Leaf, ShoppingBag,
  Store, Settings, Menu, X, LogOut, Wrench, Camera, Eye, Wallet,
} from 'lucide-react';

// Business console for vendors: fixed sidebar on desktop, drawer on mobile.
// The customer navbar must never appear inside the vendor portal.

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'earnings', label: 'Earnings', icon: Wallet },
  { id: 'products', label: 'Listings', icon: Leaf },
  { id: 'services', label: 'My Services', icon: Wrench },
  { id: 'installers', label: 'Installers', icon: Wrench },
  { id: 'store', label: 'Storefront', icon: Store },
  { id: 'show-your-work', label: 'Show Your Work', icon: Camera },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function VendorShell({ page, children, onNavigate, onLogout, vendorName }) {
  const { user, vendor, showToast } = useGarden();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const current = VENDOR_PAGES.has(page) && page !== 'login' && page !== 'register' ? page : 'dashboard';

  const go = (id) => {
    setDrawerOpen(false);
    onNavigate(id);
  };

  // Sign-out is owned by VendorPortal: it clears the vendor session, clears
  // the JWT (via vendorsApi.vendorLogout) and routes to the vendor login door.
  const handleLogout = () => {
    setDrawerOpen(false);
    onLogout?.();
  };

  // Prefer the portal's vendor-session business name; the context user can be
  // a stale customer session (e.g. after logging into the vendor portal), so
  // it must never become the store identity.
  const storeName = vendorName || vendor?.businessName || user?.fullName || user?.email || 'NIVA Vendor';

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
        <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', letterSpacing: '0.06em', lineHeight: 1 }}>
          NIVA
        </div>
        <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.55)', marginTop: 2, letterSpacing: '0.14em' }}>
          VENDOR CONSOLE
        </div>
      </div>
    </div>
  );

  const storeChip = (
    <div style={{ padding: '14px 16px', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#fff', marginBottom: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {storeName}
      </div>
      <button
        onClick={handleLogout}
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
    <div style={{ display: 'flex', minHeight: 'calc(100vh - 70px)', background: '#f7f5ef' }}>
      {/* Desktop sidebar */}
      <aside
        className="vendor-sidebar"
        style={{
          display: 'flex', flexDirection: 'column', width: '240px', flexShrink: 0,
          background: 'linear-gradient(180deg, #1d3a2a 0%, #16301f 100%)',
          position: 'sticky', top: '70px', height: 'calc(100vh - 70px)', overflowY: 'auto',
        }}
      >
        {brand}
        <div style={{ padding: '12px 10px', flex: 1, display: 'flex', flexDirection: 'column' }}>
          {navList}
          {/* §13: Customer View — see the marketplace exactly as a customer
              does (reuses the real customer UI; no duplication). */}
          <button
            onClick={() => { setDrawerOpen(false); navigateToHash('#/'); }}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, marginTop: 10,
              padding: '10px 14px', borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem', fontWeight: 600, color: 'rgba(255,255,255,0.72)',
              background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left',
            }}
          >
            <Eye size={16} /> Customer View
          </button>
        </div>
        {storeChip}
      </aside>

      {/* Mobile drawer trigger + overlay */}
      <div className="vendor-shell-main" style={{ flex: 1, minWidth: 0 }}>
        <div
          className="vendor-mobile-bar"
          style={{
            display: 'none', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 16px', background: '#1d3a2a', position: 'sticky', top: 0, zIndex: 60,
          }}
        >
          <button
            onClick={() => setDrawerOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'transparent', border: 'none', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.9rem' }}
          >
            <Menu size={20} /> {NAV.find(n => n.id === current)?.label}
          </button>
          <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.78rem' }}>NIVA Vendor</span>
        </div>

        {drawerOpen && (
          <div
            onClick={() => setDrawerOpen(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1100, display: 'flex' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '260px', background: '#1d3a2a', height: '100%', display: 'flex',
                flexDirection: 'column', animation: 'none',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '10px' }}>
                <button onClick={() => setDrawerOpen(false)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}>
                  <X size={20} />
                </button>
              </div>
              {brand}
              <div style={{ padding: '12px 10px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                {navList}
              </div>
              {storeChip}
            </div>
          </div>
        )}

        <main style={{ padding: '26px clamp(14px, 4vw, 34px) 60px', maxWidth: '1100px', margin: '0 auto', width: '100%' }}>
          {children}
        </main>
      </div>

      {/* Responsive: sidebar ↔ drawer */}
      <style>{`
        @media (max-width: 900px) {
          .vendor-sidebar { display: none !important; }
          .vendor-mobile-bar { display: flex !important; }
        }
      `}</style>
    </div>
  );
}
