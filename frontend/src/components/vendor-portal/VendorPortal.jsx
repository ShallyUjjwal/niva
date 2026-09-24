import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { getVendorSession, vendorLogin, registerVendor, vendorLogout } from '../../lib/vendorsApi';
import VendorDashboard from './VendorDashboard';
import VendorShell from './VendorShell';
import { vendorPageFromHash, navigateToHash } from '../../lib/router';
import { vendorPageHash, VENDOR_PAGES } from '../../routes';
import { Store } from 'lucide-react';
import NivaLogo from '../brand/NivaLogo';

// ---------------------------------------------------------------------------
// Vendor portal = separate experience with its own chrome (VendorShell).
// URL model:  #/vendor/login · #/vendor/register · #/vendor/<page>
// Unauthenticated users always land on the login door.
// ---------------------------------------------------------------------------

function LoginDoor({ onSuccess, onSwitch, mode }) {
  const { setActiveTab } = useGarden();

  return (
    <div style={{ maxWidth: '520px', margin: '40px auto 80px', padding: '0 20px' }}>
      <button
        onClick={() => setActiveTab('home')}
        style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--color-forest)', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer' }}
      >
        ← Back to marketplace
      </button>

      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
        <div style={{ marginBottom: '14px', display: 'flex', justifyContent: 'center' }}>
          <NivaLogo size={52} radius={13} wordSize="1.35rem" wordColor="var(--color-forest)" />
        </div>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.7rem', color: 'var(--color-forest)', marginBottom: '6px' }}>
          {mode === 'register' ? 'Grow your nursery with NIVA' : 'Vendor Log In'}
        </h1>
        <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)' }}>
          {mode === 'register'
            ? 'Reach customers searching for plants near you.'
            : 'Manage your store, products, orders and customers.'}
        </p>
      </div>

      <div className="card-base" style={{ padding: '28px 26px' }}>
        {mode === 'register' ? (
          <RegisterForm onSuccess={onSuccess} onSwitch={onSwitch} />
        ) : (
          <LoginForm onSuccess={onSuccess} onSwitch={onSwitch} />
        )}
      </div>
    </div>
  );
}

function LoginForm({ onSuccess, onSwitch }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    setBusy(true);
    try {
      const result = await vendorLogin(email.trim(), password);
      // vendorLogin resolves with { success:false, error } instead of throwing.
      if (!result || result.success === false) {
        setError(result?.error || 'Login failed. Check your credentials and try again.');
        return;
      }
      // Unwrap { success, vendor } — consumers expect the vendor object itself.
      onSuccess(result.vendor || result);
    } catch (err) {
      setError(err.message || 'Login failed. Check your credentials and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <label style={labelStyle}>Email</label>
      <input
        style={inputStyle}
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@yourstore.com"
        autoComplete="email"
        required
      />

      <div style={{ marginTop: 14 }}>
        <label style={labelStyle}>Password</label>
        <div style={{ position: 'relative' }}>
          <input
            style={{ ...inputStyle, paddingRight: 64 }}
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            onClick={() => setShowPw(s => !s)}
            style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', padding: 4 }}
          >
            {showPw ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {error && (
        <p style={{ color: '#C62828', fontSize: '0.82rem', margin: '12px 0 0' }} role="alert">{error}</p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="btn btn-primary"
        style={{ width: '100%', marginTop: 18, padding: '12px', opacity: busy ? 0.7 : 1 }}
      >
        {busy ? 'Signing in…' : 'Sign in to portal'}
      </button>

      <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
        <button type="button" onClick={onSwitch} style={linkBtnStyle}>
          Create vendor account
        </button>
        <span style={{ color: 'var(--color-charcoal-muted)' }}>
          Customer? <button type="button" onClick={() => onSuccess(null)} style={linkBtnStyle}>Log in here</button>
        </span>
      </div>
    </form>
  );
}

function RegisterForm({ onSuccess, onSwitch }) {
  const [form, setForm] = useState({
    businessName: '', ownerName: '', email: '', password: '',
    phone: '', whatsapp: '', address: '', area: '', city: 'Noida', pincode: '',
    description: '', tagline: '', openingHours: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await registerVendor(form);
      // registerVendor resolves with { success:false, error } instead of throwing.
      if (!result || result.success === false) {
        setError(result?.error || 'Could not create your vendor account.');
        return;
      }
      // Unwrap { success, vendor } — consumers expect the vendor object itself.
      onSuccess(result.vendor || result);
    } catch (err) {
      setError(err.message || 'Could not create your vendor account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <label style={labelStyle}>Store name</label>
      <input style={inputStyle} value={form.businessName} onChange={update('businessName')} placeholder="e.g. Sunrise Nursery" required />

      <div style={{ marginTop: 12 }}>
        <label style={labelStyle}>Owner name</label>
        <input style={inputStyle} value={form.ownerName} onChange={update('ownerName')} placeholder="Your full name" required />
      </div>

      <div style={{ marginTop: 12, display: 'flex', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Email</label>
          <input style={inputStyle} type="email" value={form.email} onChange={update('email')} placeholder="you@yourstore.com" required />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Password</label>
          <input style={inputStyle} type="password" value={form.password} onChange={update('password')} placeholder="Create a password" required minLength={8} />
        </div>
        <div style={{ width: 140 }}>
          <label style={labelStyle}>Phone</label>
          <input style={inputStyle} value={form.phone} onChange={update('phone')} placeholder="+91 90000 00000" required />
        </div>
        <div style={{ width: 140 }}>
          <label style={labelStyle}>WhatsApp</label>
          <input style={inputStyle} value={form.whatsapp} onChange={update('whatsapp')} placeholder="Same as phone" />
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <label style={labelStyle}>Shop address</label>
        <input style={inputStyle} value={form.address} onChange={update('address')} placeholder="Shop no., street" required />
      </div>

      <div style={{ marginTop: 12, display: 'flex', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Area</label>
          <input style={inputStyle} value={form.area} onChange={update('area')} placeholder="e.g. Sector 62" required />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>City</label>
          <input style={inputStyle} value={form.city} onChange={update('city')} placeholder="City" required />
        </div>
        <div style={{ width: 140 }}>
          <label style={labelStyle}>Pincode</label>
          <input style={inputStyle} value={form.pincode} onChange={update('pincode')} placeholder="201301" />
        </div>
      </div>

      {error && (
        <p style={{ color: '#C62828', fontSize: '0.82rem', margin: '12px 0 0' }} role="alert">{error}</p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="btn btn-primary"
        style={{ width: '100%', marginTop: 18, padding: '12px', opacity: busy ? 0.7 : 1 }}
      >
        {busy ? 'Creating store…' : 'Create my store'}
      </button>

      <div style={{ marginTop: 14, textAlign: 'center', fontSize: '0.8rem' }}>
        <button type="button" onClick={onSwitch} style={linkBtnStyle}>
          Already have a store? Log in
        </button>
      </div>
    </form>
  );
}

// Map URL pages → dashboard sections (dashboard internals stay untouched).
const SECTION_MAP = {
  dashboard: 'overview',
  products: 'plants',
  orders: 'orders',
  enquiries: 'enquiries',
  reviews: 'reviews',
  analytics: 'overview',
  store: 'store',
  settings: 'store',
  installers: 'installers',
  'show-your-work': 'show-your-work',
};

export default function VendorPortal() {
  const { user, showToast, setActiveTab } = useGarden();
  const [vendor, setVendor] = useState(null);
  const [checkedSession, setCheckedSession] = useState(false);
  const [mode, setMode] = useState('login');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const existing = await getVendorSession();
      if (!cancelled && existing) setVendor(existing);
      if (!cancelled) setCheckedSession(true);
    })();
    return () => { cancelled = true; };
  }, []);

  // The hash can change while activeTab stays 'vendor-portal' (sub-page nav),
  // so this component tracks the vendor page itself.
  const [page, setPage] = useState(vendorPageFromHash() || 'dashboard');
  useEffect(() => {
    const on = () => setPage(vendorPageFromHash() || 'dashboard');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Deep links like #/vendor/orders for logged-out vendors → login door first.
  useEffect(() => {
    if (checkedSession && !vendor && VENDOR_PAGES.has(page) && page !== 'login' && page !== 'register') {
      setMode('login');
      navigateToHash('#/vendor/login');
    }
  }, [checkedSession, vendor, page]);

  if (!checkedSession) return null;

  if (!vendor) {
    return (
      <LoginDoor
        mode={page === 'register' ? 'register' : mode}
        onSuccess={(v) => {
          if (v === null) { setActiveTab('home'); return; } // "customer login" link
          // Defensive unwrap: accept either the vendor object or a legacy
          // { success, vendor } wrapper so the dashboard never receives a
          // shape without businessName/slug/id.
          setVendor(v && v.vendor ? v.vendor : v);
          navigateToHash(vendorPageHash('dashboard'));
        }}
        onSwitch={() => {
          setMode(m => (m === 'login' ? 'register' : 'login'));
          navigateToHash(mode === 'login' ? '#/vendor/register' : '#/vendor/login');
        }}
      />
    );
  }  // Authenticated: render the dashboard inside the business console shell.
  return (
    <VendorShell
      page={page}
      vendorName={vendor.businessName || vendor.business_name}
      onNavigate={(id) => navigateToHash(vendorPageHash(id))}
      onLogout={() => {
        vendorLogout();          // clears the JWT + cached user
        setVendor(null);        // clears the portal's vendor session
        navigateToHash('#/vendor/login');
        showToast('Signed out', 'You have signed out of your vendor account.');
      }}
    >
      <VendorDashboard
        vendor={vendor}
        onVendorUpdate={setVendor}
        onLogout={() => { setVendor(null); navigateToHash('#/vendor/login'); }}
        section={SECTION_MAP[page] || 'overview'}
      />
    </VendorShell>
  );
}

const inputStyle = {
  width: '100%', padding: '11px 13px', borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border)', fontSize: '0.9rem', background: '#fbfcfa', outline: 'none',
};
const labelStyle = {
  display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 6, color: 'var(--color-forest-dark, #24402f)',
};

const linkBtnStyle = {
  background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: '0.8rem',
};
