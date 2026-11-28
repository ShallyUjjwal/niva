// MyServiceBookings — §6 customer view of vendor-service bookings.
// Rendered as a "Services" tab inside My Orders. Each card summarises the
// booking and links to its own tracking page (#/bookings/<id>), where the
// full persisted timeline, price breakdown and actions live. Status labels,
// tones and the mini progress ladder come from lib/bookingStages.js — the
// same module the tracking page uses, so the two never drift.
import React, { useState, useEffect, useCallback } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import { fmtServiceDate } from '../../lib/serviceDate';
import { navigateToHash } from '../../lib/router';
import {
  BOOKING_LIFECYCLE, BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, BOOKING_TERMINAL,
} from '../../lib/bookingStages';
import { BookingReviewForm, BookingReportView } from './BookingReview';
import { Wrench, XCircle, Star, MapPinned } from 'lucide-react';

// Compact ladder for the list card. Rendered from the shared lifecycle so it
// can never disagree with the tracking page's timeline.
function StatusTimeline({ status }) {
  if (status === 'rescheduled') {
    // Not a failure and not a rung on the ladder — the new appointment is on
    // the card above, and the history explains who moved it.
    return (
      <div style={{ fontSize: '0.8rem', color: BOOKING_STATUS_TONE.rescheduled.color, fontWeight: 700 }}>
        Appointment moved — the new date and time are shown above.
      </div>
    );
  }
  if (BOOKING_TERMINAL.has(status)) {
    return (
      <div style={{ fontSize: '0.8rem', color: BOOKING_STATUS_TONE[status].color, fontWeight: 700 }}>
        This booking was {BOOKING_STATUS_LABEL[status].toLowerCase()}.
      </div>
    );
  }
  const idx = BOOKING_LIFECYCLE.indexOf(status);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 0, flexWrap: 'wrap', rowGap: 8 }}>
      {BOOKING_LIFECYCLE.map((s, i) => (
        <React.Fragment key={s}>
          {i > 0 && (
            <div style={{ width: 18, height: 2, background: i <= idx ? '#2d6a4f' : 'var(--color-border)' }} />
          )}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
            <div
              style={{
                width: 10, height: 10, borderRadius: '50%',
                background: i <= idx ? '#2d6a4f' : 'var(--color-border)',
              }}
            />
            <span
              style={{
                fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.02em',
                color: i <= idx ? '#2d6a4f' : 'var(--color-charcoal-muted)',
                textTransform: 'uppercase',
              }}
            >
              {BOOKING_STATUS_LABEL[s]}
            </span>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

export default function MyServiceBookings() {
  const { showToast } = useGarden();
  const [bookings, setBookings] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  // Cancelling a booking cannot be undone — the first tap arms the button, the
  // second one commits (matches the vendor portal's inline confirm).
  const [confirmCancel, setConfirmCancel] = useState(null);

  const load = useCallback(async () => {
    try {
      const rows = await vendorServicesApi.getMyServiceBookings();
      setBookings(rows);
    } catch {
      setBookings([]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!bookings) {
    return <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading your service bookings…</div>;
  }

  if (bookings.length === 0) {
    return (
      <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}>
        <Wrench size={36} style={{ color: '#A9B89F', marginBottom: 10 }} />
        <p style={{ fontSize: '0.9rem', margin: 0 }}>
          No service bookings yet. Book plant care, repotting or a balcony setup from any vendor's storefront.
        </p>
      </div>
    );
  }

  const cancel = async (b) => {
    if (confirmCancel !== b.id) {
      setConfirmCancel(b.id);
      return;
    }
    setConfirmCancel(null);
    setCancelling(b.id);
    try {
      await vendorServicesApi.cancelServiceBooking(b.id);
      // The row reloads showing the real cancelled status — no popup.
      await load();
    } catch (err) {
      showToast('Could not cancel', err.message, 'error');
    } finally {
      setCancelling(null);
    }
  };

  // Server-computed eligibility — the vendor's transition map also allows
  // cancelling an on-the-way visit, which a customer must not be offered.
  const canCancel = (b) => b.customerCanCancel === true;
  const openTracking = (b) => navigateToHash(`#/bookings/${b.id}`);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {bookings.map((b) => (
        <div key={b.id} className="card-base" style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.02rem', color: 'var(--color-forest)' }}>
                {b.serviceEmoji} {b.serviceName}
              </strong>
              <div style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>
                {b.vendorName} · {fmtServiceDate(b.scheduledDate)} at {b.scheduledSlot} · {b.durationLabel}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', marginTop: 2 }}>
                Booking #{String(b.id).slice(0, 8).toUpperCase()}
              </div>
              {b.source === 'niva_care' && (
                <span className="badge badge-forest" style={{ fontSize: '0.66rem', marginTop: 4 }}>NIVA Care visit</span>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="badge" style={{ background: BOOKING_STATUS_TONE[b.status].bg, color: BOOKING_STATUS_TONE[b.status].color, fontSize: '0.7rem', fontWeight: 700 }}>
                {BOOKING_STATUS_LABEL[b.status]}
              </span>
              <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 700, fontSize: '1rem', marginTop: 4 }}>
                ₹{Number(b.totalPrice).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {BOOKING_TERMINAL.has(b.status) ? null : (
            <div style={{ margin: '12px 0 4px', overflowX: 'auto' }}>
              <StatusTimeline status={b.status} />
            </div>
          )}

          <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', margin: '8px 0' }}>
            📍 {b.addressText}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => openTracking(b)}
              style={{ display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <MapPinned size={13} /> Track Booking
            </button>
            {canCancel(b) && (
              <button
                className="btn btn-secondary btn-sm"
                disabled={cancelling === b.id}
                onClick={() => cancel(b)}
                style={{ display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <XCircle size={13} />{' '}
                {cancelling === b.id
                  ? 'Cancelling…'
                  : confirmCancel === b.id ? 'Confirm cancel?' : 'Cancel Booking'}
              </button>
            )}
            {b.status === 'completed' && !b.reviewed && !reviewing && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setReviewing(b.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <Star size={13} /> Rate this service
              </button>
            )}
            {b.status === 'completed' && b.reviewed && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', color: 'var(--color-forest)', fontWeight: 600 }}>
                <Star size={13} /> Thanks — you rated this service
              </span>
            )}
          </div>

          {reviewing === b.id && (
            <BookingReviewForm booking={b} onDone={() => { setReviewing(null); load(); }} />
          )}

          {b.status === 'completed' && (
            <BookingReportView booking={b} />
          )}
        </div>
      ))}
    </div>
  );
}
