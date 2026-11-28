import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useGarden } from '../../context/GardenContext';
import {
  ArrowLeft, MapPin, XCircle, RefreshCw, CheckCircle2, Package, LifeBuoy,
  CreditCard, Truck, Store, Clock,
} from 'lucide-react';
import * as api from '../../lib/api';
import { navigateToHash } from '../../lib/router';
import { paymentStatusLabel, simulatedOutcomeFromReference } from '../../lib/paymentPresentation';
import {
  ORDER_EVENT_LABELS,
  ORDER_STATUS_SHORT,
  orderHeading,
  orderTimeline,
  formatOrderTime,
  formatOrderDate,
} from '../../lib/orderStages';

// =====================================================================
// Order tracking — a full page (not a drawer or modal). Every value on
// screen comes from GET /api/orders/:id, which enforces that the caller is
// the customer who placed the order (or its vendor / an admin). The timeline
// is built from persisted order_events, so a refresh always shows the same
// truth the database holds. No courier, GPS, ETA or payment claim is invented.
// =====================================================================

const STATE_STYLE = {
  done: { dot: 'var(--color-forest)', text: 'var(--color-forest)', ring: 'var(--color-forest)' },
  current: { dot: 'var(--color-terracotta)', text: 'var(--color-forest)', ring: 'var(--color-terracotta)' },
  upcoming: { dot: '#D2DCD5', text: 'var(--color-charcoal-light)', ring: '#D2DCD5' },
  cancelled: { dot: '#B3261E', text: '#B3261E', ring: '#B3261E' },
};

const PAYMENT_LABEL = { cod: 'Cash on delivery', upi: 'UPI', card: 'Card', netbanking: 'Net banking' };

// The nursery's note often restates the stage label ("Packed and ready" vs
// "Packed & ready") — show it only when it actually adds information.
const normalise = (s) => String(s || '').toLowerCase().replace(/\band\b/g, '').replace(/[^a-z0-9]/g, '');
const sameText = (a, b) => normalise(a) === normalise(b);

function TimelineRow({ row, last }) {
  const tone = STATE_STYLE[row.state] || STATE_STYLE.upcoming;
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      {/* Rail */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 26, flexShrink: 0 }}>
        <div
          style={{
            width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
            background: row.state === 'done' || row.state === 'current' || row.state === 'cancelled' ? tone.dot : 'var(--bg-surface)',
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

      {/* Copy */}
      <div style={{ paddingBottom: last ? 0 : 18, flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: '0.92rem', color: tone.text }}>{row.label}</span>
          {row.at && (
            <span style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>
              {formatOrderTime(row.at)}
            </span>
          )}
        </div>
        <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>
          {row.sub}
          {row.state === 'upcoming' && !row.at ? ' · no date yet' : ''}
        </div>
      </div>
    </div>
  );
}

export default function OrderTrackingView({ orderId, onBack }) {
  const { setActiveTab, setSelectedVendorId, refreshMyOrders } = useGarden();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [retryingDemoPayment, setRetryingDemoPayment] = useState(false);
  const [demoPaymentError, setDemoPaymentError] = useState('');
  // Cancelling cannot be undone online — the first tap only arms the button.
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const mountedRef = useRef(true);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!orderId) return;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const data = await api.getOrder(orderId);
      if (!mountedRef.current) return;
      setOrder(data);
      setNotFound(false);
      setRefreshedAt(Date.now());
    } catch (err) {
      if (!mountedRef.current) return;
      if (/\b404\b/.test(String(err.message)) || /not found/i.test(String(err.message))) setNotFound(true);
      else setError(err.message || 'Could not load this order.');
    } finally {
      if (mountedRef.current && !quiet) setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    mountedRef.current = true;
    load();
    return () => { mountedRef.current = false; };
  }, [load]);

  // Statuses change on the nursery side while the customer watches the page —
  // re-check when the tab regains focus instead of polling in the background.
  useEffect(() => {
    const onFocus = () => { if (document.visibilityState !== 'hidden') load({ quiet: true }); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [load]);

  const backToOrders = () => {
    if (onBack) onBack();
    else navigateToHash('#/orders');
  };

  const cancelOrder = async () => {
    if (!confirmCancel) {
      setConfirmCancel(true);
      return;
    }
    setConfirmCancel(false);
    setCancelling(true);
    setActionError(null);
    try {
      await api.updateOrderStatus(orderId, 'cancelled');
      await refreshMyOrders({ silent: true });
      await load({ quiet: true });
    } catch (err) {
      // Real failure, shown where the action lives.
      setActionError(err.message || 'Could not cancel this order.');
    } finally {
      setCancelling(false);
    }
  };

  const retryDemoPayment = async () => {
    setRetryingDemoPayment(true);
    setDemoPaymentError('');
    try {
      await api.simulateDemoPayment(orderId, 'success');
      await load({ quiet: true });
      await refreshMyOrders({ silent: true });
    } catch (err) {
      setDemoPaymentError(err.message || 'Could not retry the simulated payment. Please try again.');
    } finally {
      setRetryingDemoPayment(false);
    }
  };

  // Server-computed, not derived from the transition map: the map also lists
  // the nursery's own cancel rights, so using it here offered a Cancel button
  // the API refuses once packing has started.
  const canCancel = !!order && order.customerCanCancel === true;
  const rows = order
    ? orderTimeline(order.status || 'pending', order.deliveryType || 'delivery', order.events || [], order.createdAt)
    : [];
  const terminal = ['cancelled', 'declined'].includes(order?.status);
  const isPickup = order?.deliveryType === 'pickup';
  const demoOutcome = simulatedOutcomeFromReference(order?.paymentReference);
  const supportHref = `mailto:support@niva.in?subject=${encodeURIComponent(
    `Help with order #${String(orderId || '').slice(0, 8).toUpperCase()}`,
  )}`;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: '20px 16px 90px' }}>
      <button
        onClick={backToOrders}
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
          <p style={{ marginTop: 10, fontSize: 14 }}>Loading your order…</p>
        </div>
      )}

      {!loading && notFound && (
        <div style={{ textAlign: 'center', padding: '50px 20px' }}>
          <Package size={40} style={{ color: '#A9B89F', marginBottom: 10 }} aria-hidden="true" />
          <h2 style={{ margin: '0 0 6px' }}>Order not found</h2>
          <p style={{ color: 'var(--color-charcoal-muted)', fontSize: 14 }}>
            This order does not exist, or it belongs to another account.
          </p>
          <button className="btn btn-primary" onClick={backToOrders} style={{ marginTop: 12 }}>
            Back to My Orders
          </button>
        </div>
      )}

      {!loading && error && (
        <div style={{ textAlign: 'center', padding: '50px 20px' }}>
          <XCircle size={38} style={{ color: '#b3261e', marginBottom: 10 }} aria-hidden="true" />
          <h2 style={{ margin: '0 0 6px' }}>Could not load this order</h2>
          <p style={{ color: 'var(--color-charcoal-muted)', fontSize: 14, margin: '0 0 16px' }}>{error}</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => load()}>Try again</button>
            <button className="btn btn-secondary" onClick={backToOrders}>Back to My Orders</button>
          </div>
        </div>
      )}

      {!loading && !error && !notFound && order && (
        <>
          {/* Header */}
          <div
            style={{
              background: 'linear-gradient(135deg, var(--color-forest) 0%, var(--color-forest-dark) 100%)',
              color: '#FFFFFF', borderRadius: 'var(--radius-lg, 16px)', padding: '22px 22px',
              marginBottom: 18,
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
                <Package size={13} color="#D4A373" aria-hidden="true" />
                Order #{String(order.id).slice(0, 8).toUpperCase()}
              </span>
              <span
                style={{
                  background: terminal ? 'rgba(179,38,30,0.28)' : 'rgba(255,255,255,0.16)',
                  color: '#F6F2E9', padding: '4px 12px', borderRadius: 999,
                  fontSize: '0.76rem', fontWeight: 700,
                }}
              >
                {ORDER_STATUS_SHORT[order.status] || String(order.status || '').replace(/_/g, ' ')}
              </span>
            </div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: '#F6F2E9', margin: '0 0 4px' }}>
              {orderHeading(order.status)}
            </h1>
            <p style={{ fontSize: '0.84rem', color: '#D4DDD7', margin: 0 }}>
              Placed on {formatOrderDate(order.createdAt)} · from {order.vendorName || 'the nursery'}
              {order.paymentMethod ? ` · ${PAYMENT_LABEL[order.paymentMethod] || order.paymentMethod}` : ''}
            </p>
          </div>

          {/* Details + timeline */}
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
                  Fulfilment timeline
                </h2>
                <button
                  onClick={() => load({ quiet: true })}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer', padding: '7px 6px', minHeight: 32 }}
                >
                  <RefreshCw size={13} aria-hidden="true" /> Refresh
                </button>
              </div>

              {rows.map((row, i) => (
                <TimelineRow key={row.key} row={row} last={i === rows.length - 1} />
              ))}

              {refreshedAt && (
                <div style={{ fontSize: '0.7rem', color: 'var(--color-charcoal-light)', padding: '10px 0 0 38px' }}>
                  Last checked {formatOrderTime(new Date(refreshedAt).toISOString())}
                </div>
              )}

              <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', padding: '12px 0 14px 38px', lineHeight: 1.5 }}>
                {isPickup
                  ? 'Collect this order from the nursery counter. Updates above are recorded by the nursery itself.'
                  : 'Updates above are recorded by the NIVA nursery that fulfils this order. There is no third-party courier tracking number for this order, and no delivery estimate is promised until it is out for delivery.'}
              </div>
            </div>

            {/* Details column */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card-base" style={{ padding: '18px' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
                  Delivery details
                </h2>
                <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)' }}>
                  {isPickup ? <Store size={15} color="var(--color-terracotta)" aria-hidden="true" /> : <MapPin size={15} color="var(--color-terracotta)" aria-hidden="true" />}
                  <span style={{ minWidth: 0 }}>
                    {isPickup ? 'Pickup from the nursery' : order.deliveryAddress || 'Delivery address not recorded'}
                  </span>
                </div>
                {order.deliverySlot && (
                  <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)', marginTop: 8 }}>
                    <Clock size={15} color="var(--color-terracotta)" aria-hidden="true" />
                    <span>
                      Requested window: <strong>{order.deliverySlot}</strong>
                      <span style={{ color: 'var(--color-charcoal-muted)' }}> (your chosen slot, confirmed by the nursery — not a guaranteed time)</span>
                    </span>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)', marginTop: 8 }}>
                  <Truck size={15} color="var(--color-terracotta)" aria-hidden="true" />
                  <span>
                    Delivery charge:{' '}
                    <strong>{Number(order.deliveryFee || 0) === 0 ? 'FREE' : `₹${Number(order.deliveryFee).toLocaleString('en-IN')}`}</strong>
                  </span>
                </div>
              </div>

              <div className="card-base" style={{ padding: '18px' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
                  Payment
                </h2>
                <div style={{ display: 'flex', gap: 8, fontSize: '0.84rem', color: 'var(--color-charcoal)' }}>
                  <CreditCard size={15} color="var(--color-terracotta)" aria-hidden="true" />
                  <span>
                    {demoOutcome ? 'Online payment · DEMO / SIMULATED' : order.paymentMethod ? PAYMENT_LABEL[order.paymentMethod] || order.paymentMethod : 'Payment method not recorded'} ·{' '}
                    <strong style={{ textTransform: 'capitalize' }}>
                      {paymentStatusLabel(order.paymentStatus, order.paymentReference)}
                    </strong>
                  </span>
                </div>
                {order.paymentReference && (
                  <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: 6, overflowWrap: 'anywhere' }}>
                    {demoOutcome ? 'Simulated transaction reference' : 'Reference'} {order.paymentReference}
                  </div>
                )}
                <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: 6, lineHeight: 1.5 }}>
                  {demoOutcome
                    ? `DEMO / SIMULATED · ${demoOutcome.toUpperCase()}. No payment was collected and no money was charged.`
                    : order.paymentStatus === 'paid'
                    ? 'Recorded as paid against this order in NIVA’s database.'
                    : order.paymentStatus === 'test'
                      ? 'Test payment mode — no money was charged for this order. Pay cash on delivery or wait for online payments to go live.'
                      : order.paymentStatus === 'refunded'
                      ? 'This order was cancelled and its payment marked refunded.'
                      : terminal
                        ? 'No payment was captured — this order is closed.'
                        : 'Payable as agreed with the nursery — no payment has been captured yet.'}
                </div>
                {demoOutcome && ['failure', 'pending'].includes(demoOutcome) && !terminal && (
                  <div style={{ marginTop: 12 }}>
                    <button type="button" className="btn btn-secondary" onClick={retryDemoPayment} disabled={retryingDemoPayment}>
                      {retryingDemoPayment ? 'Retrying simulated payment…' : 'Retry demo payment as success'}
                    </button>
                    {demoPaymentError && <p role="alert" style={{ margin: '8px 0 0', color: '#b3261e', fontSize: '0.78rem' }}>{demoPaymentError}</p>}
                  </div>
                )}
              </div>

              <div className="card-base" style={{ padding: '18px' }}>
                <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
                  Actions
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {canCancel && (
                    <button
                      onClick={cancelOrder}
                      disabled={cancelling}
                      className="btn btn-secondary"
                      style={{ justifyContent: 'center', color: '#b3261e' }}
                    >
                      <XCircle size={15} />{' '}
                      {cancelling ? 'Cancelling…' : confirmCancel ? 'Tap again to confirm cancellation' : 'Cancel this order'}
                    </button>
                  )}
                  {!canCancel && !terminal && (
                    <p style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', margin: 0, lineHeight: 1.5 }}>
                      This order can no longer be cancelled online — packing has started. Contact NIVA support if
                      something is wrong.
                    </p>
                  )}
                  {order.vendorSlug && (
                    <button
                      className="btn btn-secondary"
                      style={{ justifyContent: 'center' }}
                      onClick={() => { setSelectedVendorId(order.vendorSlug); setActiveTab('vendor-store'); }}
                    >
                      <Store size={15} /> Visit {order.vendorName || 'the nursery'}
                    </button>
                  )}
                  <a
                    href={supportHref}
                    className="btn btn-secondary"
                    style={{ justifyContent: 'center', textDecoration: 'none' }}
                  >
                    <LifeBuoy size={15} /> Contact NIVA support
                  </a>
                  <p style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', margin: 0, lineHeight: 1.5 }}>
                    Returns, replacements and damaged-in-transit claims are handled by NIVA support — there is no
                    self-service return flow yet.
                  </p>
                  {actionError && (
                    <div role="alert" style={{ background: '#fdecea', border: '1px solid #f5c6c0', color: '#b3261e', borderRadius: 8, padding: '9px 11px', fontSize: '0.78rem' }}>
                      {actionError}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Items + money */}
          <div className="card-base" style={{ padding: '18px', marginTop: 16 }}>
            <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
              Items in this order
            </h2>
            {(order.items || []).map((item, idx) => (
              <div key={item.id || idx} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
                {item.image && (
                  <img src={api.assetUrl(item.image)} alt="" style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, fontSize: 14, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{item.plantName}</div>
                  <div style={{ color: 'var(--color-charcoal-muted)', fontSize: 12.5 }}>
                    ₹{Number(item.unitPrice).toLocaleString('en-IN')} × {item.quantity}
                  </div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>₹{Number(item.subtotal).toLocaleString('en-IN')}</div>
              </div>
            ))}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                <span>Items subtotal</span><span>₹{Number(order.subtotal || 0).toLocaleString('en-IN')}</span>
              </div>
              {Number(order.discountAmount || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success, #2E7D32)' }}>
                  <span>Society discount</span><span>-₹{Number(order.discountAmount).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                <span>Delivery charge</span>
                <span>{Number(order.deliveryFee || 0) === 0 ? 'FREE' : `₹${Number(order.deliveryFee).toLocaleString('en-IN')}`}</span>
              </div>
              {Number(order.installationFee || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                  <span>Mali installation</span><span>₹{Number(order.installationFee).toLocaleString('en-IN')}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed var(--color-border)', paddingTop: 10, marginTop: 8 }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)' }}>Order total</span>
              <span style={{ fontWeight: 800, fontSize: 17 }}>₹{Number(order.totalAmount).toLocaleString('en-IN')}</span>
            </div>
          </div>

          {/* Recorded updates — the raw persisted history */}
          <div className="card-base" style={{ padding: '18px', marginTop: 16 }}>
            <h2 style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 12px' }}>
              Recorded updates
            </h2>
            {(order.events || []).slice().reverse().map((e, i) => (
              <div key={`${e.status}-${e.occurredAt}-${i}`} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10 }}>
                <CheckCircle2
                  size={15}
                  color={['cancelled', 'declined'].includes(e.status) ? '#b3261e' : '#2d6a4f'}
                  style={{ marginTop: 2, flexShrink: 0 }}
                  aria-hidden="true"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{ORDER_EVENT_LABELS[e.status] || e.status}</div>
                  {e.note && !sameText(e.note, ORDER_EVENT_LABELS[e.status]) && (
                    <div style={{ fontSize: 12.5, color: 'var(--color-charcoal-muted)' }}>{e.note}</div>
                  )}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--color-charcoal-muted)', whiteSpace: 'nowrap' }}>
                  {formatOrderTime(e.occurredAt)}
                </div>
              </div>
            ))}
            {!(order.events || []).length && (
              <div style={{ fontSize: 13.5, color: 'var(--color-charcoal-muted)' }}>
                No fulfilment updates recorded yet.
              </div>
            )}
          </div>

          {order.status === 'completed' && (
            <div className="card-base" style={{ padding: '18px', marginTop: 16 }}>
              <span className="badge badge-sage">Delivered</span>
              <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal)', margin: '10px 0 0' }}>
                Your plants are with you. Watering and care schedules for this delivery live in{' '}
                <button
                  onClick={() => setActiveTab('my-garden')}
                  style={{ background: 'none', border: 'none', color: 'var(--color-forest)', fontWeight: 700, cursor: 'pointer', fontSize: '0.84rem', padding: 0, textDecoration: 'underline' }}
                >
                  My Garden
                </button>.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
