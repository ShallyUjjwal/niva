import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { X, CheckCircle2 } from 'lucide-react';

const inputStyle = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: '10px',
  border: '1px solid #e2e8e0',
  fontSize: '14.5px',
  background: '#fbfcfa',
  outline: 'none',
  boxSizing: 'border-box',
};

const labelStyle = {
  display: 'block',
  fontSize: '13px',
  fontWeight: 600,
  marginBottom: 6,
  color: '#33443a',
};

export default function ProfileModal() {
  const {
    user, isProfileModalOpen, setIsProfileModalOpen, updateUserProfile,
  } = useGarden();

  // Sync the form with the signed-in user EVERY time the modal opens —
  // useState(user?.fullName) alone captures the bootstrap-time user (null
  // before session restore), so the modal rendered blank fields.
  useEffect(() => {
    if (isProfileModalOpen && user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
      setPassword('');
      setError(null);
      setSaved(false);
    }
  }, [isProfileModalOpen, user]);

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Save confirmation is shown inline in the form, not as a toast.
  const [saved, setSaved] = useState(false);

  if (!isProfileModalOpen || !user) return null;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const updates = {};
      if (fullName !== (user.fullName || '')) updates.fullName = fullName;
      if (phone !== (user.phone || '')) updates.phone = phone;
      if (password) updates.password = password;
      await updateUserProfile(updates);
      setPassword('');
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => setIsProfileModalOpen(false)}>
      <div className="modal-content" style={{ maxWidth: 430, padding: '26px 26px 24px' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>My Profile</h2>
          <button
            onClick={() => setIsProfileModalOpen(false)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <div style={{
          background: '#f2f7f3', borderRadius: 12, padding: '12px 14px', marginBottom: 16,
          fontSize: 13.5, color: '#4c5f53', display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <strong>{user.email}</strong>
          {/* Internal roles get a badge; customers see just their email —
              "role: customer" is dev-speak noise in a user-facing modal. */}
          {user.role === 'vendor' && (
            <span style={{
              background: '#2d6a4f', color: '#fff', fontSize: 10.5, fontWeight: 700,
              letterSpacing: '0.5px', textTransform: 'uppercase',
              padding: '3px 8px', borderRadius: 999,
            }}>Vendor</span>
          )}
          {user.role === 'admin' && (
            <span style={{
              background: '#b45309', color: '#fff', fontSize: 10.5, fontWeight: 700,
              letterSpacing: '0.5px', textTransform: 'uppercase',
              padding: '3px 8px', borderRadius: 999,
            }}>Admin</span>
          )}
        </div>

        <form onSubmit={submit}>
          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>Full name</label>
            <input style={inputStyle} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your name" />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>Phone</label>
            <input style={inputStyle} value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>New password (leave blank to keep current)</label>
            <input
              type="password"
              style={inputStyle}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={8}
            />
          </div>

          {error && (
            <div style={{
              background: '#fdecea', color: '#b3261e', padding: '10px 12px',
              borderRadius: 8, fontSize: 13.5, marginBottom: 12,
            }}>{error}</div>
          )}

          {saved && !error && (
            <div
              role="status"
              style={{
                background: '#f2f7f3', color: '#2d6a4f', padding: '10px 12px',
                borderRadius: 8, fontSize: 13.5, marginBottom: 12,
                display: 'flex', alignItems: 'center', gap: 8,
              }}
            >
              <CheckCircle2 size={16} /> Your changes have been saved.
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            style={{
              width: '100%', padding: 12, borderRadius: 10, border: 'none',
              background: '#2d6a4f', color: '#fff', fontWeight: 700, fontSize: 15,
              cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.7 : 1,
            }}
          >
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
