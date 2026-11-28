import React, { useState } from 'react';
import { BellRing, Check, Loader2, AlertCircle } from 'lucide-react';
import { joinWaitlist } from '../../lib/api';
import { describeAreas } from '../../lib/coverage';

// ---------------------------------------------------------------------
// WaitlistCard — the capture that replaces the dead end.
//
// Shown wherever a customer's society is outside the areas our approved
// vendors serve: the location selector, the services page. It takes a name
// and a mobile number and writes a real waitlist_signups row; the number it
// shows back ("you're #3 of 12 waiting here") is the server's own count, not
// an invented placeholder.
//
// `editableSociety` is for the case where we don't even have the society on
// file yet — the customer types it (prefilled with their search) and it is
// stored as free text.
// ---------------------------------------------------------------------
export default function WaitlistCard({
  society,
  city,
  source = 'location_modal',
  editableSociety = false,
  servedAreas = [],
  compact = false,
  onSubmitted,
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [societyInput, setSocietyInput] = useState(society || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const target = (editableSociety ? societyInput : society || '').trim();
  const servedLine = describeAreas(servedAreas);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!target) { setError('Please tell us your society or locality.'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await joinWaitlist({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        society: target,
        city: city || undefined,
        source,
      });
      setResult(res);
      onSubmitted?.(res);
    } catch (err) {
      setError(err?.message || 'Could not save your signup. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div
        className="card-base"
        style={{
          padding: compact ? '14px 16px' : '18px 20px',
          borderColor: 'var(--color-forest)',
          background: 'var(--color-forest-pale)',
        }}
        role="status"
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
          <div style={{
            width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0,
            background: 'var(--color-forest)', color: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Check size={15} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: 'var(--color-forest)', fontSize: '0.92rem' }}>
              {result.alreadyOnList ? "You're already on the list" : "You're on the waitlist"}
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--color-charcoal)', marginTop: '3px', lineHeight: 1.45 }}>
              {result.society}
              {result.queuePosition && result.waitingInArea
                ? ` · #${result.queuePosition} of ${result.waitingInArea} waiting here`
                : ''}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '6px', lineHeight: 1.45 }}>
              We'll message you on {phone.trim()} the moment we start delivering and taking
              bookings in {result.society}. No spam before then.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      className="card-base"
      style={{ padding: compact ? '14px 16px' : '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}
      onSubmit={submit}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
        <BellRing size={16} color="var(--color-terracotta)" style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <div style={{ fontWeight: 700, color: 'var(--color-forest)', fontSize: '0.92rem' }}>
            {editableSociety
              ? "Can't find your society? Join the waitlist"
              : `We don't serve ${target || 'your area'} yet`}
          </div>
          <div style={{ fontSize: '0.79rem', color: 'var(--color-charcoal-muted)', marginTop: '3px', lineHeight: 1.45 }}>
            {servedLine
              ? `We currently deliver and book home visits in ${servedLine}. Leave your number and we'll reach you the day that includes ${target || 'your area'}.`
              : `Leave your number and we'll reach you as soon as we start here.`}
          </div>
        </div>
      </div>

      {editableSociety && (
        <div>
          <label className="form-label" htmlFor="waitlist-society">Society / locality</label>
          <input
            id="waitlist-society"
            className="form-input"
            type="text"
            value={societyInput}
            onChange={(e) => setSocietyInput(e.target.value)}
            placeholder="e.g. Gulshan Vivante, Sector 137"
            maxLength={160}
            required
          />
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '10px' }}>
        <div>
          <label className="form-label" htmlFor="waitlist-name">Your name</label>
          <input
            id="waitlist-name"
            className="form-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            maxLength={120}
            required
          />
        </div>
        <div>
          <label className="form-label" htmlFor="waitlist-phone">Mobile</label>
          <input
            id="waitlist-phone"
            className="form-input"
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile"
            maxLength={16}
            required
          />
        </div>
      </div>

      <div>
        <label className="form-label" htmlFor="waitlist-email">Email (optional)</label>
        <input
          id="waitlist-email"
          className="form-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          maxLength={160}
        />
      </div>

      {error && (
        <div
          role="alert"
          style={{
            display: 'flex', alignItems: 'flex-start', gap: '6px',
            fontSize: '0.78rem', color: 'var(--color-terracotta)', lineHeight: 1.4,
          }}
        >
          <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
          <span>{error}</span>
        </div>
      )}

      <button type="submit" className="btn btn-primary btn-sm" disabled={busy} style={{ justifyContent: 'center' }}>
        {busy ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : 'Notify me when you launch here'}
      </button>
    </form>
  );
}
