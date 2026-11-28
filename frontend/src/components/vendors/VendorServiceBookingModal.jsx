// VendorServiceBookingModal — the §5 customer booking flow.
//
// Step 1 service is fixed (opened from a card) but shown for confirmation;
// Steps 2–6: date → time slot → location (saved address or new, validated
// against the vendor's service areas) → notes + optional photo URLs →
// summary with server-computed price → Confirm Booking.
//
// Photos: keeps it honest for now — URL inputs rather than file upload —
// the uploads endpoint can be wired in a later pass without changing flow.
import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import { istDateKey } from '../../lib/serviceDate';
import { getAddresses, addAddress } from '../../lib/api';
import { X, Calendar, Clock, MapPin, Plus, ChevronRight, ChevronLeft, Image as ImageIcon } from 'lucide-react';

const SLOTS = ['09:00 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM'];

const dateLabel = (iso) =>
  new Date(`${istDateKey(iso)}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

// Next 14 days as booking options.
function nextDays(n = 14) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const value = istDateKey(Date.now() + i * 86400000);
    out.push({ value, label: dateLabel(value) });
  }
  return out;
}

export default function VendorServiceBookingModal({ service, vendor, onClose }) {
  const { refreshServiceBookingsNonce, currentSociety } = useGarden() || {};
  const societyId = currentSociety?.dbId || null;
  const days = nextDays();

  const [step, setStep] = useState(1);
  const [date, setDate] = useState(days[0].value);
  const [slot, setSlot] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState(null);

  // Escape closes the booking flow — same affordance as the ✕/backdrop.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const [newAddress, setNewAddress] = useState({ label: '', line: '', area: '' });
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [areaError, setAreaError] = useState(null);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState(['']);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(null);

  // Load the customer's saved addresses (Step 4 "use saved address").
  // Guests hit the modal only behind the auth gate, so a 401 here just means
  // "no saved addresses yet" — fall back to the new-address form.
  useEffect(() => {
    let cancelled = false;
    getAddresses()
      .then((rows) => {
        if (cancelled) return;
        setAddresses(rows || []);
        if (rows?.length) setAddressId(rows[0].id);
        else setUseNewAddress(true);
      })
      .catch(() => { if (!cancelled) setUseNewAddress(true); });
    return () => { cancelled = true; };
  }, []);

  const isOnline = service.serviceType === 'online';
  const selectedAddress = addresses.find((a) => a.id === addressId);
  // Area validation is client-side convenience only — the server re-validates.
  const areaOk = isOnline || Boolean((useNewAddress ? newAddress.area : selectedAddress?.area)?.trim());

  const price = Number(service.price);
  const canContinue = {
    1: true,
    2: Boolean(date),
    3: Boolean(slot),
    4: isOnline || (useNewAddress ? (newAddress.line.trim() && newAddress.area.trim()) : Boolean(addressId)),
    5: true,
    6: true,
  };

  const saveNewAddress = async () => {
    const created = await addAddress({
      label: newAddress.label || 'Home',
      flatTower: newAddress.line,
      society: newAddress.area,
      city: vendor.city || '',
      pincode: newAddress.pincode || '',
    });
    setAddresses((prev) => [...prev, created]);
    setAddressId(created.id);
    setUseNewAddress(false);
    return created;
  };

  const confirm = async () => {
    setBusy(true);
    setAreaError(null);
    try {
      let addrId = addressId;
      let addrText;
      let areaLabel;

      if (isOnline) {
        addrText = 'Online consultation';
      } else if (useNewAddress) {
        const created = await saveNewAddress();
        addrId = created.id;
        addrText = [created.flatTower, created.society].filter(Boolean).join(', ');
        areaLabel = newAddress.area.trim();
      } else {
        addrText = [selectedAddress?.flatTower, selectedAddress?.society].filter(Boolean).join(', ');
        areaLabel = selectedAddress?.society;
      }

      const booking = await vendorServicesApi.bookVendorService({
        serviceId: service.id,
        scheduledDate: date,
        scheduledSlot: slot,
        addressId: addrId,
        addressText: addrText,
        areaLabel,
        notes: notes.trim() || undefined,
        photos: photos.map((p) => p.trim()).filter(Boolean),
        source: 'direct',
        // Server re-checks that this selected location is inside the
        // vendor's service area, not just the address text.
        societyId: societyId || undefined,
      });
      // The confirmation step inside this modal renders the real booking
      // record — status, date/slot and price — so no toast is fired.
      setConfirmed(booking);
      if (refreshServiceBookingsNonce) refreshServiceBookingsNonce();
    } catch (err) {
      setAreaError(err.message);
      // Area rejections bounce the customer back to the location step.
      if (err.status === 409 && err.message?.includes('does not serve')) setStep(4);
    } finally {
      setBusy(false);
    }
  };

  const labelStyle = { display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-charcoal)', marginBottom: 5 };
  const inputStyle = {
    width: '100%', padding: '10px 12px', borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-border)', fontSize: '0.86rem', background: '#fbfcfa', boxSizing: 'border-box',
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520, padding: '24px 26px' }}>
        {confirmed ? (
          /* ---------- Success ---------- */
          <div style={{ textAlign: 'center', padding: '18px 0' }}>
            <div style={{ fontSize: '44px' }}>{service.emoji}</div>
            <h3 style={{ fontFamily: 'var(--font-serif)', color: 'var(--color-forest)', fontSize: '1.4rem', margin: '8px 0 6px' }}>
              Booking requested!
            </h3>
            <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', marginBottom: '14px' }}>
              {service.name} · {vendor.businessName}<br />
              {dateLabel(confirmed.scheduledDate || confirmed.scheduled_date)} at {confirmed.scheduledSlot || confirmed.scheduled_slot}
            </p>
            <div style={{
              background: 'var(--color-gold-pale)', borderRadius: 10, padding: '10px 14px',
              fontSize: '0.84rem', display: 'inline-block', marginBottom: '16px',
            }}>
              ₹{Number(confirmed.totalPrice).toLocaleString('en-IN')} · payable after the vendor accepts
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginBottom: '18px' }}>
              Track it anytime under <strong>My Orders → Services</strong>.
            </p>
            <button className="btn btn-primary" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            {/* ---------- Header + progress ---------- */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', color: 'var(--color-forest)', fontSize: '1.2rem' }}>
                Book {service.name}
              </h3>
              <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 5, marginBottom: 18 }}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} style={{
                  flex: 1, height: 4, borderRadius: 2,
                  background: n <= step ? 'var(--color-forest)' : 'var(--color-border)',
                }} />
              ))}
            </div>

            {/* ---------- Steps ---------- */}
            {step === 1 && (
              <div className="card-base" style={{ padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{ fontSize: '30px' }}>{service.emoji}</div>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: '0.92rem', color: 'var(--color-forest)' }}>{service.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                    {service.durationLabel} · ₹{price.toLocaleString('en-IN')}{service.priceType === 'starting' ? ' onwards' : ''} · {vendor.businessName}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <>
                <label style={labelStyle}><Calendar size={12} style={{ verticalAlign: -2 }} /> Select a date</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                  {days.slice(0, 8).map((d) => (
                    <button
                      key={d.value} type="button" onClick={() => setDate(d.value)}
                      style={{
                        padding: '9px 4px', borderRadius: 10, cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                        border: date === d.value ? '2px solid var(--color-forest)' : '1px solid var(--color-border)',
                        background: date === d.value ? 'rgba(24,58,42,0.08)' : '#fff',
                        color: 'var(--color-forest)',
                      }}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <label style={labelStyle}><Clock size={12} style={{ verticalAlign: -2 }} /> Available time slots</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {SLOTS.map((s) => (
                    <button
                      key={s} type="button" onClick={() => setSlot(s)}
                      style={{
                        padding: '9px 4px', borderRadius: 10, cursor: 'pointer', fontSize: '0.76rem', fontWeight: 700,
                        border: slot === s ? '2px solid var(--color-forest)' : '1px solid var(--color-border)',
                        background: slot === s ? 'rgba(24,58,42,0.08)' : '#fff',
                        color: 'var(--color-forest)',
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 4 && (
              isOnline ? (
                <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
                  💬 This is an <strong>online consultation</strong> — the vendor will share a video/phone
                  link after confirming. No address needed.
                </p>
              ) : (
                <>
                  <label style={labelStyle}><MapPin size={12} style={{ verticalAlign: -2 }} /> Service location</label>
                  {addresses.length > 0 && !useNewAddress && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                      {addresses.map((a) => (
                        <button
                          key={a.id} type="button"
                          onClick={() => { setAddressId(a.id); setAreaError(null); }}
                          style={{
                            textAlign: 'left', padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
                            border: addressId === a.id ? '2px solid var(--color-forest)' : '1px solid var(--color-border)',
                            background: addressId === a.id ? 'rgba(24,58,42,0.06)' : '#fff',
                          }}
                        >
                          <strong style={{ fontSize: '0.82rem' }}>{a.label || 'Address'}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                            {a.flatTower}{a.society ? `, ${a.society}` : ''}
                          </div>
                        </button>
                      ))}
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUseNewAddress(true)} style={{ display: 'flex', alignItems: 'center', gap: 5, alignSelf: 'flex-start' }}>
                        <Plus size={13} /> Add another address
                      </button>
                    </div>
                  )}
                  {useNewAddress && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                      <input style={inputStyle} placeholder="Label (e.g. Home, Mom's place)" value={newAddress.label} onChange={(e) => setNewAddress((f) => ({ ...f, label: e.target.value }))} />
                      <input style={inputStyle} placeholder="Flat / tower / street" value={newAddress.line} onChange={(e) => setNewAddress((f) => ({ ...f, line: e.target.value }))} />
                      <input style={inputStyle} placeholder="Area (e.g. Sector 50)" value={newAddress.area} onChange={(e) => setNewAddress((f) => ({ ...f, area: e.target.value }))} />
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setUseNewAddress(false)} style={{ alignSelf: 'flex-start' }}>
                        Use a saved address instead
                      </button>
                    </div>
                  )}
                  {areaError && (
                    <div style={{ background: '#fdecea', color: '#b3261e', padding: '9px 12px', borderRadius: 8, fontSize: '0.8rem' }}>
                      {areaError}
                    </div>
                  )}
                  <p style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', margin: '4px 0 0' }}>
                    {vendor.businessName} serves {vendor.area} and nearby sectors — the exact service area is
                    validated when you confirm.
                  </p>
                </>
              )
            )}

            {step === 5 && (
              <>
                <label style={labelStyle}>Notes for the vendor (optional)</label>
                <textarea
                  style={{ ...inputStyle, minHeight: 84, resize: 'vertical' }}
                  placeholder={'e.g. I have 8 indoor plants and two of them have yellow leaves.'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
                <label style={{ ...labelStyle, marginTop: 10 }}>
                  <ImageIcon size={12} style={{ verticalAlign: -2 }} /> Photo links (optional)
                </label>
                {photos.map((p, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <input
                      style={inputStyle}
                      placeholder="https://… (photo of the plant)"
                      value={p}
                      onChange={(e) => setPhotos((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                    />
                    {photos.length > 1 && (
                      <button type="button" onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-charcoal-muted)' }}>
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPhotos((prev) => [...prev, ''])} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Plus size={13} /> Add photo link
                </button>
              </>
            )}

            {step === 6 && (
              <>
                <div className="card-base" style={{ padding: '14px 16px', fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {[
                    ['Vendor', vendor.businessName],
                    ['Service', `${service.emoji} ${service.name}`],
                    ['Date', dateLabel(date)],
                    ['Time', slot],
                    ['Duration', service.durationLabel],
                    ['Location', isOnline ? 'Online consultation' : (useNewAddress ? `${newAddress.line}, ${newAddress.area}` : `${selectedAddress?.flatTower}, ${selectedAddress?.society}`)],
                    ['Price', `₹${price.toLocaleString('en-IN')}${service.priceType === 'starting' ? ' onwards (final after inspection)' : ''}`],
                    ['Travel fee', isOnline ? '—' : 'Included for your area, if applicable'],
                  ].map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                      <span style={{ color: 'var(--color-charcoal-muted)' }}>{k}</span>
                      <strong style={{ textAlign: 'right', maxWidth: '62%' }}>{v}</strong>
                    </div>
                  ))}
                </div>
                {areaError && (
                  <div style={{ background: '#fdecea', color: '#b3261e', padding: '9px 12px', borderRadius: 8, fontSize: '0.8rem', marginTop: 10 }}>
                    {areaError}
                  </div>
                )}
              </>
            )}

            {/* ---------- Footer nav ---------- */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18, gap: 10 }}>
              {step > 1 ? (
                <button className="btn btn-secondary" onClick={() => setStep((s) => s - 1)} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ChevronLeft size={15} /> Back
                </button>
              ) : <span />}
              {step < 6 ? (
                <button
                  className="btn btn-primary"
                  disabled={!canContinue[step]}
                  onClick={() => setStep((s) => s + 1)}
                  style={{ display: 'flex', alignItems: 'center', gap: 4, opacity: canContinue[step] ? 1 : 0.5 }}
                >
                  Continue <ChevronRight size={15} />
                </button>
              ) : (
                <button className="btn btn-primary" disabled={busy} onClick={confirm} style={{ opacity: busy ? 0.7 : 1 }}>
                  {busy ? 'Confirming…' : 'Confirm Booking'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
