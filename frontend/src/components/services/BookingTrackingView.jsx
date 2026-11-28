import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useGarden } from '../../context/GardenContext';
import {
  ArrowLeft, MapPin, XCircle, RefreshCw, Wrench, LifeBuoy, CalendarDays,
  Clock, Star, Store, IndianRupee,
} from 'lucide-react';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import { navigateToHash } from '../../lib/router';
import { fmtServiceDate } from '../../lib/serviceDate';
import {
  BOOKING_STAGE_COPY, BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE, BOOKING_TERMINAL,
  bookingTimeline, formatBookingTime,
} from '../../lib/bookingStages';
import { BookingReviewForm, BookingReportView } from './BookingReview';

// =====================================================================
// Service booking tracking — a full page (not a drawer or modal). Every
// value comes from GET /api/services/bookings/:id (owner-only) and the
// timeline is built from persisted vendor_service_booking_events rows, so a
// refresh shows exactly what happened. The booking is never presented as
// confirmed just because it was submitted, and no gardener, phone number,
// GPS position or arrival estimate is displayed — NIVA has no assignment or
// live-tracking integration.
// =====================================================================

const STATE_STYLE = {
  done: { dot: 'var(--color-forest)', text: 'var(--color-forest)', ring: 'var(--color-forest)' },
  current: { dot: 'var(--color-terracotta)', text: 'var(--color-forest)', ring: 'var(--color-terracotta)' },
  upcoming: { dot: '#D2DCD5', text: 'var(--color-charcoal-light)', ring: '#D2DCD5' },
  cancelled: { dot: '#B3261E', text: '#B3261E', ring: '#B3261E' },
};

function TimelineRow({ row, last }) {
  const tone = STATE_STYLE[row.state] || STATE_STYLE.upcoming;
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 26, flexShrink: 0 }}>
        <div
          style={{
            width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
            background: row.state === 'upcoming' ? 'var(--bg-surface)' : tone.dot,
            border: `2px solid ${tone.ring}`,
            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.7rem', fontWeight: 800,
            ...(row.state === 'current' ? { animation: 'pulseGlow 2s infinite' } : {}),
          }}
        >
          {row.state === 'done' ? '✓' : row.state === 'current' ? '•' : row.state === 'cancelled' ? '✕' : ''}
        </div>
        {!last && (
          <div
            style={{
              width: 2, flex: 1, minHeight: 26,
              background: row.state === 'done' ? 'var(--color-forest)' : 'var(--color-border)',
            }}
          />
        )}
      </div>
      <div style={{ paddingBottom: last ? 0 : 18, flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: '0.92rem', color: tone.text }}>{row.label}</span>
          {row.at && (
            <span style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>
              {formatBookingTime(row.at)}
            </span>
          )}
        </div>
        <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>{row.sub}</div>
      </div>
    </div>
  );
}

export default function BookingTrackingView({ bookingId, onBack }) {
  const { setActiveTab } = useGarden();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  // Cancelling cannot be undone online — the first tap only arms the button.
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const mountedRef = useRef(true);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!bookingId) return;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const data = await vendorServicesApi.getServiceBooking(bookingId);
      if (!mountedRef.current) return;
      setBooking(data);
      setNotFound(false);
      setRefreshedAt(Date.now());
    } catch (err) {
      if (!mountedRef.current) return;
      if (/\b404\b/.test(String(err.message)) || /not found/i.test(String(err.message))) setNotFound(true);
      else setError(err.message || 'Could not load this booking.');
    } finally {
      if (mountedRef.current && !quiet) setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    mountedRef.current = true;
    load();
    return () => { mountedRef.current = false; };
  }, [load]);

  useEffect(() => {
    const onFocus = () => { if (document.visibilityState !== 'hidden') load({ quiet: true }); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [load]);

  const backToBookings = () => {
    if (onBack) onBack();
    else navigateToHash('#/orders');
  };

  const cancelBooking = async () => {
    if (!confirmCancel) {
      setConfirmCancel(true);
      return;
    }
    setConfirmCancel(false);
    setCancelling(true);
    setActionError(null);
    try {
      await vendorServicesApi.cancelServiceBooking(bookingId);
      await load({ quiet: true });
    } catch (err) {
      setActionError(err.message || 'Could not cancel this booking.');
    } finally {
      setCancelling(false);
    }
  };

  const status = booking?.status;
  const terminal = BOOKING_TERMINAL.has(status);
  // Customer actions come from the server's own eligibility flag. allowedNext
  // is the vendor/admin map and also lists cancelling an on-the-way visit, so
  // it cannot decide what THIS customer may do.
  const canCancel = !!booking && booking.customerCanCancel === true;
  const canReview = status === 'completed' && !booking?.reviewed;
  const rows = booking ? bookingTimeline(booking, booking.events || []) : [];
  const tone = BOOKING_STATUS_TONE[status] || BOOKING_STATUS_TONE.requested;
  const supportHref = `mailto:support@niva.in?subject=${encodeURIComponent(
    `Help with booking #${String(bookingId || '').slice(0, 8).toUpperCase()}`,
  )}`;

  const money = [
    ['Service price', Number(booking?.basePrice || 0)],
    ['Travel fee', Number(booking?.travelFee || 0)],
    ['Additional charges', Number(booking?.extraCharges || 0)],
  ].filter(([, v]) => v > 0);

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: '20px 16px 90px' }}>
      <button
        onClick={backToBookings}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
          color: 'var(--color-forest)', fontWeight: 700, fontSize: '0.86rem', cursor: 'pointer',
          // 32px min height keeps the tap target usable on phones (the bare
          // text was 18px tall).
          padding: '7px 2px', minHeight: 32, marginBottom: 8,
        }}
      >
        <ArrowLeft size={16} /> Back to My Orders
      </button>

      {loading && (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--color-charcoal-muted)' }}>
          <RefreshCw size={22} style={{ animation: 'spin 1s linear infinite' }} aria-hidden="true" />
          <p style={{ marginTop: 10, fontSize: 14 }}>Loading your booking…</p>
        </div>
      )}

      {!loading && notFound && (
        <div style={{ textAlign: 'center', padding: '50px 20px' }}>
          <Wrench size={40} style={{ color: '#A9B89F', marginBottom: 10 }} aria-hidden="true" />
          <h2 style={{ margin: '0 0 6px' }}>Booking not found</h2>
          <p style={{ color: 'var(--color-charcoal-muted)', fontSize: 14 }}>
            This booking does not exist, or it belongs to another account.
          </p>
          <button className="btn btn-primary" onClick={backToBookings} style={{ marginTop: 12 }}>
            Back to My Orders
          </button>
        </div>
      )}

      {!loading && error && (
        <div style={{ textAlign: 'center', padding: '50px 20px' }}>
          <XCircle size={38} style={{ color: '#b3261e', marginBottom: 10 }} aria-hidden="true" />
          <h2 style={{ margin: '0 0 6px' }}>Could not load this booking</h2>
          <p style={{ color: 'var(--color-charcoal-muted)', fontSize: 14, margin: '0 0 16px' }}>{error}</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => load()}>Try again</button>
            <button className="btn btn-secondary" onClick={backToBookings}>Back to My Orders</button>
          </div>
        </div>
      )}

      {!loading && !error && !notFound && booking && (
        <>
          {/* Header */}
          <div
            style={{
              background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
              color: '#FFFFFF', borderRadius: 'var(--radius-lg, 16px)', padding: '22px 22px', marginBottom: 18,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <span
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: 'rgba(169, 184, 159, 0.25)', color: '#D4DDD7',
                  padding: '4px 12px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 700,
                }}
              >
                <Wrench size={13} color="#D4A373" aria-hidden="true" />
                Booking #{String(booking.id).slice(0, 8).toUpperCase()}
              </span>
              <span style={{ background: tone.bg, color: tone.color, padding: '4px 12px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 800 }}>
                {BOOKING_STATUS_LABEL[status] || status}
              </span>
              {booking.source === 'niva_care' && (
                <span style={{ background: 'rgba(255,255,255,0.16)', color: '#F6F2E9', padding: '4px 12px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 700 }}>
                  NIVA Care visit
                </span>
              )}
            </div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: '#F6F2E9', margin: '0 0 4px' }}>
              {BOOKING_STAGE_COPY[status]?.label || BOOKING_STATUS_LABEL[status] || 'Booking'}
            </h1>
            <p style={{ fontSize: '0.88rem', color: '#F6F2E9', margin: '0 0 2px', fontWeight: 600 }}>
              {booking.serviceEmoji} {booking.serviceName} · {booking.vendorName}
            </p>
            <p style={{ fontSize: '0.84rem', color: '#D4DDD7', margin: 0 }}>
              {fmtServiceDate(booking.scheduledDate)} at {booking.scheduledSlot}
              {booking.durationLabel ? ` · ${booking.durationLabel}` : ''}
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
              gap: 16,
              alignItems: 'start',
            }}
          >
            {/* Timeline */}
            <div className="card-base" style={{ padding: '18px 18px 6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                  Booking timeline
                </h2>
                <button
                  onClick={() => load({ quiet: true })}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer', padding: '7px 6px', minHeight: 32 }}
                >
                  <RefreshCw size={13} aria-hidden="true" /> Refresh
                </button>
              </div>

              {rows.map((row, i) => (
                <TimelineRow key={`${row.key}-${i}`} row={row} last={i === rows.length - 1} />
              ))}

              <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-light)', padding: '10px 0 4px 38px' }}>
                {refreshedAt ? `Last checked ${formatBookingTime(new Date(refreshedAt).toISOString())}` : null}
                {booking.updatedAt ? ` · Booking updated ${formatBookingTime(booking.updatedAt)}` : ''}
              </div>

              <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', padding: '6px 0 14px 38px', lineHeight: 1.5 }}>
                Steps are recorded by {booking.vendorName} as the booking progresses. NIVA does not assign an
                individual gardener in the app, so no provider name, phone number or live location is shown.
              </div>
            </div>

            {/* Details */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card-base" style={{ padding: '18px' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
                  Appointment
                </h2>
                <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)' }}>
                  <CalendarDays size={15} color="var(--color-terracotta)" aria-hidden="true" />
                  <span>{fmtServiceDate(booking.scheduledDate)} · {booking.scheduledSlot}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)', marginTop: 8 }}>
                  <MapPin size={15} color="var(--color-terracotta)" aria-hidden="true" />
                  <span style={{ minWidth: 0 }}>
                    {booking.addressText}
                    {booking.areaLabel ? ` · ${booking.areaLabel}` : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)', marginTop: 8 }}>
                  <Clock size={15} color="var(--color-terracotta)" aria-hidden="true" />
                  <span>{booking.durationLabel || 'Duration set by the vendor'}{booking.serviceType === 'online' ? ' · online service' : ''}</span>
                </div>
                {booking.notes && (
                  <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: 10, lineHeight: 1.5 }}>
                    Your notes: {booking.notes}
                  </p>
                )}
              </div>

              <div className="card-base" style={{ padding: '18px' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
                  Price
                </h2>
                {money.map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', marginBottom: 4 }}>
                    <span>{label}</span><span>₹{value.toLocaleString('en-IN')}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--color-border)', paddingTop: 8, marginTop: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>
                    <IndianRupee size={13} aria-hidden="true" /> Total (pay after the service)
                  </span>
                  <span style={{ fontWeight: 800, fontSize: 16 }}>₹{Number(booking.totalPrice).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="card-base" style={{ padding: '18px' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
                  Actions
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {canCancel && (
                    <button
                      onClick={cancelBooking}
                      disabled={cancelling}
                      className="btn btn-secondary"
                      style={{ justifyContent: 'center', color: '#b3261e' }}
                    >
                      <XCircle size={15} />{' '}
                      {cancelling ? 'Cancelling…' : confirmCancel ? 'Tap again to confirm cancellation' : 'Cancel this booking'}
                    </button>
                  )}
                  {canReview && !reviewing && (
                    <button className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={() => setReviewing(true)}>
                      <Star size={15} /> Rate this service
                    </button>
                  )}
                  {booking.vendorSlug && (
                    <button
                      className="btn btn-secondary"
                      style={{ justifyContent: 'center' }}
                      onClick={() => { setActiveTab('vendor-store'); }}
                    >
                      <Store size={15} /> Visit {booking.vendorName}
                    </button>
                  )}
                  <a href={supportHref} className="btn btn-secondary" style={{ justifyContent: 'center', textDecoration: 'none' }}>
                    <LifeBuoy size={15} /> Contact NIVA support
                  </a>
                  {!terminal && !canCancel && (
                    <p style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', margin: 0, lineHeight: 1.5 }}>
                      The provider is already on the way, so this visit can no longer be cancelled online. Ask{' '}
                      {booking.vendorName} or NIVA support to stop it.
                    </p>
                  )}
                  {!terminal && (
                    <p style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', margin: 0, lineHeight: 1.5 }}>
                      Rescheduling is handled by {booking.vendorName}: when they move the visit, the new date and
                      time replace the appointment above and appear in the timeline.
                    </p>
                  )}
                  {actionError && (
                    <div role="alert" style={{ background: '#fdecea', border: '1px solid #f5c6c0', color: '#b3261e', borderRadius: 8, padding: '9px 11px', fontSize: '0.78rem' }}>
                      {actionError}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {reviewing && (
            <div className="card-base" style={{ padding: '18px', marginTop: 16 }}>
              <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px' }}>
                Rate {booking.serviceName}
              </h2>
              <BookingReviewForm booking={booking} onDone={() => { setReviewing(false); load({ quiet: true }); }} />
            </div>
          )}

          {status === 'completed' && (
            <div className="card-base" style={{ padding: '18px', marginTop: 16 }}>
              <BookingReportView booking={booking} />
            </div>
          )}

          {/* Persisted history */}
          <div className="card-base" style={{ padding: '18px', marginTop: 16 }}>
            <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
              Recorded updates
            </h2>
            {(booking.events || []).slice().reverse().map((e, i) => (
              <div key={`${e.status}-${e.occurredAt}-${i}`} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 9, height: 9, borderRadius: '50%', marginTop: 5, flexShrink: 0,
                    background: BOOKING_TERMINAL.has(e.status) ? '#b3261e' : 'var(--color-forest)',
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>
                    {BOOKING_STATUS_LABEL[e.status] || e.status}
                    {e.actorRole && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)', fontWeight: 500 }}>
                        {' '}· {e.actorRole === 'customer' ? 'you' : e.actorRole}
                      </span>
                    )}
                  </div>
                  {e.note && <div style={{ fontSize: 12.5, color: 'var(--color-charcoal-muted)' }}>{e.note}</div>}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--color-charcoal-muted)', whiteSpace: 'nowrap' }}>
                  {formatBookingTime(e.occurredAt)}
                </div>
              </div>
            ))}
            {!(booking.events || []).length && (
              <div style={{ fontSize: 13.5, color: 'var(--color-charcoal-muted)' }}>
                No status updates recorded yet.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
