import React, { useEffect, useRef, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { X, Mail, Lock, User as UserIcon, Phone, Store, Eye, EyeOff, CheckCircle2, ArrowLeft } from 'lucide-react';
import { NivaSymbol } from '../brand/NivaLogo';
import { navigateToHash } from '../../lib/router';
import * as api from '../../lib/api';

// Password recovery and email verification are hash routes so the links in
// transactional email work without a server-side SPA rewrite:
//   #/verify-email?token=…   #/reset-password?token=…
function tokenRoute() {
  const hash = window.location.hash || '';
  const verify = hash.match(/^#\/verify-email(?:\?|$)/);
  if (verify) {
    const token = new URLSearchParams(hash.split('?')[1] || '').get('token');
    return token ? { mode: 'verify', token } : { mode: 'verify', token: '' };
  }
  const reset = hash.match(/^#\/reset-password(?:\?|$)/);
  if (reset) {
    const token = new URLSearchParams(hash.split('?')[1] || '').get('token');
    return token ? { mode: 'reset', token } : { mode: 'reset', token: '' };
  }
  return null;
}

function clearAuthHash() {
  if (/^#\/(verify-email|reset-password|login|signup)(\/|\?|$)/.test(window.location.hash || '')) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`);
  }
}

export default function AuthModal() {
  const { isAuthModalOpen, setIsAuthModalOpen, login, signupCustomer, authModalMode } = useGarden();
  const [mode, setMode] = useState('login'); // login | signup | forgot | reset | verify
  const [notice, setNotice] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const tokenOpened = useRef(false);

  // /login and /signup deep links set the context mode; adopt it each time
  // the modal opens (manual toggling inside stays local state).
  useEffect(() => {
    if (isAuthModalOpen && authModalMode) setMode(authModalMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthModalOpen, authModalMode]);

  // A transactional-email link must open its own focused flow, not a login
  // modal. This runs once on mount; the user can still close it normally.
  useEffect(() => {
    if (tokenOpened.current) return;
    tokenOpened.current = true;
    const route = tokenRoute();
    if (!route) return;
    setMode(route.mode);
    setToken(route.token || '');
    setIsAuthModalOpen(true);
    if (!route.token) setError('This link is missing its security token. Request a new link.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Closing a deep-linked recovery/verification modal must not leave a stale
  // token-bearing hash in the URL. It is cleared only after the modal closes.
  useEffect(() => {
    if (isAuthModalOpen) return;
    if (/^#\/(login|signup)(\/|$)/.test(window.location.hash)) clearAuthHash();
    else if (/^#\/(verify-email|reset-password)(\/|\?|$)/.test(window.location.hash)) clearAuthHash();
  }, [isAuthModalOpen]);

  if (!isAuthModalOpen) return null;

  const closeAuth = () => setIsAuthModalOpen(false);
  const resetFeedback = () => { setError(null); setNotice(null); };

  const submit = async (e) => {
    e.preventDefault();
    resetFeedback();
    setBusy(true);
    try {
      if (mode === 'forgot') {
        if (!email.trim()) throw new Error('Enter the email address on your account.');
        await api.forgotPassword(email.trim());
        setNotice('If an account exists for that email, a reset link has been sent. Check your inbox and spam folder.');
      } else if (mode === 'reset') {
        if (!token) throw new Error('This reset link is invalid. Request a new one.');
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        if (password !== confirmPassword) throw new Error('The two passwords do not match.');
        await api.resetPassword(token, password);
        setNotice('Password updated. Sign in with your new password.');
        setPassword('');
        setConfirmPassword('');
        setToken('');
        clearAuthHash();
        setMode('login');
      } else if (mode === 'verify') {
        if (!token) throw new Error('This verification link is invalid. Sign in and request a new link.');
        const result = await api.verifyEmail(token);
        if (result?.user && api.getToken()) api.setCurrentUser(result.user);
        setNotice('Your email is verified. You can now sign in.');
        setToken('');
        clearAuthHash();
        setMode('login');
      } else if (mode === 'login') {
        await login(email, password);
      } else {
        await signupCustomer({ email, password, fullName, phone });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const title = {
    login: 'Welcome back',
    signup: 'Join NIVA',
    forgot: 'Reset your password',
    reset: 'Choose a new password',
    verify: 'Verify your email',
  }[mode];
  const subtitle = {
    login: 'Log in to continue growing with nurseries near you.',
    signup: 'Create an account to shop from nurseries near you.',
    forgot: 'Enter your account email and we will send a single-use reset link.',
    reset: 'Use at least 8 characters. This link can be used only once.',
    verify: 'Confirm the link we emailed you to finish setting up your account.',
  }[mode];

  return (
    <div className="modal-overlay niva-auth-overlay" onClick={closeAuth}>
      <div className="modal-content niva-auth-modal" onClick={e => e.stopPropagation()} aria-modal="true" role="dialog">
        {/* Brand band */}
        <div className="niva-auth-band">
          <div aria-hidden="true" className="niva-auth-band-glow" />
          <button onClick={closeAuth} className="niva-auth-close" aria-label="Close">
            <X size={16} />
          </button>
          <div className="niva-auth-band-brandrow">
            <NivaSymbol size={38} radius={11} />
            <span className="niva-auth-band-word">NIVA</span>
          </div>
          <h2 className="niva-auth-band-title">{title}</h2>
          <p className="niva-auth-band-sub">{subtitle}</p>
        </div>

        <div className="niva-auth-body">
          <form onSubmit={submit} className="niva-auth-form">
            {mode === 'signup' && (
              <>
                <div className="niva-auth-field">
                  <label className="niva-auth-label">Full name</label>
                  <div className="niva-auth-inputwrap">
                    <UserIcon size={16} className="niva-auth-inputicon" />
                    <input className="niva-auth-input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Aarav Sharma" required autoComplete="name" />
                  </div>
                </div>
                <div className="niva-auth-field">
                  <label className="niva-auth-label">Phone (optional)</label>
                  <div className="niva-auth-inputwrap">
                    <Phone size={16} className="niva-auth-inputicon" />
                    <input type="tel" className="niva-auth-input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" />
                  </div>
                </div>
              </>
            )}

            {(mode === 'login' || mode === 'signup' || mode === 'forgot') && (
              <div className="niva-auth-field">
                <label className="niva-auth-label">Email</label>
                <div className="niva-auth-inputwrap">
                  <Mail size={16} className="niva-auth-inputicon" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    className="niva-auth-input"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup' || mode === 'reset') && (
              <>
                <div className="niva-auth-field niva-auth-field-pw">
                  <div className="niva-auth-labelrow">
                    <label className="niva-auth-label">{mode === 'reset' ? 'New password' : 'Password'}</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => { resetFeedback(); setMode('forgot'); }}
                        className="niva-auth-forgot"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="niva-auth-inputwrap">
                    <Lock size={16} className="niva-auth-inputicon" />
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      minLength={mode === 'signup' || mode === 'reset' ? 8 : 1}
                      className="niva-auth-input niva-auth-input-pw"
                      autoComplete={mode === 'signup' || mode === 'reset' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(s => !s)}
                      className="niva-auth-eye"
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                {mode === 'reset' && (
                  <div className="niva-auth-field">
                    <label className="niva-auth-label">Confirm new password</label>
                    <div className="niva-auth-inputwrap">
                      <Lock size={16} className="niva-auth-inputicon" />
                      <input
                        type={showPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        className="niva-auth-input"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={e => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === 'verify' && (
              <div style={{ fontSize: '0.88rem', lineHeight: 1.6, color: 'var(--color-charcoal)' }}>
                {token ? 'Click below to confirm your email address.' : 'Open the verification link from your email, or sign in and request a new one.'}
              </div>
            )}

            {error && <div className="niva-auth-error" role="alert">{error}</div>}
            {notice && (
              <div
                role="status"
                style={{
                  marginTop: 10,
                  padding: '9px 11px',
                  borderRadius: 8,
                  background: '#f2f7f3',
                  border: '1px solid #d8e5dc',
                  color: '#3f5548',
                  fontSize: '0.78rem',
                  lineHeight: 1.45,
                  display: 'flex',
                  gap: 7,
                  alignItems: 'flex-start',
                }}
              >
                <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{notice}</span>
              </div>
            )}

            <button type="submit" disabled={busy} className="niva-auth-submit">
              {busy ? 'Please wait…' : {
                login: 'Log In',
                signup: 'Create Account',
                forgot: 'Send reset link',
                reset: 'Update password',
                verify: 'Verify email',
              }[mode]}
            </button>
          </form>

          {(mode === 'forgot' || mode === 'reset' || mode === 'verify') && (
            <p className="niva-auth-switch">
              <button
                onClick={() => { resetFeedback(); setMode('login'); clearAuthHash(); }}
                className="niva-auth-switch-btn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <ArrowLeft size={13} /> Back to sign in
              </button>
            </p>
          )}

          {(mode === 'login' || mode === 'signup') && (
            <p className="niva-auth-switch">
              {mode === 'login' ? 'New to NIVA? ' : 'Already have an account? '}
              <button
                onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); setNotice(null); }}
                className="niva-auth-switch-btn"
              >
                {mode === 'login' ? 'Create an account' : 'Log in'}
              </button>
            </p>
          )}

          {/* Vendor door — separate portal, not just a customer checkbox */}
          <div className="niva-auth-vendor">
            <div className="niva-auth-vendor-left">
              <span className="niva-auth-vendor-ic"><Store size={15} /></span>
              <div>
                <div className="niva-auth-vendor-title">Own a nursery?</div>
                <div className="niva-auth-vendor-sub">Manage store, products & orders</div>
              </div>
            </div>
            <button
              onClick={() => { setIsAuthModalOpen(false); navigateToHash('#/vendor/login'); }}
              className="niva-auth-vendor-btn"
            >
              Vendor portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
