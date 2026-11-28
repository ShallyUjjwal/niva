import React, { useEffect, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import { CheckCircle2, Sparkles, Droplets, ArrowRight, X } from 'lucide-react';
import { orderStages, stageTimestamp } from '../../lib/orderStages';
import * as api from '../../lib/api';
import { receiptPaymentCopy, simulatedOutcomeFromReference } from '../../lib/paymentPresentation';

const shortTime = (iso) => {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  } catch { return ''; }
};

export default function OrderSuccessModal({ order, onClose, onPaymentUpdate }) {
  const { setActiveTab, refreshMyOrders } = useGarden();
  const [retryingDemo, setRetryingDemo] = useState(false);
  const [demoRetryError, setDemoRetryError] = useState('');

  // Escape dismisses the confirmation — same affordance as the ✕/backdrop.
  useEffect(() => {
    if (!order) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, onClose]);

  if (!order) return null;

  // Real fulfilment stages from the persisted backend status/events —
  // future stages render as pending, never as completed.
  const stageState = orderStages(order.status || 'pending', order.deliveryType || 'delivery');
  const paymentTransactions = order.paymentTransactions?.length
    ? order.paymentTransactions
    : (simulatedOutcomeFromReference(order.paymentReference)
      ? [{
        orderId: order.id,
        outcome: simulatedOutcomeFromReference(order.paymentReference),
        status: `demo_${simulatedOutcomeFromReference(order.paymentReference)}`,
        providerReference: order.paymentReference,
      }]
      : []);
  const isSimulatedPayment = paymentTransactions.length > 0;
  const demoOutcome = paymentTransactions.some((p) => p.outcome === 'failure')
    ? 'failure'
    : paymentTransactions.some((p) => p.outcome === 'pending') ? 'pending' : 'success';
  const canRetryDemoPayment = isSimulatedPayment && demoOutcome !== 'success';
  const paymentCopy = receiptPaymentCopy(order, isSimulatedPayment);

  const retryDemoPayment = async () => {
    setRetryingDemo(true);
    setDemoRetryError('');
    try {
      const ids = order.orderIds?.length ? order.orderIds : [order.id];
      const transactions = [];
      for (const orderId of ids) {
        const { payment } = await api.simulateDemoPayment(orderId, 'success');
        transactions.push({ ...payment, orderId });
      }
      const refreshed = await Promise.all(ids.map((id) => api.getOrder(id)));
      const first = refreshed[0];
      const updatedTransactions = transactions.map((payment) => {
        const saved = refreshed.find((candidate) => candidate.id === payment.orderId);
        const outcome = simulatedOutcomeFromReference(saved?.paymentReference) || payment.outcome;
        return {
          ...payment,
          outcome,
          status: `demo_${outcome}`,
          orderPaymentStatus: saved?.paymentStatus || 'test',
          providerReference: saved?.paymentReference || payment.providerReference,
        };
      });
      onPaymentUpdate?.({
        paymentStatus: first?.paymentStatus || 'test',
        paymentReference: first?.paymentReference || updatedTransactions[0]?.providerReference,
        paymentTransactions: updatedTransactions,
      });
      await refreshMyOrders({ silent: true });
    } catch (err) {
      setDemoRetryError(err.message || 'Could not retry this demo payment. Please try again.');
    } finally {
      setRetryingDemo(false);
    }
  };

  const handleGoToGarden = () => {
    onClose();
    setActiveTab('my-garden');
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      {/* Fixed-column sheet: the head stays put and the body scrolls, so the
          CTA is reachable on short and narrow viewports (it used to overflow
          the panel and get clipped by overflow:hidden). */}
      <div
        className="modal-content modal-content-lg order-confirm"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Order confirmation"
      >
        {/* Header Bar */}
        <div className="order-confirm-head">
          <button onClick={onClose} className="order-confirm-close" aria-label="Close order confirmation">
            <X size={20} />
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(169, 184, 159, 0.25)', color: '#A9B89F', padding: '4px 12px', borderRadius: 'var(--radius-full)', fontSize: '0.78rem', fontWeight: '700', marginBottom: '8px' }}>
            <CheckCircle2 size={14} color="#D4A373" /> Order Placed • ID: {String(order.id).slice(0, 8).toUpperCase()}
          </div>

          <h2 className="order-confirm-title">
            Your Little World is Growing 🌱
          </h2>
          <p style={{ fontSize: '0.9rem', color: '#D4DDD7', marginTop: '4px' }}>
            Delivering to <strong>{order.deliveryAddress}</strong>{order.deliverySlot ? ` (${order.deliverySlot})` : ''}
          </p>
        </div>

        <div className="order-confirm-body">
          
          {/* Swiggy-style Live Order Progress Tracker (Spec #34) */}
          <div style={{
            background: 'var(--bg-surface-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '24px',
            border: '1px solid var(--color-border)',
            marginBottom: '32px'
          }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '18px' }}>
              Order Progress
            </h4>
            <p style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', margin: '-10px 0 16px' }}>
              Updated by the nursery that fulfils this order — not by a courier.
            </p>

            {stageState.cancelled ? (
              <div style={{ padding: '14px 16px', background: '#FDECEA', border: '1px solid #F5C6C2', borderRadius: 'var(--radius-md)', fontSize: '0.85rem', fontWeight: 700, color: '#B3261E' }}>
                This order was cancelled. Full history is available under My Orders.
              </div>
            ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(84px, 1fr))', gap: '8px', rowGap: '16px', position: 'relative' }} className="order-stepper">
              {stageState.stages.map((s, idx) => {
                const isCurrent = stageState.current === s.key;
                const ts = s.done ? stageTimestamp(order.events, s.key, order.createdAt) : null;
                return (
                  <div key={s.key} style={{ textAlign: 'center' }}>
                    <div style={{
                      width: '32px', height: '32px', borderRadius: '50%',
                      background: s.done ? 'var(--color-forest)' : isCurrent ? 'var(--color-terracotta)' : '#D2DCD5',
                      color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      margin: '0 auto 6px auto', fontSize: '0.8rem', fontWeight: '700',
                      ...(isCurrent ? { animation: 'pulseGlow 2s infinite' } : {}),
                    }}>
                      {s.done ? '✓' : isCurrent ? '…' : idx + 1}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: '700', color: s.done || isCurrent ? 'var(--color-forest)' : '#5C5C5C' }}>
                      {s.label}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-charcoal-light)' }}>
                      {s.done
                        ? (ts ? `${s.doneSub} · ${shortTime(ts)}` : s.doneSub)
                        : isCurrent ? (s.currentSub || 'In progress') : s.pendingSub}
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            {order.gardenerBooked && (
              <div style={{ marginTop: '20px', padding: '12px 14px', background: 'var(--color-forest-pale)', borderRadius: 'var(--radius-sm)', fontSize: '0.82rem', color: 'var(--color-forest)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={16} color="var(--color-terracotta)" />
                <span>Certified Mali <strong>{order.gardener?.name || 'from our nursery team'}</strong> is scheduled to visit your flat for installation.</span>
              </div>
            )}
          </div>

          {/* Post-Purchase Experience Guide (Spec #35) */}
          <div style={{ marginBottom: '28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', rowGap: '6px', marginBottom: '8px' }}>
              <span className="badge badge-sage">Post-Purchase Guide</span>
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.45rem', color: 'var(--color-forest)' }}>
                "Your plants have arrived 🌱 — Let's get them settled"
              </h3>
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginBottom: '18px' }}>
              {order.plantsSynced > 0 ? (
                <>
                  We have automatically synced {order.plantsSynced} new plant{order.plantsSynced > 1 ? 's' : ''} to your personal <strong>My Garden</strong> dashboard so you never forget watering days.
                </>
              ) : (
                <>
                  Your order is saved under <strong>My Orders</strong>, and your care schedules live in <strong>My Garden</strong>.
                </>
              )}
            </p>

            {/* 3 Step Onboarding Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '14px' }}>
              
              <div style={{ background: 'var(--bg-surface-subtle)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>📦</div>
                <h5 style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>1. Gentle Unboxing</h5>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                  Remove transit paper sleeves gently. Do not disturb the root ball for the first 48 hours.
                </p>
              </div>

              <div style={{ background: 'var(--bg-surface-subtle)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>☀️</div>
                <h5 style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>2. Acclimatization</h5>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                  Place in bright indirect light for 3 days before moving to direct balcony sun.
                </p>
              </div>

              <div style={{ background: 'var(--bg-surface-subtle)', padding: '16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '8px' }}>💧</div>
                <h5 style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>3. First Drink</h5>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                  Water only if top 2 inches of soil feel bone dry to the touch.
                </p>
              </div>

            </div>
          </div>

          {/* Stored money breakdown — every figure below is the persisted
              backend total (subtotal/fees/discount summed across the vendor
              split), not anything recomputed on this page. */}
          <div style={{
            background: 'var(--bg-surface-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '18px 22px',
            border: '1px solid var(--color-border)',
            marginBottom: '24px',
            maxWidth: '420px',
            margin: '0 auto 24px auto',
          }}>
            <h4 style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--color-forest)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '12px', textAlign: 'center' }}>
              {paymentCopy.heading}
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                <span>Items Subtotal</span><span>₹{Number(order.subtotal ?? 0).toLocaleString('en-IN')}</span>
              </div>
              {Number(order.discountAmount || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-success)' }}>
                  <span>Society Discount</span><span>-₹{Number(order.discountAmount).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                <span>Delivery</span>
                <span>{Number(order.deliveryFee || 0) === 0 ? 'FREE' : `₹${Number(order.deliveryFee).toLocaleString('en-IN')}`}</span>
              </div>
              {Number(order.installationFee || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-charcoal-muted)' }}>
                  <span>Mali Installation</span><span>₹{Number(order.installationFee).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '800', fontSize: '1.1rem', color: 'var(--color-forest)', borderTop: '1px solid var(--color-border)', paddingTop: '8px', marginTop: '4px' }}>
                <span>{paymentCopy.totalLabel}</span><span>₹{Number(order.total ?? 0).toLocaleString('en-IN')}</span>
              </div>
            </div>
            {paymentCopy.note && (
              <p style={{ margin: '12px 0 0', paddingTop: '10px', borderTop: '1px dashed var(--color-border)', fontSize: '0.76rem', lineHeight: 1.5, color: 'var(--color-charcoal-muted)', textAlign: 'center' }}>
                {paymentCopy.note}
              </p>
            )}
            {isSimulatedPayment && (
              <div style={{ marginTop: 12, padding: 12, border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface)' }}>
                <strong style={{ display: 'block', fontSize: '0.76rem', color: 'var(--color-forest)', marginBottom: 8 }}>
                  Simulated transaction record · not a receipt for money collected
                </strong>
                {paymentTransactions.map((payment) => (
                  <div key={payment.orderId || payment.providerReference} style={{ marginTop: 8, fontSize: '0.74rem', lineHeight: 1.5 }}>
                    <div>Outcome: <strong>DEMO / SIMULATED · {String(payment.outcome || 'pending').toUpperCase()}</strong></div>
                    {payment.providerReference && (
                      <div style={{ overflowWrap: 'anywhere', color: 'var(--color-charcoal-muted)' }}>
                        Transaction reference: {payment.providerReference}
                      </div>
                    )}
                  </div>
                ))}
                {canRetryDemoPayment && (
                  <div style={{ marginTop: 12 }}>
                    <button type="button" className="btn btn-secondary" onClick={retryDemoPayment} disabled={retryingDemo}>
                      {retryingDemo ? 'Retrying simulated payment…' : 'Retry demo payment as success'}
                    </button>
                    {demoRetryError && <p role="alert" style={{ margin: '8px 0 0', color: '#b3261e', fontSize: '0.78rem' }}>{demoRetryError}</p>}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Primary CTA: Go to My Garden Dashboard */}
          <div style={{ textAlign: 'center', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
            <button onClick={handleGoToGarden} className="btn btn-primary btn-lg order-confirm-cta">
              <Droplets size={18} /> Open My Garden & Track Care Schedules <ArrowRight size={16} />
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
