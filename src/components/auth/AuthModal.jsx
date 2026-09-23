import React, { useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { X, Mail, Lock, User as UserIcon, Phone, Store, Eye, EyeOff } from 'lucide-react';
import { NivaSymbol } from '../brand/NivaLogo';
import { navigateToHash } from '../../lib/router';

const inputStyle = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid #e2e8e0',
  fontSize: '15px',
  background: '#fbfcfa',
  outline: 'none',
};

const labelStyle = {
  display: 'block',
  fontSize: '13px',
  fontWeight: 600,
  marginBottom: '6px',
  color: '#33443a',
};

export default function AuthModal() {
  const { isAuthModalOpen, setIsAuthModalOpen, login, signupCustomer, showToast, authModalMode, setAuthModalMode } = useGarden();
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // /login and /signup deep links set the context mode; adopt it each time
  // the modal opens (manual toggling inside stays local state).
  React.useEffect(() => {
    if (isAuthModalOpen && authModalMode) setMode(authModalMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthModalOpen, authModalMode]);

  if (!isAuthModalOpen) return null;

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await signupCustomer({ email, password, fullName, phone });
      }
      showToast('Welcome to NIVA! 🌱', mode === 'login' ? 'Logged in successfully.' : 'Account created.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => setIsAuthModalOpen(false)}>
      <div className="modal-content" style={{ maxWidth: 430, padding: 0, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        {/* Brand band */}
        <div style={{
          background: 'linear-gradient(160deg, var(--color-forest) 0%, #16301f 100%)',
          color: '#fff', padding: '26px 28px 22px', position: 'relative',
        }}>
          <button
            onClick={() => setIsAuthModalOpen(false)}
            style={{ position: 'absolute', top: 14, right: 14, background: 'rgba(255,255,255,0.12)', border: 'none', cursor: 'pointer', display: 'flex', borderRadius: '50%', padding: 6, color: '#fff' }}
            aria-label="Close"
          >
            <X size={16} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <NivaSymbol size={40} radius={12} />
            <span style={{ fontWeight: 800, letterSpacing: '0.12em', fontSize: 15 }}>NIVA</span>
          </div>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 24, fontWeight: 700 }}>
            {mode === 'login' ? 'Welcome to NIVA' : 'Join NIVA'}
          </h2>
          <p style={{ margin: '6px 0 0', color: 'rgba(255,255,255,0.78)', fontSize: 13.5 }}>
            {mode === 'login'
              ? 'Discover plants from local nurseries.'
              : 'Create an account to shop from nurseries near you.'}
          </p>
        </div>

        <div style={{ padding: '22px 28px 26px' }}>
          <form onSubmit={submit}>
            {mode === 'signup' && (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Full name</label>
                  <div style={{ position: 'relative' }}>
                    <UserIcon size={16} style={{ position: 'absolute', left: 12, top: 14, color: '#94a3b8' }} />
                    <input style={{ ...inputStyle, paddingLeft: 36 }} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Aarav Sharma" required />
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Phone (optional)</label>
                  <div style={{ position: 'relative' }}>
                    <Phone size={16} style={{ position: 'absolute', left: 12, top: 14, color: '#94a3b8' }} />
                    <input style={{ ...inputStyle, paddingLeft: 36 }} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" />
                  </div>
                </div>
              </>
            )}

            <div style={{ marginBottom: 12 }}>
              <label style={labelStyle}>Email</label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: 12, top: 14, color: '#94a3b8' }} />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  style={{ ...inputStyle, paddingLeft: 36 }}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={labelStyle}>Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => showToast('Password reset', 'Password reset is handled by your NIVA account administrator for now.', 'info')}
                    style={{ background: 'none', border: 'none', color: '#2d6a4f', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: 0, marginBottom: 6 }}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: 12, top: 14, color: '#94a3b8' }} />
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={mode === 'signup' ? 8 : 1}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  style={{ ...inputStyle, paddingLeft: 36, paddingRight: 62 }}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(s => !s)}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: '#64766b', padding: 4 }}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div style={{
                background: '#fdecea', color: '#b3261e', padding: '10px 12px',
                borderRadius: 8, fontSize: 13.5, marginBottom: 12, marginTop: 8,
              }} role="alert">{error}</div>
            )}

            <button
              type="submit"
              disabled={busy}
              style={{
                width: '100%', padding: '13px', borderRadius: 10, border: 'none', marginTop: 10,
                background: '#2d6a4f', color: '#fff', fontWeight: 700, fontSize: 15,
                cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.7 : 1,
              }}
            >
              {busy ? 'Please wait…' : (mode === 'login' ? 'Log In' : 'Create Account')}
            </button>
          </form>

          <p style={{ textAlign: 'center', marginTop: 14, fontSize: 13.5, color: '#64766b', marginBottom: 0 }}>
            {mode === 'login' ? 'New to NIVA? ' : 'Already have an account? '}
            <button
              onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); }}
              style={{ background: 'none', border: 'none', color: '#2d6a4f', fontWeight: 700, cursor: 'pointer', fontSize: 13.5 }}
            >
              {mode === 'login' ? 'Create an account' : 'Log in'}
            </button>
          </p>

          {/* Vendor door — separate portal, not just a customer checkbox */}
          <div style={{
            marginTop: 18, paddingTop: 16, borderTop: '1px solid #e2e8e0',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 34, height: 34, borderRadius: '50%', background: 'rgba(45,106,79,0.1)',
              }}>
                <Store size={16} color="#2d6a4f" />
              </span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#33443a' }}>Own a nursery?</div>
                <div style={{ fontSize: 12, color: '#64766b' }}>Manage store, products & orders</div>
              </div>
            </div>
            <button
              onClick={() => { setIsAuthModalOpen(false); navigateToHash('#/vendor/login'); }}
              style={{
                background: 'none', border: '1.5px solid #2d6a4f', color: '#2d6a4f',
                fontWeight: 700, fontSize: 12.5, borderRadius: 8, padding: '7px 12px',
                cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              Vendor portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
