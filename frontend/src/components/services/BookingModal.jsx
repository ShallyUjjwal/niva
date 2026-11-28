import React, { useEffect, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { bookVendorService } from '../../lib/vendorServicesApi';
import { getToken } from '../../lib/api';
import { fmtServiceDate } from '../../lib/serviceDate';
import { X, MapPin, Plus, CheckCircle2 } from 'lucide-react';

const STEPS = ['Date & Time', 'Location', 'Notes', 'Confirm'];

// The three bookable dates offered in the UI. We resolve each to a real
// YYYY-MM-DD because the API validates the date server-side (no past dates)
// and stores it against the slot for availability + per-day cap checks.
function buildDateOptions() {
  const fmt = (d) => d.toISOString().slice(0, 10);
  const today = new Date();
  const addDays = (n) => new Date(today.getTime() + n * 24 * 3600 * 1000);
  const weekday = (d) => d.toLocaleDateString('en-IN', { weekday: 'short' });

  const opts = [{ key: 'today', label: 'Today (Express)', value: fmt(today) }];
  for (let i = 1; i <= 7; i += 1) {
    const d = addDays(i);
    opts.push({ key: `d${i}`, label: `${weekday(d)} · ${d.getDate()}`, value: fmt(d) });
  }
  return opts;
}

// Single-start slots the backend accepts (SLOT_LABELS in services.routes.js).
// Each label is the start time; the visit runs ~60 min after it.
const TIME_SLOTS = [
  '09:00 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM',
  '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM',
];

export default function BookingModal() {
  const {
    isBookingModalOpen,
    setIsBookingModalOpen,
    activeServiceForBooking,
    currentSociety,
    currentCity,
    setActiveTab,
    setIsAuthModalOpen,
  } = useGarden();

  const [dateOptions] = useState(buildDateOptions);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedTimeSlot, setSelectedTimeSlot] = useState(TIME_SLOTS[0]);
  const [specialNotes, setSpecialNotes] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [selectedArea, setSelectedArea] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState(1);
  // Real booking returned by POST /api/services/bookings — rendered as an
  // in-modal confirmation. Nothing here is inferred client-side.
  const [confirmed, setConfirmed] = useState(null);

  const service = activeServiceForBooking || {};
  const areas = Array.isArray(service.areas) ? service.areas : [];

  // Default the date to the soonest bookable day and pre-select the vendor's
  // service area that matches the customer's society (if it's covered).
  useEffect(() => {
    if (!isBookingModalOpen || !service.id) return;
    setSelectedDate(dateOptions[0].value);
    const match = areas.find(
      (a) => currentSociety?.name?.toLowerCase?.().includes(String(a).toLowerCase()),
    );
    setSelectedArea(match || areas[0] || '');
    setError('');
    setStep(1);
    setConfirmed(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBookingModalOpen, service.id]);

  if (!isBookingModalOpen || !activeServiceForBooking) return null;

  const locationLabel = addressInput.trim()
    ? `${addressInput.trim()}, ${currentSociety.name}, ${currentCity.name}`
    : `${currentSociety.name}, ${currentCity.name}`;

  const nextStep = () => setStep((s) => Math.min(4, s + 1));
  const prevStep = () => setStep((s) => Math.max(1, s - 1));

  const handleSubmitBooking = async (e) => {
    e.preventDefault();
    if (submitting) return;
    // POST /api/services/bookings is an authenticated endpoint. Booking is
    // browsable as a guest, so without this the confirm step would fire an
    // unauthenticated request and the API would answer "Missing or malformed
    // Authorization header." Ask the visitor to sign in instead — the booking
    // is still confirmed by the real API, never created client-side.
    if (!getToken()) {
      setError('Please sign in to confirm this booking.');
      setIsAuthModalOpen(true);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const booking = await bookVendorService({
        serviceId: service.id,
        scheduledDate: selectedDate,
        scheduledSlot: selectedTimeSlot,
        addressText: locationLabel,
        areaLabel: areas.length ? selectedArea : undefined,
        notes: specialNotes.trim() || undefined,
      });
      // Stay in the modal and show the server's booking record instead of
      // closing with a toast over the page.
      setConfirmed(booking);
      return booking;
    } catch (err) {
      // Surface the server's reason (slot taken, area not covered, not
      // approved, past date, …) — never a fake success.
      setError(err.message || 'Could not book this slot. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const chipStyle = (active) => ({
    padding: '12px 8px',
    borderRadius: 'var(--radius-md)',
    border: `1px solid ${active ? 'var(--color-forest)' : 'var(--color-border)'}`,
    background: active ? 'var(--color-forest-pale)' : 'var(--bg-surface)',
    color: active ? 'var(--color-forest)' : 'var(--color-charcoal)',
    fontWeight: active ? 700 : 500,
    fontSize: '0.8rem',
    textAlign: 'center',
    cursor: 'pointer',
  });

  // Real confirmation view — the fields come from the booking row the API
  // returned (status, id, date, slot, price), never from local guesses.
  if (confirmed) {
    const statusLabel = String(confirmed.status || 'requested').replace(/_/g, ' ');
    const rows = [
      ['Vendor', confirmed.vendorName || service.vendorName || '—'],
      ['Service', confirmed.serviceName || service.name],
      ['Date', fmtServiceDate(confirmed.scheduledDate) || confirmed.scheduledDate],
      ['Time', confirmed.scheduledSlot],
      ['Status', statusLabel],
      ['Total', `₹${Number(confirmed.totalPrice ?? service.price ?? 0).toLocaleString('en-IN')}`],
    ];
    return (
      <div
        className="modal-overlay"
        onClick={() => setIsBookingModalOpen(false)}
        role="dialog"
        aria-modal="true"
        aria-label="Booking confirmation"
      >
        <div
          className="modal-content"
          style={{ maxWidth: 520, padding: '24px' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <CheckCircle2 size={22} color="var(--color-forest)" aria-hidden="true" />
            <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-forest)' }}>
              Booking requested
            </h3>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)', marginBottom: '16px' }}>
            {confirmed.vendorName || service.vendorName || 'The vendor'} has your request
            {confirmed.id ? ` (ref ${String(confirmed.id).slice(0, 8)})` : ''}. You pay after the visit.
          </p>

          <div
            style={{
              background: 'var(--bg-surface-subtle)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              padding: '14px 16px',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px',
              fontSize: '0.82rem',
            }}
          >
            {rows.map(([label, value]) => (
              <div key={label}>
                <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  {label}
                </div>
                <div style={{ fontWeight: 600, color: 'var(--color-charcoal)', textTransform: label === 'Status' ? 'capitalize' : 'none' }}>
                  {value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '18px' }}>
            <button
              type="button"
              onClick={() => setIsBookingModalOpen(false)}
              className="btn btn-lg"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--color-border)', color: 'var(--color-charcoal)' }}
            >
              Done
            </button>
            <button
              type="button"
              onClick={() => { setIsBookingModalOpen(false); setActiveTab('orders'); }}
              className="btn btn-primary btn-lg"
              style={{ flex: 1 }}
            >
              View my bookings
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="modal-overlay"
      onClick={() => setIsBookingModalOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={`Schedule ${service.name}`}
    >
      <form
        className="modal-content"
        style={{ maxWidth: 560 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmitBooking}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px 16px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <span className="badge badge-forest">{service.vendorName || 'Urban Service'}</span>
            <h3
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.4rem',
                color: 'var(--color-forest)',
                marginTop: '6px',
              }}
            >
              Schedule {service.name}
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
              Est. {service.durationLabel} • Pay after the service
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setIsBookingModalOpen(false)}
              style={{ padding: '6px', marginLeft: 'auto', display: 'block' }}
              aria-label="Close"
            >
              <X size={20} color="var(--color-charcoal-light)" />
            </button>              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-forest)', marginTop: '4px' }}>
                ₹{service.price}
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>
                {service.priceType === 'starting' ? 'starting at' : 'fixed rate'}
              </div>
          </div>
        </div>

        {/* Step indicator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '14px 24px',
            borderBottom: '1px solid var(--color-border)',
            background: 'var(--bg-surface-subtle)',
          }}
        >
          {STEPS.map((label, i) => {
            const n = i + 1;
            const active = step === n;
            const done = step > n;
            return (
              <React.Fragment key={label}>
                {i > 0 && (
                  <div
                    style={{
                      flex: 1,
                      height: '2px',
                      borderRadius: 'var(--radius-full)',
                      background: step > n ? 'var(--color-forest)' : 'var(--color-border)',
                    }}
                  />
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 'var(--radius-full)',
                      background: active || done ? 'var(--color-forest)' : 'var(--bg-surface)',
                      border: active || done ? 'none' : '1px solid var(--color-border)',
                      color: active || done ? '#FFFFFF' : 'var(--color-charcoal-muted)',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {done ? '✓' : n}
                  </div>
                  <span
                    style={{
                      fontWeight: active ? 700 : 500,
                      color: active ? 'var(--color-forest)' : 'var(--color-charcoal-muted)',
                      fontSize: '0.75rem',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {label}
                  </span>
                </div>
              </React.Fragment>
            );
          })}
        </div>

        {/* Step 1 — Date & Time */}
        {step === 1 && (
          <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label className="form-label">Choose Date</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                {dateOptions.map((d) => (
                  <button type="button" key={d.key} onClick={() => setSelectedDate(d.value)} style={chipStyle(selectedDate === d.value)}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="form-label">Select Time Slot</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                {TIME_SLOTS.map((slot) => (
                  <button
                    type="button"
                    key={slot}
                    onClick={() => setSelectedTimeSlot(slot)}
                    style={chipStyle(selectedTimeSlot === slot)}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 2 — Location */}
        {step === 2 && (
          <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <label className="form-label">Service Location</label>
            <div
              style={{
                background: 'var(--bg-surface-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '14px',
                border: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-charcoal)', fontSize: '0.85rem' }}>
                <MapPin size={16} color="var(--color-terracotta)" />
                <span style={{ fontWeight: 600 }}>
                  {currentSociety.name}, {currentCity.name}
                </span>
              </div>
              <span className="badge badge-sage">Gate Pass Ready</span>
            </div>
            <div>
              <label className="form-label">Add Another Address (Optional)</label>
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Flat / Tower / Society"
                className="form-input"
              />
            </div>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--color-forest)', fontSize: '0.85rem', marginBottom: '8px' }}>
                Service Area
              </div>
              {areas.length > 0 ? (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {areas.map((area) => (
                    <button
                      type="button"
                      key={area}
                      onClick={() => setSelectedArea(area)}
                      style={chipStyle(selectedArea === area)}
                    >
                      {area}
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>
                  This service is delivered online — no on-site area required.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 3 — Notes */}
        {step === 3 && (
          <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label className="form-label">Notes for the Gardener (Optional)</label>
              <textarea
                rows={4}
                value={specialNotes}
                onChange={(e) => setSpecialNotes(e.target.value)}
                placeholder="e.g. Tower 4, Flat 1102. I have 8 indoor plants, two of them with yellow leaves. Please bring extra vermicompost."
                className="form-input"
                style={{ resize: 'vertical' }}
              />
            </div>
            <div>
              <label className="form-label">Upload Photos (Optional)</label>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <label
                  style={{
                    padding: '10px 16px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px dashed var(--color-border)',
                    background: 'var(--bg-surface)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--color-forest)',
                  }}
                >
                  <input type="file" accept="image/*" multiple style={{ display: 'none' }} />
                  <Plus size={14} /> Add Photos
                </label>
                <span style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)' }}>
                  JPG, PNG or WebP • up to 5 MB each
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Step 4 — Summary & Confirm */}
        {step === 4 && (
          <div style={{ padding: '20px 24px 24px' }}>
            <div
              style={{
                background: 'var(--bg-surface-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '16px',
                border: '1px solid var(--color-border)',
                marginBottom: '16px',
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--color-forest)', marginBottom: '12px' }}>Booking Summary</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '0.82rem', color: 'var(--color-charcoal)' }}>
                <div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em' }}>VENDOR</div>
                  <div style={{ fontWeight: 600 }}>{service.vendorName || 'NIVA Certified Mali'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em' }}>SERVICE</div>
                  <div style={{ fontWeight: 600 }}>{service.name}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em' }}>DATE</div>
                  <div style={{ fontWeight: 600 }}>{selectedDate}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em' }}>TIME</div>
                  <div style={{ fontWeight: 600 }}>{selectedTimeSlot}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em' }}>DURATION</div>
                  <div style={{ fontWeight: 600 }}>{service.durationLabel}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.04em' }}>LOCATION</div>
                  <div style={{ fontWeight: 600 }}>{locationLabel}</div>
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: '14px',
                  paddingTop: '12px',
                  borderTop: '1px solid var(--color-border)',
                }}
              >
                <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>Total (pay after service)</span>
                <span style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--color-forest)' }}>₹{service.price}</span>
              </div>
            </div>
            {error && (
              <div
                role="alert"
                style={{
                  background: '#fdecea',
                  border: '1px solid #f5c6c0',
                  color: '#b3261e',
                  borderRadius: 'var(--radius-md)',
                  padding: '10px 12px',
                  fontSize: '0.8rem',
                  marginBottom: '12px',
                }}
              >
                {error}
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={prevStep}
                className="btn btn-lg"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--color-border)', color: 'var(--color-charcoal)' }}
              >
                Back
              </button>
              <button type="submit" className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={submitting}>
                {submitting ? 'Booking…' : 'Confirm Booking'}
              </button>
            </div>
          </div>
        )}

        {/* Footer nav (steps 1–3) */}
        {step < 4 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 24px',
              borderTop: '1px solid var(--color-border)',
              background: 'var(--bg-surface)',
            }}
          >
            {step > 1 ? (
              <button
                type="button"
                onClick={prevStep}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--color-border)',
                  background: 'var(--bg-surface)',
                  color: 'var(--color-charcoal)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Back
              </button>
            ) : (
              <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                Free cancellation up to 2 hrs before the slot
              </span>
            )}
            <button
              type="button"
              onClick={nextStep}
              style={{
                padding: '8px 22px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--color-forest)',
                color: '#FFFFFF',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                border: 'none',
              }}
            >
              Next →
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
