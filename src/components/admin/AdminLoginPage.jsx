import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useGarden } from '../../context/GardenContext';
import NivaLogo from '../brand/NivaLogo';
import { navigateToHash } from '../../lib/router';

// Dedicated admin entry door at #/admin/login. Reuses the existing JWT auth
// (api.login via context) — no second auth backend. Only admin-role accounts
// get in; anyone else is sent away instead of landing in the console.
export default function AdminLoginPage() {
  const { user, login, showToast } = useGarden();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Already an authenticated admin → straight to the console.
  if (user?.role === 'admin') {
    navigateToHash('#/admin');
    return null;
  }

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login(email.trim(), password);
      if (u?.role !== 'admin') {
        showToast('Not an admin account', 'This portal is for NIVA platform admins only.', 'error');
        return;
      }
      navigateToHash('#/admin');
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(180deg, #263238 0%, #1c262b 100%)', padding: '20px',
    }}>
      <div style={{
        width: '100%', maxWidth: 400, background: '#fff', borderRadius: 18,
        padding: '34px 30px', boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <NivaLogo size={52} radius={14} wordSize="1.15rem" wordColor="#1c262b" style={{ justifyContent: 'center', display: 'flex', marginBottom: 4 }} />
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: '#8a9a8e', marginTop: 2 }}>ADMIN CONSOLE</div>
          <p style={{ fontSize: 13, color: '#64766b', margin: '10px 0 0' }}>
            Platform management for the NIVA team.
          </p>
        </div>

        <form onSubmit={submit}>
          <label style={labelStyle} htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={e => setEmail(e.target.value)}
            style={inputStyle}
            placeholder="admin@niva.com"
          />
          <label style={{ ...labelStyle, marginTop: 14 }} htmlFor="admin-password">Password</label>
          <div style={{ position: 'relative' }}>
            <input
              id="admin-password"
              type={showPw ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              style={{ ...inputStyle, paddingRight: 40 }}
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowPw(s => !s)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              style={{
                position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                background: 'transparent', border: 'none', cursor: 'pointer', color: '#8a9a8e', padding: 2,
              }}
            >
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          {error && (
            <div role="alert" style={{
              marginTop: 14, fontSize: 13, fontWeight: 600, color: '#b3261e',
              background: '#fdecea', borderRadius: 8, padding: '9px 12px',
            }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            style={{
              marginTop: 18, width: '100%', padding: '12px', borderRadius: 10,
              border: 'none', background: busy ? '#7ea88f' : '#2d6a4f', color: '#fff',
              fontSize: 14.5, fontWeight: 800, cursor: busy ? 'wait' : 'pointer',
            }}
          >
            {busy ? 'Signing in…' : 'Sign in to Admin Console'}
          </button>
        </form>

        <p style={{ fontSize: 12, color: '#8a9a8e', textAlign: 'center', marginTop: 16 }}>
          Customer or vendor? Use the app's regular login — this door is admin-only.
        </p>
      </div>
    </div>
  );
}

const labelStyle = {
  display: 'block', fontSize: 12, fontWeight: 700, color: '#33443a',
  marginBottom: 5, letterSpacing: '0.02em',
};

const inputStyle = {
  width: '100%', padding: '10px 12px', borderRadius: 9, border: '1px solid #dde5dd',
  fontSize: 14, background: '#fbfcfa', outline: 'none', boxSizing: 'border-box',
};
