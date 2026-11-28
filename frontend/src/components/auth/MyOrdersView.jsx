import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { Package, Clock, MapPin, XCircle, Wrench, ShoppingBag, MapPinned, AlertTriangle, RefreshCw } from 'lucide-react';
import * as api from '../../lib/api';
import MyServiceBookings from '../services/MyServiceBookings';
import OrderTrackingView from '../orders/OrderTrackingView';
import BookingTrackingView from '../services/BookingTrackingView';
import { navigateToHash } from '../../lib/router';
import { paymentStatusLabel, simulatedOutcomeFromReference } from '../../lib/paymentPresentation';

const STATUS_STYLES = {
  pending: { bg: '#fff7e6', color: '#92610a' },
  accepted: { bg: '#e8f4fd', color: '#0b5d8c' },
  preparing: { bg: '#e8f4fd', color: '#0b5d8c' },
  ready: { bg: '#eef8e8', color: '#3a6b1f' },
  out_for_delivery: { bg: '#eef8e8', color: '#3a6b1f' },
  completed: { bg: '#eef8e8', color: '#2d6a4f' },
  cancelled: { bg: '#fdecea', color: '#b3261e' },
  declined: { bg: '#fdecea', color: '#b3261e' },
};

export default function MyOrdersView({ detail }) {
  const {
    user, activeOrders, refreshMyOrders, showToast, setIsAuthModalOpen, setActiveTab, setSelectedVendorId,
    ordersLoading, ordersError, ordersHasMore, loadMoreOrders,
  } = useGarden();
  const [cancelling, setCancelling] = useState(null);
  // Two-step inline confirm for cancellation (same pattern as the vendor
  // portals): cancelling is irreversible from the customer side, so the first
  // tap only arms the button.
  const [confirmCancel, setConfirmCancel] = useState(null);
  // §6: My Orders gains a Services tab — product orders + service bookings.
  const [tab, setTab] = useState('orders');
  const trackingOrderId = detail?.orderId || null;
  const trackingBookingId = detail?.bookingId || null;

  useEffect(() => {
    if (user) refreshMyOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // A booking deep link lands on the Services tab, so returning from tracking
  // shows the list the customer came from.
  useEffect(() => {
    if (trackingBookingId) setTab('services');
  }, [trackingBookingId]);

  if (!user) {
    return (
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '60px 20px', textAlign: 'center' }}>
        <Package size={44} style={{ color: '#2d6a4f', marginBottom: 12 }} />
        <h2>Your order history lives here</h2>
        <p style={{ color: '#64766b' }}>
          Log in to see your orders, track deliveries and download invoices.
        </p>
        <button
          onClick={() => setIsAuthModalOpen(true)}
          style={{
            padding: '12px 28px', borderRadius: 10, border: 'none',
            background: '#2d6a4f', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer',
          }}
        >
          Log In
        </button>
      </div>
    );
  }

  // Tracking pages are routed views (#/orders/<id>, #/bookings/<id>), never a
  // second drawer or modal — back/forward, refresh and shared links all restore
  // the same page. Each view re-checks ownership server-side (403/404 → its own
  // error state), so a guessed id can never show another customer's data.
  if (trackingOrderId) {
    return <OrderTrackingView orderId={trackingOrderId} onBack={() => navigateToHash('#/orders')} />;
  }
  if (trackingBookingId) {
    return (
      <BookingTrackingView
        bookingId={trackingBookingId}
        onBack={() => { setTab('services'); navigateToHash('#/orders'); }}
      />
    );
  }

  const cancelOrder = async (order) => {
    if (confirmCancel !== order.dbId) {
      setConfirmCancel(order.dbId);
      return;
    }
    setConfirmCancel(null);
    setCancelling(order.dbId);
    try {
      await api.updateOrderStatus(order.dbId, 'cancelled');
      // The list re-renders with the new status — that is the confirmation.
      await refreshMyOrders();
    } catch (err) {
      showToast('Could not cancel', err.message, 'error');
    } finally {
      setCancelling(null);
    }
  };

  // NOTE: no early-return on empty plant orders — the Services tab (§6) must
  // stay reachable even before the customer buys their first plant.

  // Initial loading — distinguish "still fetching" from "no orders yet".
  if (ordersLoading && !activeOrders.length && tab === 'orders') {
    return (
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '60px 20px', textAlign: 'center' }}>
        <RefreshCw size={36} style={{ color: '#2d6a4f', marginBottom: 12, animation: 'spin 1s linear infinite' }} />
        <h2>Loading your orders…</h2>
      </div>
    );
  }

  // API failure — a retry instead of silently pretending the list is empty.
  if (ordersError && !activeOrders.length && tab === 'orders') {
    return (
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '60px 20px', textAlign: 'center' }}>
        <AlertTriangle size={40} style={{ color: '#b3261e', marginBottom: 12 }} />
        <h2>Could not load your orders</h2>
        <p style={{ color: '#64766b' }}>{ordersError}</p>
        <button
          onClick={() => refreshMyOrders({ silent: true })}
          style={{
            padding: '12px 28px', borderRadius: 10, border: 'none',
            background: '#2d6a4f', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer',
          }}
        >
          Try Again
        </button>
      </div>
    );
  }

  if (!activeOrders.length && tab === 'orders') {
    return (
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '60px 20px', textAlign: 'center' }}>
        <Package size={44} style={{ color: '#2d6a4f', marginBottom: 12 }} />
        <h2>No orders yet</h2>
        <p style={{ color: '#64766b' }}>Your plant orders will appear here once you make your first purchase.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button
            onClick={() => setActiveTab('shop')}
            style={{
              padding: '12px 28px', borderRadius: 10, border: 'none',
              background: '#2d6a4f', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer',
            }}
          >
            Browse Plants
          </button>
          <button
            onClick={() => setTab('services')}
            style={{
              padding: '12px 28px', borderRadius: 10, border: '1px solid #2d6a4f',
              background: '#fff', color: '#2d6a4f', fontWeight: 700, fontSize: 15, cursor: 'pointer',
            }}
          >
            View Service Bookings
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '24px 16px 80px' }}>
      <h1 style={{ marginBottom: 4 }}>My Orders</h1>
      <p style={{ color: '#64766b', marginTop: 0 }}>Real orders and service bookings from your NIVA account, newest first.</p>

      {/* A failed background refresh shouldn't hide the orders already here. */}
      {ordersError && activeOrders.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          background: '#fdecea', border: '1px solid #f5c6c2', color: '#b3261e',
          borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 600,
          margin: '12px 0 0',
        }}>
          <AlertTriangle size={16} /> Refresh failed: {ordersError}
          <button
            onClick={() => refreshMyOrders({ silent: true })}
            style={{
              marginLeft: 'auto', padding: '5px 14px', borderRadius: 8, border: '1px solid #b3261e',
              background: '#fff', color: '#b3261e', fontWeight: 700, fontSize: 13, cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Orders | Services tabs (§6) */}
      <div style={{ display: 'flex', gap: 8, margin: '16px 0 18px' }}>
        {[
          { id: 'orders', label: 'Plant Orders', icon: ShoppingBag },
          { id: 'services', label: 'Services', icon: Wrench },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
              padding: '9px 18px', borderRadius: 'var(--radius-full)', fontSize: '0.84rem', fontWeight: 700,
              border: tab === id ? '2px solid var(--color-forest)' : '1px solid var(--color-border)',
              background: tab === id ? 'rgba(24,58,42,0.08)' : '#fff',
              color: 'var(--color-forest)',
            }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'services' && <MyServiceBookings />}

      <div style={{ display: tab === 'orders' ? 'grid' : 'none', gap: 14 }}>
        {activeOrders.map(order => {
          const badge = STATUS_STYLES[order.status] || STATUS_STYLES.pending;
          // Exactly the flag the API enforces — no locally-invented rule.
          const canCancel = order.customerCanCancel === true;
          return (
            <div key={order.id} style={{
              background: '#fff', border: '1px solid #e5ece6', borderRadius: 14,
              padding: '16px 18px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              // Grid items default to min-width:auto, so the order card used to
              // refuse to shrink below the min-content of its action row and
              // pushed the page 2px sideways at 320px.
              minWidth: 0,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    #{String(order.id).slice(0, 8).toUpperCase()}
                  </div>
                  <div style={{ fontSize: 13, color: '#64766b', display: 'flex', gap: 12, marginTop: 3, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={13} /> {order.date}
                    </span>
                    {order.vendorName && (
                      <button
                        onClick={() => { setSelectedVendorId(order.vendorSlug); setActiveTab('vendor-store'); }}
                        style={{ background: 'none', border: 'none', color: '#2d6a4f', fontWeight: 600, cursor: 'pointer', fontSize: 13, padding: '2px 0', minHeight: 24, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        {order.vendorName} →
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{
                    background: badge.bg, color: badge.color,
                    padding: '4px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 700,
                    textTransform: 'capitalize',
                  }}>
                    {order.status.replace(/_/g, ' ')}
                  </span>
                  <div style={{ fontSize: 12.5, color: '#64766b', marginTop: 4 }}>
                    Payment: {paymentStatusLabel(order.paymentStatus, order.paymentReference)}
                  </div>
                  {order.paymentReference && (
                    <div style={{ maxWidth: 230, marginTop: 3, fontSize: 11.5, color: '#64766b', overflowWrap: 'anywhere' }}>
                      {simulatedOutcomeFromReference(order.paymentReference) ? 'Simulated reference' : 'Reference'}: {order.paymentReference}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ borderTop: '1px dashed #e0e7e1', margin: '12px 0', }} />

              {order.items.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
                  {item.image && (
                    <img src={api.assetUrl(item.image)} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover' }} />
                  )}
                  <div style={{ flex: 1, fontSize: 14 }}>
                    <div style={{ fontWeight: 600 }}>{item.name}</div>
                    <div style={{ color: '#64766b', fontSize: 12.5 }}>₹{item.price} × {item.qty}</div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>₹{item.price * item.qty}</div>
                </div>
              ))}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 13, color: '#64766b', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <MapPin size={13} /> {order.deliveryAddress}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>
                    {order.paymentStatus === 'test' ? 'Total · not charged' : 'Total'}: ₹{order.total}
                  </div>
                  <button
                    onClick={() => navigateToHash(`#/orders/${order.dbId}`)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      background: 'var(--color-forest)', border: 'none', color: '#fff',
                      padding: '7px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <MapPinned size={14} /> Track Order
                  </button>
                  {canCancel && (
                    <button
                      onClick={() => cancelOrder(order)}
                      disabled={cancelling === order.dbId}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        background: '#fff', border: '1px solid #e5ece6', color: '#b3261e',
                        padding: '6px 12px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                        cursor: cancelling === order.dbId ? 'wait' : 'pointer',
                      }}
                    >
                      <XCircle size={14} />{' '}
                      {cancelling === order.dbId
                        ? 'Cancelling…'
                        : confirmCancel === order.dbId ? 'Confirm cancel?' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Load more — the backend paginates newest-first (10 per page). */}
      {tab === 'orders' && ordersHasMore && (
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <button
            onClick={() => loadMoreOrders()}
            disabled={ordersLoading}
            style={{
              padding: '11px 30px', borderRadius: 10, border: '1px solid #2d6a4f',
              background: '#fff', color: '#2d6a4f', fontWeight: 700, fontSize: 14,
              cursor: ordersLoading ? 'wait' : 'pointer',
            }}
          >
            {ordersLoading ? 'Loading…' : 'Load older orders'}
          </button>
        </div>
      )}

    </div>
  );
}
