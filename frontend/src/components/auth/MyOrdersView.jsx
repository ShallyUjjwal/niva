import React, { useState, useEffect } from 'react';
import { useGarden } from '../../context/GardenContext';
import { Package, Clock, MapPin, XCircle } from 'lucide-react';
import * as api from '../../lib/api';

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

export default function MyOrdersView() {
  const { user, activeOrders, refreshMyOrders, showToast, setIsAuthModalOpen, setActiveTab, setSelectedVendorId } = useGarden();
  const [cancelling, setCancelling] = useState(null);

  useEffect(() => {
    if (user) refreshMyOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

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

  const cancelOrder = async (order) => {
    setCancelling(order.dbId);
    try {
      await api.updateOrderStatus(order.dbId, 'cancelled');
      await refreshMyOrders();
      showToast('Order cancelled', 'Your order has been cancelled.');
    } catch (err) {
      showToast('Could not cancel', err.message, 'error');
    } finally {
      setCancelling(null);
    }
  };

  if (!activeOrders.length) {
    return (
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '60px 20px', textAlign: 'center' }}>
        <Package size={44} style={{ color: '#2d6a4f', marginBottom: 12 }} />
        <h2>No orders yet</h2>
        <p style={{ color: '#64766b' }}>Your plant orders will appear here once you make your first purchase.</p>
        <button
          onClick={() => setActiveTab('shop')}
          style={{
            padding: '12px 28px', borderRadius: 10, border: 'none',
            background: '#2d6a4f', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer',
          }}
        >
          Browse Plants
        </button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '24px 16px 80px' }}>
      <h1 style={{ marginBottom: 4 }}>My Orders</h1>
      <p style={{ color: '#64766b', marginTop: 0 }}>Real orders from your NIVA account, newest first.</p>

      <div style={{ display: 'grid', gap: 14 }}>
        {activeOrders.map(order => {
          const badge = STATUS_STYLES[order.status] || STATUS_STYLES.pending;
          const canCancel = ['pending', 'accepted'].includes(order.status);
          return (
            <div key={order.id} style={{
              background: '#fff', border: '1px solid #e5ece6', borderRadius: 14,
              padding: '16px 18px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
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
                        style={{ background: 'none', border: 'none', color: '#2d6a4f', fontWeight: 600, cursor: 'pointer', fontSize: 13, padding: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}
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
                    Payment: {order.paymentStatus}
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px dashed #e0e7e1', margin: '12px 0', }} />

              {order.items.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
                  {item.image && (
                    <img src={item.image} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover' }} />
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>Total: ₹{order.total}</div>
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
                      <XCircle size={14} /> {cancelling === order.dbId ? 'Cancelling…' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
