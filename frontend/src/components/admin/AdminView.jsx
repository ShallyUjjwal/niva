import React, { useEffect, useState } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import {
  ShieldCheck, Users, Store, Package, ShoppingCart, Star,
  Check, X as XIcon, Trash2, RefreshCw, Plus, Pencil, ChevronRight,
  IndianRupee, AlertTriangle, Eye, Archive, RotateCcw, Wallet,
} from 'lucide-react';
import { navigateToHash } from '../../lib/router';

// =====================================================================
// NIVA Admin Console — sections rendered by AdminShell (#/admin/<page>).
// Every section talks to the real admin APIs (role-enforced server-side)
// and owns its own loading / error / empty states.
// =====================================================================

const card = {
  background: '#fff', border: '1px solid #e5ece6', borderRadius: 14,
  padding: '16px 18px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
};

const inputStyle = {
  padding: '8px 12px', borderRadius: 8, border: '1px solid #e2e8e0',
  fontSize: 13.5, background: '#fbfcfa', outline: 'none',
};

const btn = (bg, color = '#fff') => ({
  display: 'inline-flex', alignItems: 'center', gap: 5,
  padding: '6px 12px', borderRadius: 8, border: 'none', background: bg,
  color, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
});

const chip = (bg, color) => ({
  fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 999,
  background: bg, color, textTransform: 'capitalize', whiteSpace: 'nowrap',
});

const STATUS_CHIP = {
  completed: chip('#eef8e8', '#2d6a4f'),
  paid: chip('#eef8e8', '#2d6a4f'),
  approved: chip('#eef8e8', '#2d6a4f'),
  visible: chip('#eef8e8', '#2d6a4f'),
  in_stock: chip('#eef8e8', '#2d6a4f'),
  pending: chip('#fff7e6', '#92610a'),
  accepted: chip('#fff7e6', '#92610a'),
  preparing: chip('#fff7e6', '#92610a'),
  ready: chip('#fff7e6', '#92610a'),
  out_for_delivery: chip('#fff7e6', '#92610a'),
  low_stock: chip('#fff7e6', '#92610a'),
  suspended: chip('#fdecea', '#b3261e'),
  rejected: chip('#fdecea', '#b3261e'),
  cancelled: chip('#fdecea', '#b3261e'),
  declined: chip('#fdecea', '#b3261e'),
  failed: chip('#fdecea', '#b3261e'),
  refunded: chip('#ede7f6', '#5e35b1'),
  out_of_stock: chip('#fdecea', '#b3261e'),
  hidden: chip('#fdecea', '#b3261e'),
  archived: chip('#eef2ee', '#33443a'),
};
const Chip = ({ value }) => (
  <span style={STATUS_CHIP[value] || chip('#eef2ee', '#33443a')}>
    {String(value || '—').replace(/_/g, ' ')}
  </span>
);

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Mirrors the backend's ALLOWED_TRANSITIONS (server still validates).
const NEXT_STATUS = {
  pending: ['accepted', 'declined', 'cancelled'],
  accepted: ['preparing', 'cancelled', 'declined'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'completed', 'cancelled'],
  out_for_delivery: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  declined: [],
};

function SectionHeader({ title, sub, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2>
        {sub && <p style={{ margin: '3px 0 0', fontSize: 13, color: '#64766b' }}>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Loading({ label = 'Loading…' }) {
  return (
    <div style={{ ...card, textAlign: 'center', color: '#64766b', fontSize: 14, padding: '34px 18px' }}>
      <RefreshCw size={18} style={{ animation: 'spin 1.2s linear infinite' }} /> {label}
    </div>
  );
}

function LoadError({ message, onRetry }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: '30px 18px' }}>
      <AlertTriangle size={22} color="#b3261e" />
      <p style={{ color: '#b3261e', fontWeight: 700, margin: '8px 0 2px' }}>Couldn't load this section</p>
      <p style={{ color: '#64766b', fontSize: 13, margin: '0 0 14px' }}>{message || 'Something went wrong.'}</p>
      {onRetry && <button onClick={onRetry} style={btn('#2d6a4f')}><RefreshCw size={13} /> Try again</button>}
    </div>
  );
}

function Empty({ children }) {
  return <div style={{ ...card, textAlign: 'center', color: '#64766b', fontSize: 14 }}>{children}</div>;
}

function useSectionData(loader, deps) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(true);
  const run = async () => {
    setBusy(true);
    setError(null);
    try { setData(await loader()); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, deps);
  return { data, setData, error, busy, reload: run };
}

// ---------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------

export default function AdminView({ section }) {
  const { user, authReady, setIsAuthModalOpen } = useGarden();

  // Session restore is async — wait for it before judging the (non-)login,
  // otherwise a refresh lands on the "Admin access" door for a frame and
  // the signed-in admin's state is briefly wrong (role flash).
  if (!authReady) {
    return <Loading label="Checking session…" />;
  }

  if (!user) {
    return (
      <div style={{ maxWidth: 520, margin: '60px auto', padding: '40px 20px', textAlign: 'center', ...card }}>
        <ShieldCheck size={44} style={{ color: '#2d6a4f', marginBottom: 12 }} />
        <h2 style={{ marginTop: 0 }}>Admin access</h2>
        <p style={{ color: '#64766b' }}>Sign in with a NIVA admin account to manage the platform.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button onClick={() => navigateToHash('#/admin/login')} style={{ ...btn('#2d6a4f'), padding: '11px 22px', fontSize: 14 }}>
            Go to Admin Login
          </button>
          <button onClick={() => setIsAuthModalOpen(true)} style={{ ...btn('#fff', '#2d6a4f'), padding: '11px 22px', fontSize: 14, border: '1px solid #dbe5db' }}>
            Use account modal
          </button>
        </div>
      </div>
    );
  }

  if (user.role !== 'admin') {
    return (
      <div style={{ maxWidth: 520, margin: '60px auto', padding: '40px 20px', textAlign: 'center', ...card }}>
        <ShieldCheck size={44} style={{ color: '#b3261e', marginBottom: 12 }} />
        <h2 style={{ marginTop: 0 }}>Admins only</h2>
        <p style={{ color: '#64766b' }}>
          You're signed in as <strong>{user.email}</strong> ({user.role}). This console requires an admin account.
        </p>
        <button onClick={() => navigateToHash('#/')} style={btn('#2d6a4f')}>Back to NIVA</button>
      </div>
    );
  }

  switch (section) {
    case 'orders': return <OrdersSection />;
    case 'listings': return <PlantsSection />;
    case 'vendors': return <VendorsSection />;
    case 'users': return <CustomersSection />;
    case 'payments': return <PaymentsSection />;
    case 'settlements': return <SettlementsSection />;
    case 'categories': return <CategoriesSection />;
    case 'community': return <CommunitySection />;
    case 'settings': return <SettingsSection />;
    default: return <DashboardSection />;
  }
}

// ---------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------

function DashboardSection() {
  const { data: stats, error, reload } = useSectionData(() => api.adminGetStats(), []);

  if (error) return <LoadError message={error} onRetry={reload} />;
  if (!stats) return <Loading label="Loading platform numbers…" />;

  const totalOrders = Object.values(stats.orders || {}).reduce((a, b) => a + b, 0);
  return (
    <>
      <SectionHeader title="Dashboard" sub="Live marketplace numbers straight from PostgreSQL." />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 12 }}>
        <Stat icon={<Users size={18} color="#2d6a4f" />} label="Customers" value={stats.users.customers} />
        <Stat icon={<Store size={18} color="#2d6a4f" />} label="Vendors" value={stats.users.vendors} />
        <Stat icon={<Package size={18} color="#2d6a4f" />} label="Plants" value={stats.plants} />
        <Stat icon={<ShoppingCart size={18} color="#2d6a4f" />} label="Orders" value={totalOrders} />
        <Stat icon={<IndianRupee size={18} color="#2d6a4f" />} label="Revenue (paid)" value={money(stats.gmv)} />
        <Stat icon={<Star size={18} color="#2d6a4f" />} label="Pending orders" value={stats.pendingOrders ?? 0} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: 12, marginTop: 14 }}>
        <div style={card}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>Recent orders</h3>
          {(stats.recentOrders || []).map(o => (
            <button
              key={o.id}
              onClick={() => navigateToHash('#/admin/orders')}
              style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 0', background: 'transparent', border: 'none', borderBottom: '1px solid #eef2ee', cursor: 'pointer', textAlign: 'left' }}
            >
              <span style={{ fontSize: 13, minWidth: 0 }}>
                <strong>#{String(o.id).slice(0, 8).toUpperCase()}</strong>
                <span style={{ color: '#64766b' }}> · {o.customerName} → {o.vendorName}</span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{money(o.totalAmount)}</span>
                <Chip value={o.status} />
              </span>
            </button>
          ))}
          {!(stats.recentOrders || []).length && <p style={{ color: '#64766b', fontSize: 13.5 }}>No orders yet.</p>}
        </div>

        <div style={card}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>Newest vendors</h3>
          {(stats.recentVendors || []).map(v => (
            <div key={v.slug} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid #eef2ee' }}>
              <span style={{ fontSize: 13 }}>
                <strong>{v.businessName}</strong>
                <span style={{ color: '#64766b' }}> · {v.city || '—'}</span>
              </span>
              <Chip value={v.verificationStatus} />
            </div>
          ))}
          {!(stats.recentVendors || []).length && <p style={{ color: '#64766b', fontSize: 13.5 }}>No vendors yet.</p>}
        </div>

        <div style={card}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>Orders by status</h3>
          {Object.keys(stats.orders || {}).length === 0 && <p style={{ color: '#64766b', fontSize: 14 }}>No orders yet.</p>}
          {Object.entries(stats.orders || {}).map(([status, n]) => (
            <div key={status} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 14 }}>
              <span style={{ textTransform: 'capitalize' }}>{status.replace(/_/g, ' ')}</span><strong>{n}</strong>
            </div>
          ))}
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #eef2ee', fontSize: 12.5, color: '#64766b' }}>
            {stats.paidOrders} paid orders · {stats.societies} societies · {stats.cities} cities · {stats.reviews} reviews · {stats.enquiries} enquiries
          </div>
        </div>
      </div>
    </>
  );
}

function Stat({ icon, label, value }) {
  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#64766b', fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {icon} {label}
      </div>
      <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Orders — list, details, status updates
// ---------------------------------------------------------------------

function OrdersSection() {
  const { data: orders, setData, error, busy, reload } = useSectionData(() => api.adminGetOrders(), []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [openId, setOpenId] = useState(null);

  const q = search.trim().toLowerCase();
  const visible = (orders || []).filter(o =>
    (!statusFilter || o.status === statusFilter) &&
    (!q || [o.id, o.customerEmail, o.customerName, o.vendorName].some(v => String(v || '').toLowerCase().includes(q)))
  );

  return (
    <>
      <SectionHeader title="Orders" sub="Every order across the marketplace. Open one to update its status.">
        <button onClick={reload} disabled={busy} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <input style={{ ...inputStyle, flex: '1 1 220px' }} placeholder="Search id, customer, vendor…" value={search} onChange={e => setSearch(e.target.value)} />
        <select style={inputStyle} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled', 'declined'].map(s => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {busy && !orders && <Loading label="Loading orders…" />}
      {error && <LoadError message={error} onRetry={reload} />}
      {!busy && !error && visible.length === 0 && <Empty>No orders match.</Empty>}

      <div style={{ display: 'grid', gap: 10 }}>
        {visible.map(o => (
          <div key={o.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ fontSize: 13.5, minWidth: 0 }}>
              <strong>#{String(o.id).slice(0, 8).toUpperCase()}</strong>
              <span style={{ color: '#64766b' }}> · {o.customerName || o.customerEmail} → {o.vendorName} · {money(o.totalAmount)}</span>
              <div style={{ color: '#64766b', fontSize: 12.5 }}>{fmtDateTime(o.createdAt)} · payment: {o.paymentStatus}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Chip value={o.paymentStatus} />
              <Chip value={o.status} />
              <button onClick={() => setOpenId(o.id)} style={btn('#2d6a4f')}><Eye size={13} /> Details</button>
            </div>
          </div>
        ))}
      </div>

      {openId && (
        <OrderDetailModal
          orderId={openId}
          onClose={() => setOpenId(null)}
          onUpdated={(updated) => {
            setData(os => os.map(o => (o.id === updated.id ? { ...o, status: updated.status, paymentStatus: updated.paymentStatus } : o)));
          }}
        />
      )}
    </>
  );
}

function OrderDetailModal({ orderId, onClose, onUpdated }) {
  const { showToast } = useGarden();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    api.adminGetOrder(orderId)
      .then(o => { if (alive) setOrder(o); })
      .catch(err => { if (alive) setError(err.message); });
    return () => { alive = false; };
  }, [orderId]);

  const nextStatuses = order ? (NEXT_STATUS[order.status] || []) : [];

  const setStatus = async (next) => {
    setSaving(true);
    try {
      const updated = await api.updateOrderStatus(orderId, next);
      setOrder(prev => ({ ...prev, status: updated.status, paymentStatus: updated.paymentStatus }));
      onUpdated?.(updated);
      showToast('Order updated', `Status is now "${next.replace(/_/g, ' ')}".`);
    } catch (err) {
      showToast('Update failed', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,25,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} className="admin-modal-scroll" style={{ background: '#fff', borderRadius: 16, maxWidth: 560, width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px 22px' }}>
        {!order && !error && <Loading label="Loading order…" />}
        {error && <LoadError message={error} />}
        {order && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Order #{String(order.id).slice(0, 8).toUpperCase()}</h3>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64766b' }}>{fmtDateTime(order.createdAt)}</p>
              </div>
              <button onClick={onClose} style={{ ...btn('#eef2ee', '#33443a') }}>Close</button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Chip value={order.status} />
              <Chip value={order.paymentStatus} />
              <span style={{ fontSize: 12.5, color: '#64766b', alignSelf: 'center' }}>{order.deliveryType?.replace(/_/g, ' ')}</span>
            </div>

            <div style={{ ...card, marginTop: 14, boxShadow: 'none', background: '#fafcf9' }}>
              <div style={{ fontSize: 13, lineHeight: 1.7 }}>
                <div><strong>Customer:</strong> {order.customerName || '—'} ({order.customerEmail}){order.customerPhone ? ` · ${order.customerPhone}` : ''}</div>
                <div><strong>Vendor:</strong> {order.vendorName}</div>
                {order.deliveryAddress && <div><strong>Deliver to:</strong> {order.deliveryAddress}</div>}
              </div>
            </div>

            <h4 style={{ margin: '16px 0 6px', fontSize: 14 }}>Items</h4>
            <div style={{ display: 'grid', gap: 6 }}>
              {order.items.map((i, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'center', borderBottom: '1px solid #eef2ee', paddingBottom: 6 }}>
                  {i.image && <img src={api.assetUrl(i.image)} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover' }} />}
                  <span style={{ flex: 1, fontSize: 13.5 }}>{i.plantName} × {i.quantity}</span>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>{money(i.subtotal)}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 14, fontWeight: 800 }}>
              <span>Total</span><span>{money(order.totalAmount)}</span>
            </div>
            {order.paymentMethod && (
              <div style={{ fontSize: 12.5, color: '#64766b', marginTop: 4 }}>
                Payment via {order.paymentMethod}{order.paymentReference ? ` · ref ${String(order.paymentReference).slice(0, 18)}` : ''}
              </div>
            )}

            <h4 style={{ margin: '18px 0 6px', fontSize: 14 }}>Update status</h4>
            {nextStatuses.length === 0 ? (
              <p style={{ fontSize: 13, color: '#64766b', margin: 0 }}>
                This order is <strong>{order.status}</strong> — no further transitions.
              </p>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {nextStatuses.map(s => (
                  <button
                    key={s}
                    disabled={saving}
                    onClick={() => setStatus(s)}
                    style={{
                      ...btn(['cancelled', 'declined'].includes(s) ? '#b3261e' : '#2d6a4f'),
                      opacity: saving ? 0.6 : 1,
                    }}
                  >
                    {s.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <style>{`@media (max-width: 480px){ .admin-modal-scroll { padding: 16px !important; } }`}</style>
    </div>
  );
}

// ---------------------------------------------------------------------
// Plants — admin CRUD over the whole catalog
// ---------------------------------------------------------------------

function PlantsSection() {
  const { showToast } = useGarden();
  // Listings are archived, never deleted. These three filters are the whole
  // management surface: what is on sale, what was taken down, and both.
  const [statusFilter, setStatusFilter] = useState('active');
  const { data: plants, setData, error, busy, reload } = useSectionData(
    () => api.adminGetPlants({ status: statusFilter }), [statusFilter]
  );
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);   // plant object or 'new'
  const [archiving, setArchiving] = useState(null);
  const [reason, setReason] = useState('');
  const [blocked, setBlocked] = useState(null);   // { openOrders: [] } once the server refuses
  const [working, setWorking] = useState(false);

  const q = search.trim().toLowerCase();
  const visible = (plants || []).filter(p =>
    !q || [p.name, p.vendorName, p.category].some(v => String(v || '').toLowerCase().includes(q))
  );

  const openArchive = (plant) => { setArchiving(plant); setReason(''); setBlocked(null); };
  const closeArchive = () => { if (working) return; setArchiving(null); setReason(''); setBlocked(null); };

  const confirmArchive = async (force = false) => {
    if (force && !reason.trim()) {
      showToast('A reason is required', 'Explain why this listing must come down despite open orders.', 'error');
      return;
    }
    setWorking(true);
    try {
      const payload = { ...(reason.trim() ? { reason: reason.trim() } : {}), ...(force ? { force: true } : {}) };
      const out = await api.adminArchivePlant(archiving.id, payload);
      setData(ps => (ps || []).map(p => p.id === archiving.id
        ? { ...p, archivedAt: out.archivedAt || new Date().toISOString(), archiveReason: reason.trim() || p.archiveReason || null }
        : p));
      showToast(
        out.alreadyArchived ? 'Already archived' : 'Plant archived',
        out.alreadyArchived
          ? `"${archiving.name}" was already archived.`
          : `"${archiving.name}" is hidden from customers. Orders, reviews and images are kept — restore it any time.`,
      );
      setArchiving(null); setReason(''); setBlocked(null);
      if (statusFilter === 'active') reload();
    } catch (err) {
      if (err.code === 'PLANT_HAS_OPEN_ORDERS') {
        setBlocked({ openOrders: err.details?.openOrders || [], canForce: err.details?.canForce !== false });
      } else {
        showToast('Archive failed', err.message, 'error');
      }
    } finally {
      setWorking(false);
    }
  };

  const restore = async (plant) => {
    setWorking(true);
    try {
      const out = await api.adminRestorePlant(plant.id);
      setData(ps => (ps || []).map(p => p.id === plant.id
        ? { ...p, archivedAt: null, archiveReason: null }
        : p));
      showToast(
        out.alreadyActive ? 'Already active' : 'Plant restored',
        out.alreadyActive
          ? `"${plant.name}" is already live.`
          : `"${plant.name}" is live again with its original price and stock.`,
      );
      if (statusFilter === 'archived') reload();
    } catch (err) {
      showToast('Restore failed', err.message, 'error');
    } finally {
      setWorking(false);
    }
  };

  const filterTab = (key, label) => (
    <button
      key={key}
      onClick={() => setStatusFilter(key)}
      style={btn(statusFilter === key ? '#2d6a4f' : '#eef4ef', statusFilter === key ? '#fff' : '#2d6a4f')}
    >
      {label}
    </button>
  );

  return (
    <>
      <SectionHeader title="Plants" sub="All listings across every vendor. Archived listings are kept, not deleted.">
        <button onClick={() => setEditing('new')} style={btn('#2d6a4f')}><Plus size={14} /> Add plant</button>
        <button onClick={reload} disabled={busy} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {filterTab('active', 'Active')}
        {filterTab('archived', 'Archived')}
        {filterTab('all', 'All')}
      </div>

      <input style={{ ...inputStyle, width: '100%', marginBottom: 14, boxSizing: 'border-box' }} placeholder="Search by plant or vendor…" value={search} onChange={e => setSearch(e.target.value)} />

      {busy && !plants && <Loading label="Loading catalog…" />}
      {error && <LoadError message={error} onRetry={reload} />}
      {!busy && !error && visible.length === 0 && (
        <Empty>{statusFilter === 'archived' ? 'No archived listings.' : 'No plants match.'}</Empty>
      )}

      <div style={{ display: 'grid', gap: 10 }}>
        {visible.map(p => (
          <div key={p.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
              {p.image
                ? <img src={api.assetUrl(p.image)} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', flexShrink: 0, opacity: p.archivedAt ? 0.55 : 1 }} />
                : <div style={{ width: 44, height: 44, borderRadius: 8, background: '#eef2ee', flexShrink: 0 }} />}
              <div style={{ fontSize: 13.5, minWidth: 0 }}>
                <strong>{p.name}</strong>
                <div style={{ color: '#64766b', fontSize: 12.5 }}>
                  {p.vendorName} · {p.category || 'Uncategorized'} · {money(p.price)} · qty {p.quantity}
                </div>
                {p.archivedAt && (
                  <div style={{ color: '#64766b', fontSize: 12, marginTop: 2 }}>
                    Archived {fmtDate(p.archivedAt)} — hidden from the storefront.
                  </div>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Chip value={p.archivedAt ? 'archived' : p.availability} />
              <button onClick={() => setEditing(p)} style={btn('#eef4ef', '#2d6a4f')}><Pencil size={13} /> Edit</button>
              {p.archivedAt
                ? <button onClick={() => restore(p)} disabled={working} style={btn('#eef4ef', '#2d6a4f')}><RotateCcw size={13} /> Restore</button>
                : <button onClick={() => openArchive(p)} disabled={working} style={btn('#8a5a00')}><Archive size={13} /> Archive</button>}
            </div>
          </div>
        ))}
      </div>

      {archiving && (
        <div onClick={closeArchive} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,25,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ ...card, maxWidth: 460, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>Archive "{archiving.name}"?</h3>
            <p style={{ fontSize: 13.5, color: '#64766b' }}>
              The listing stops appearing in the catalog and cannot be ordered. It is <strong>not deleted</strong>:
              price, stock, images, reviews, carts and past orders are all kept, and you can restore it later.
            </p>

            {blocked ? (
              <>
                <p style={{ fontSize: 13.5, color: '#b3261e', marginBottom: 6 }}>
                  {blocked.openOrders.length} open {blocked.openOrders.length === 1 ? 'order still needs' : 'orders still need'} this listing fulfilled:
                </p>
                <ul style={{ margin: '0 0 12px 18px', padding: 0, fontSize: 12.5, color: '#33443a' }}>
                  {blocked.openOrders.slice(0, 5).map(o => (
                    <li key={o.id}>
                      {String(o.status).replace(/_/g, ' ')} · order {String(o.id).slice(0, 8)}… · {fmtDate(o.createdAt)}
                    </li>
                  ))}
                </ul>
                <p style={{ fontSize: 12.5, color: '#64766b' }}>
                  Archiving anyway does not cancel or change those orders — the nursery still fulfils them and
                  history keeps its name, price and image. Only an explicit override can do this.
                </p>
                <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 4 }}>Reason (required)</label>
                <input
                  style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: 12 }}
                  value={reason}
                  maxLength={280}
                  onChange={e => setReason(e.target.value)}
                  placeholder="Why must this listing come down now?"
                />
              </>
            ) : (
              <>
                <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 4 }}>Reason (optional)</label>
                <input
                  style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', marginBottom: 12 }}
                  value={reason}
                  maxLength={280}
                  onChange={e => setReason(e.target.value)}
                  placeholder="e.g. discontinued by the nursery"
                />
              </>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button onClick={closeArchive} disabled={working} style={btn('#eef2ee', '#33443a')}>Cancel</button>
              {blocked
                ? <button onClick={() => confirmArchive(true)} disabled={working || !reason.trim()} style={btn('#b3261e')}>
                    <Archive size={13} /> {working ? 'Archiving…' : 'Archive anyway'}
                  </button>
                : <button onClick={() => confirmArchive(false)} disabled={working} style={btn('#8a5a00')}>
                    <Archive size={13} /> {working ? 'Archiving…' : 'Archive listing'}
                  </button>}
            </div>
          </div>
        </div>
      )}

      {editing && (
        <PlantFormModal
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            reload();
            showToast(editing === 'new' ? 'Plant added' : 'Plant updated', saved.name);
          }}
        />
      )}
    </>
  );
}

function PlantFormModal({ initial, onClose, onSaved }) {
  const { showToast } = useGarden();
  const isEdit = !!initial;
  const [vendors, setVendors] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({
    name: initial?.name || '',
    vendorId: '',
    categoryId: initial?.category ? null : '',
    price: initial?.price ?? '',
    quantity: initial?.quantity ?? 0,
    description: initial?.description || '',
    image: initial?.image || '',
    light: initial?.light || '',
    water: initial?.water || '',
    difficulty: initial?.difficulty || '',
    size: initial?.size || '',
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    api.adminGetVendors().then(vs => {
      setVendors(vs);
      if (isEdit) {
        setForm(f => ({ ...f, vendorId: vs.find(v => v.slug === initial.vendorSlug)?.id || '' }));
      }
    }).catch(() => setVendors([]));
    api.adminGetCategories().then(cs => {
      setCategories(cs);
      if (isEdit) {
        // category comes as a name on the list row; match by name
        setForm(f => ({ ...f, categoryId: cs.find(c => c.name === initial.category)?.id || '' }));
      }
    }).catch(() => setCategories([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (key) => (e) => setForm(prev => ({ ...prev, [key]: e.target.value }));

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await api.uploadImage(file);
      setForm(prev => ({ ...prev, image: url }));
    } catch (err) {
      showToast('Upload failed', err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: form.name,
        price: Number(form.price),
        quantity: Number(form.quantity) || 0,
        description: form.description || null,
        image: form.image || null,
        categoryId: form.categoryId || null,
        light: form.light || null,
        water: form.water || null,
        difficulty: form.difficulty || null,
        size: form.size || null,
      };
      let savedName = form.name;
      if (isEdit) {
        // Only send fields the admin can change; image is omitted unless
        // replaced/removed so the existing primary photo is untouched.
        await api.adminUpdatePlant(initial.id, { ...payload, image: undefined });
        if (form.image !== (initial.image || '')) {
          await api.adminUpdatePlant(initial.id, { image: form.image || null });
        }
      } else {
        if (!form.vendorId) throw new Error('Pick the vendor store that sells this plant.');
        const created = await api.adminCreatePlant({ ...payload, vendorId: form.vendorId });
        savedName = form.name;
        void created;
      }
      onSaved({ name: savedName });
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,25,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} className="admin-modal-scroll" style={{ background: '#fff', borderRadius: 16, maxWidth: 520, width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: '20px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>{isEdit ? `Edit ${initial.name}` : 'Add a plant'}</h3>
          <button onClick={onClose} style={{ ...btn('#eef2ee', '#33443a') }}>Close</button>
        </div>

        <form onSubmit={submit}>
          {!isEdit && (
            <>
              <FieldLabel>Vendor store *</FieldLabel>
              <select value={form.vendorId} onChange={update('vendorId')} required style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }}>
                <option value="">Pick a store…</option>
                {vendors.map(v => <option key={v.id} value={v.id}>{v.businessName} ({v.city || v.area || v.slug})</option>)}
              </select>
            </>
          )}

          <FieldLabel>Name *</FieldLabel>
          <input value={form.name} onChange={update('name')} required style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <FieldLabel>Price (₹) *</FieldLabel>
              <input type="number" min="0" step="0.01" value={form.price} onChange={update('price')} required style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
            </div>
            <div>
              <FieldLabel>Stock quantity</FieldLabel>
              <input type="number" min="0" value={form.quantity} onChange={update('quantity')} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
              <div style={{ fontSize: 11.5, color: '#8a9a8e', marginTop: 3 }}>Availability derives from stock.</div>
            </div>
          </div>

          <FieldLabel>Category</FieldLabel>
          <select value={form.categoryId || ''} onChange={update('categoryId')} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }}>
            <option value="">Uncategorized</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <FieldLabel>Description</FieldLabel>
          <textarea value={form.description} onChange={update('description')} rows={3} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', resize: 'vertical' }} />

          <FieldLabel>Image</FieldLabel>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {form.image
              ? <img src={api.assetUrl(form.image)} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover' }} />
              : <div style={{ width: 48, height: 48, borderRadius: 8, background: '#eef2ee' }} />}
            <label style={{ ...btn('#eef4ef', '#2d6a4f'), cursor: uploading ? 'wait' : 'pointer' }}>
              {uploading ? 'Uploading…' : 'Upload image'}
              <input type="file" accept="image/*" onChange={handleFile} hidden disabled={uploading} />
            </label>
            {form.image && (
              <button type="button" onClick={() => setForm(f => ({ ...f, image: '' }))} style={btn('#eef2ee', '#b3261e')}>
                <XIcon size={12} /> Remove
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
            <div>
              <FieldLabel>Light</FieldLabel>
              <input value={form.light} onChange={update('light')} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
            </div>
            <div>
              <FieldLabel>Watering</FieldLabel>
              <input value={form.water} onChange={update('water')} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
            </div>
            <div>
              <FieldLabel>Difficulty</FieldLabel>
              <input value={form.difficulty} onChange={update('difficulty')} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
            </div>
            <div>
              <FieldLabel>Size</FieldLabel>
              <input value={form.size} onChange={update('size')} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} />
            </div>
          </div>

          {formError && (
            <div role="alert" style={{ marginTop: 12, fontSize: 13, fontWeight: 600, color: '#b3261e', background: '#fdecea', borderRadius: 8, padding: '9px 12px' }}>
              {formError}
            </div>
          )}

          <button type="submit" disabled={saving || uploading} style={{ marginTop: 16, width: '100%', padding: 11, borderRadius: 10, border: 'none', background: saving ? '#7ea88f' : '#2d6a4f', color: '#fff', fontSize: 14, fontWeight: 800, cursor: saving ? 'wait' : 'pointer' }}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add plant'}
          </button>
        </form>
      </div>
    </div>
  );
}

const FieldLabel = ({ children }) => (
  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#33443a', margin: '12px 0 4px' }}>{children}</label>
);

// ---------------------------------------------------------------------
// Vendors — list, status actions, detail with listings
// ---------------------------------------------------------------------

function VendorsSection() {
  const { showToast } = useGarden();
  const { data: vendors, setData, error, busy, reload } = useSectionData(() => api.adminGetVendors(), []);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);

  const q = search.trim().toLowerCase();
  const visible = (vendors || []).filter(v =>
    !q || [v.businessName, v.ownerEmail, v.city, v.slug].some(x => String(x || '').toLowerCase().includes(q))
  );

  const setStatus = async (slug, status) => {
    try {
      await api.adminSetVendorStatus(slug, status);
      setData(vs => vs.map(v => (v.slug === slug ? { ...v, verificationStatus: status } : v)));
      setDetail(d => (d && d.slug === slug ? { ...d, verificationStatus: status } : d));
      showToast(`Vendor ${status}`, `Store "${slug}" is now ${status}.`);
    } catch (err) {
      showToast('Failed', err.message, 'error');
    }
  };

  return (
    <>
      <SectionHeader title="Vendors" sub="Approve, suspend or inspect nursery stores.">
        <button onClick={reload} disabled={busy} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <input style={{ ...inputStyle, width: '100%', marginBottom: 14, boxSizing: 'border-box' }} placeholder="Search stores…" value={search} onChange={e => setSearch(e.target.value)} />

      {busy && !vendors && <Loading label="Loading vendors…" />}
      {error && <LoadError message={error} onRetry={reload} />}
      {!busy && !error && visible.length === 0 && <Empty>No vendors match.</Empty>}

      <div style={{ display: 'grid', gap: 10 }}>
        {visible.map(v => (
          <div key={v.slug} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ minWidth: 0 }}>
              <strong>{v.businessName}</strong>
              <span style={{ fontSize: 12.5, color: '#64766b' }}> · {v.area || v.city || '—'} · {v.plantsCount} plants · ★ {Number(v.rating || 0).toFixed(1)} ({v.reviewsCount})</span>
              <div style={{ fontSize: 12.5, color: '#64766b' }}>{v.ownerEmail} · joined {fmtDate(v.createdAt)}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Chip value={v.verificationStatus} />
              <button onClick={() => setDetail(v)} style={btn('#eef4ef', '#2d6a4f')}><ChevronRight size={13} /> View</button>
              {v.verificationStatus !== 'approved' && (
                <button onClick={() => setStatus(v.slug, 'approved')} style={btn('#2d6a4f')}><Check size={13} /> Approve</button>
              )}
              {v.verificationStatus !== 'suspended' && v.verificationStatus !== 'rejected' && (
                <button onClick={() => setStatus(v.slug, 'suspended')} style={btn('#92610a')}><XIcon size={13} /> Suspend</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {detail && (
        <VendorDetailModal
          vendor={detail}
          onClose={() => setDetail(null)}
          onStatus={(s) => setStatus(detail.slug, s)}
        />
      )}
    </>
  );
}

function VendorDetailModal({ vendor, onClose, onStatus }) {
  const { data: plants, error, busy } = useSectionData(() => api.adminGetPlants({ vendor: vendor.slug }), [vendor.slug]);
  const next = { pending: ['approved', 'rejected', 'suspended'], approved: ['suspended'], suspended: ['approved'], rejected: ['approved'] }[vendor.verificationStatus] || [];

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,25,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} className="admin-modal-scroll" style={{ background: '#fff', borderRadius: 16, maxWidth: 560, width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>{vendor.businessName}</h3>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64766b' }}>
              {vendor.ownerEmail}{vendor.phone ? ` · ${vendor.phone}` : ''} · {vendor.city || ''} {vendor.area || ''}
            </p>
          </div>
          <button onClick={onClose} style={{ ...btn('#eef2ee', '#33443a') }}>Close</button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip value={vendor.verificationStatus} />
          {next.map(s => (
            <button key={s} onClick={() => onStatus(s)} style={btn(s === 'approved' ? '#2d6a4f' : s === 'suspended' ? '#92610a' : '#b3261e')}>
              {s}
            </button>
          ))}
        </div>

        <div style={{ ...card, marginTop: 14, boxShadow: 'none', background: '#fafcf9', fontSize: 13, lineHeight: 1.8 }}>
          <div><strong>Storefront:</strong> {vendor.slug}</div>
          <div><strong>Listings:</strong> {vendor.plantsCount} · <strong>Rating:</strong> ★ {Number(vendor.rating || 0).toFixed(1)} ({vendor.reviewsCount} reviews)</div>
          <div><strong>Joined:</strong> {fmtDate(vendor.createdAt)}</div>
        </div>

        <h4 style={{ margin: '16px 0 8px', fontSize: 14 }}>Their plants</h4>
        {busy && <Loading label="Loading listings…" />}
        {error && <p style={{ color: '#b3261e', fontSize: 13 }}>{error}</p>}
        {!busy && !error && (plants || []).length === 0 && <p style={{ color: '#64766b', fontSize: 13.5 }}>This store has no plants yet.</p>}
        <div style={{ display: 'grid', gap: 6 }}>
          {(plants || []).map(p => (
            <div key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'center', borderBottom: '1px solid #eef2ee', paddingBottom: 6 }}>
              {p.image
                ? <img src={api.assetUrl(p.image)} alt="" style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover' }} />
                : <div style={{ width: 34, height: 34, borderRadius: 8, background: '#eef2ee' }} />}
              <span style={{ flex: 1, fontSize: 13, minWidth: 0 }}>{p.name}</span>
              <span style={{ fontSize: 12.5, color: '#64766b' }}>{money(p.price)} · qty {p.quantity}</span>
              <Chip value={p.availability} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------

function CustomersSection() {
  const { showToast } = useGarden();
  const { data: users, setData, error, busy, reload } = useSectionData(() => api.adminGetUsers({ role: 'customer' }), []);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);

  const q = search.trim().toLowerCase();
  const visible = (users || []).filter(u =>
    !q || [u.fullName, u.email, u.phone].some(x => String(x || '').toLowerCase().includes(q))
  );

  const setUserRole = async (id, role) => {
    try {
      await api.adminSetUserRole(id, role);
      setData(us => us.map(u => (u.id === id ? { ...u, role } : u)));
      showToast('Role updated', `User is now a ${role}.`);
    } catch (err) {
      showToast('Failed', err.message, 'error');
    }
  };

  return (
    <>
      <SectionHeader title="Customers" sub="Everyone shopping on NIVA.">
        <button onClick={reload} disabled={busy} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <input style={{ ...inputStyle, width: '100%', marginBottom: 14, boxSizing: 'border-box' }} placeholder="Search name, email or phone…" value={search} onChange={e => setSearch(e.target.value)} />

      {busy && !users && <Loading label="Loading customers…" />}
      {error && <LoadError message={error} onRetry={reload} />}
      {!busy && !error && visible.length === 0 && <Empty>No customers match.</Empty>}

      <div style={{ display: 'grid', gap: 10 }}>
        {visible.map(u => (
          <div key={u.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ fontSize: 13.5, minWidth: 0 }}>
              <strong>{u.fullName || u.email}</strong>
              {u.vendor && <span style={{ color: '#64766b' }}> · store: {u.vendor.businessName} ({u.vendor.verificationStatus})</span>}
              <div style={{ color: '#64766b', fontSize: 12.5 }}>
                {u.email}{u.phone ? ` · ${u.phone}` : ''} · {u.ordersCount ?? 0} order{(u.ordersCount ?? 0) === 1 ? '' : 's'} · joined {fmtDate(u.createdAt)}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button onClick={() => setDetail(u)} style={btn('#eef4ef', '#2d6a4f')}><ChevronRight size={13} /> Details</button>
              <select value={u.role} onChange={e => setUserRole(u.id, e.target.value)} style={{ ...inputStyle, fontWeight: 700 }}>
                <option value="customer">customer</option>
                <option value="vendor">vendor</option>
                <option value="admin">admin</option>
              </select>
            </div>
          </div>
        ))}
      </div>

      {detail && <CustomerDetailModal customer={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function CustomerDetailModal({ customer, onClose }) {
  const { data: orders, error, busy } = useSectionData(() => api.adminGetOrders({ search: customer.email }), [customer.email]);

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,25,18,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} className="admin-modal-scroll" style={{ background: '#fff', borderRadius: 16, maxWidth: 540, width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>{customer.fullName || customer.email}</h3>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64766b' }}>
              {customer.email}{customer.phone ? ` · ${customer.phone}` : ''} · joined {fmtDate(customer.createdAt)}
            </p>
          </div>
          <button onClick={onClose} style={{ ...btn('#eef2ee', '#33443a') }}>Close</button>
        </div>

        <div style={{ ...card, marginTop: 14, boxShadow: 'none', background: '#fafcf9', fontSize: 13, lineHeight: 1.8 }}>
          <div><strong>Role:</strong> {customer.role}</div>
          <div><strong>Orders placed:</strong> {customer.ordersCount ?? 0}</div>
          {customer.vendor && <div><strong>Also a vendor:</strong> {customer.vendor.businessName} ({customer.vendor.verificationStatus})</div>}
        </div>

        <h4 style={{ margin: '16px 0 8px', fontSize: 14 }}>Order history</h4>
        {busy && <Loading label="Loading orders…" />}
        {error && <p style={{ color: '#b3261e', fontSize: 13 }}>{error}</p>}
        {!busy && !error && (orders || []).length === 0 && <p style={{ color: '#64766b', fontSize: 13.5 }}>No orders yet.</p>}
        <div style={{ display: 'grid', gap: 6 }}>
          {(orders || []).map(o => (
            <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, borderBottom: '1px solid #eef2ee', paddingBottom: 6 }}>
              <span style={{ fontSize: 13 }}>
                <strong>#{String(o.id).slice(0, 8).toUpperCase()}</strong>
                <span style={{ color: '#64766b' }}> · {o.vendorName} · {money(o.totalAmount)}</span>
              </span>
              <span style={{ display: 'flex', gap: 6 }}>
                <Chip value={o.paymentStatus} />
                <Chip value={o.status} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Payments — provider attempts, status and refunds (real APIs)
// ---------------------------------------------------------------------

function PaymentsSection() {
  const { showToast } = useGarden();
  const { data: payments, error, busy, reload } = useSectionData(() => api.adminGetPayments(), []);
  const [refundBusy, setRefundBusy] = useState(null);

  if (busy && !payments) return <><SectionHeader title="Payments" sub="Provider attempts, verified status and refunds." /><Loading label="Loading payments…" /></>;
  if (error) return <><SectionHeader title="Payments" sub="Provider attempts, verified status and refunds." /><LoadError message={error} onRetry={reload} /></>;

  const paid = (payments || []).filter(p => ['paid', 'partially_refunded', 'refunded'].includes(p.status));
  const collected = paid.reduce((a, p) => a + p.amount - p.refunded, 0);
  const refunded = (payments || []).reduce((a, p) => a + Number(p.refunded || 0), 0);
  const failed = (payments || []).filter(p => p.status === 'failed');

  const refund = async (p) => {
    const remaining = Math.max(0, p.amount - p.refunded);
    const amount = window.prompt(`Refund amount in ₹ (maximum ${remaining.toFixed(2)})`, remaining.toFixed(2));
    if (amount === null) return;
    const reason = window.prompt('Reason for this refund (stored in the audit trail)', 'Customer refund');
    if (reason === null) return;
    setRefundBusy(p.id);
    try {
      const result = await api.adminRefundPayment(p.id, Number(amount), reason);
      showToast('Refund submitted', `${money(Number(result.refund.amount))} is ${result.refund.status}.`);
      reload();
    } catch (err) {
      showToast('Refund failed', err.message, 'error');
    } finally {
      setRefundBusy(null);
    }
  };

  return (
    <>
      <SectionHeader title="Payments" sub="Provider attempts and verified refunds. An order is paid only after server-side verification.">
        <button onClick={reload} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 12, marginBottom: 14 }}>
        <Stat icon={<IndianRupee size={18} color="#2d6a4f" />} label="Net collected" value={money(collected)} />
        <Stat icon={<Check size={18} color="#2d6a4f" />} label="Paid + refunded" value={paid.length} />
        <Stat icon={<Package size={18} color="#92610a" />} label="Refunded" value={money(refunded)} />
        <Stat icon={<AlertTriangle size={18} color="#b3261e" />} label="Failed attempts" value={failed.length} />
      </div>

      {!payments?.length && <Empty>No online payment attempts yet. COD orders are settled through their order lifecycle.</Empty>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(payments || []).map(p => (
          <div key={p.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ fontSize: 13.5, minWidth: 0 }}>
              <strong>#{String(p.orderId).slice(0, 8).toUpperCase()}</strong>
              <span style={{ color: '#64766b' }}> · {p.customerEmail} · {p.provider}</span>
              <div style={{ color: '#64766b', fontSize: 12.5 }}>
                {money(p.amount)} · refunded {money(p.refunded)} · {fmtDate(p.createdAt)}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Chip value={p.status} />
              {['paid', 'partially_refunded'].includes(p.status) && p.amount > p.refunded && (
                <button onClick={() => refund(p)} disabled={refundBusy === p.id} style={btn('#fff', '#b3261e', refundBusy === p.id)}>
                  {refundBusy === p.id ? 'Refunding…' : 'Refund'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Settlements — vendor balances and manual payout records
// ---------------------------------------------------------------------

function SettlementsSection() {
  const { showToast } = useGarden();
  const { data, error, busy, reload } = useSectionData(() => api.adminGetSettlements(), []);
  const [actionBusy, setActionBusy] = useState(null);

  if (busy && !data) return <><SectionHeader title="Settlements" sub="Vendor payables, commission and payout records." /><Loading label="Loading settlements…" /></>;
  if (error) return <><SectionHeader title="Settlements" sub="Vendor payables, commission and payout records." /><LoadError message={error} onRetry={reload} /></>;

  const totalAvailable = (data.vendors || []).reduce((a, v) => a + Number(v.available || 0), 0);
  const totalPending = (data.vendors || []).reduce((a, v) => a + Number(v.pending || 0), 0);

  const createPayout = async (vendor) => {
    if (!window.confirm(`Create a payout record for ${vendor.businessName} of ${money(vendor.available)}?\n\nNo bank transfer is made by NIVA. Mark it paid after transferring the money.`)) return;
    setActionBusy(vendor.id);
    try {
      const payout = await api.adminCreatePayout(vendor.id);
      showToast('Payout reserved', `${payout.reference} · ${money(payout.amount)}`);
      reload();
    } catch (err) {
      showToast('Could not create payout', err.message, 'error');
    } finally { setActionBusy(null); }
  };

  const markPaid = async (payout) => {
    if (!window.confirm(`Mark ${payout.reference} as paid? Confirm the ${money(payout.amount)} transfer was completed outside NIVA.`)) return;
    setActionBusy(payout.id);
    try {
      await api.adminSetPayoutStatus(payout.id, 'paid');
      showToast('Payout marked paid', 'The ledger now shows this vendor balance as paid.');
      reload();
    } catch (err) {
      showToast('Could not update payout', err.message, 'error');
    } finally { setActionBusy(null); }
  };

  const editRate = async (vendor) => {
    const raw = window.prompt(`Commission rate for ${vendor.businessName} (% of merchandise after discount)`, String(vendor.commissionRate));
    if (raw === null) return;
    try {
      await api.adminSetVendorCommission(vendor.slug, Number(raw));
      showToast('Commission updated', `${vendor.businessName} · ${Number(raw)}%`);
      reload();
    } catch (err) {
      showToast('Could not update commission', err.message, 'error');
    }
  };

  return (
    <>
      <SectionHeader title="Settlements" sub="Money owed to nurseries. Payouts are records for a manual transfer, never automatic bank transfers.">
        <button onClick={reload} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 12, marginBottom: 14 }}>
        <Stat icon={<Wallet size={18} color="#2d6a4f" />} label="Available to settle" value={money(totalAvailable)} />
        <Stat icon={<Package size={18} color="#92610a" />} label="Pending order payables" value={money(totalPending)} />
        <Stat icon={<Check size={18} color="#2d6a4f" />} label="Reconciliation" value={data.reconciliation?.ok ? 'OK' : `${data.reconciliation?.discrepancies?.length || 0} issue(s)`} />
      </div>

      {!data.reconciliation?.ok && (
        <div style={{ ...card, borderColor: '#f3c2be', background: '#fff8f7', marginBottom: 14, fontSize: 13 }}>
          <strong>Reconciliation needs attention.</strong> {data.reconciliation?.discrepancies?.length} order(s) have ledger totals that do not match their financial snapshot. Do not settle until reviewed.
        </div>
      )}

      <div style={{ ...card, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0, fontSize: 15 }}>Vendor balances</h3>
        <div style={{ display: 'grid', gap: 8 }}>
          {(data.vendors || []).map(v => (
            <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid #eef2ee', paddingBottom: 8 }}>
              <div style={{ fontSize: 13.5 }}>
                <strong>{v.businessName}</strong>
                <span style={{ color: '#64766b' }}> · {v.commissionRate}% commission · available {money(v.available)} · pending {money(v.pending)}</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => editRate(v)} style={btn('#eef4ef', '#2d6a4f')}>Rate</button>
                <button onClick={() => createPayout(v)} disabled={v.available <= 0 || actionBusy === v.id} style={btn('#2d6a4f', '#fff', v.available <= 0 || actionBusy === v.id)}>
                  {actionBusy === v.id ? 'Working…' : 'Create payout'}
                </button>
              </div>
            </div>
          ))}
          {!(data.vendors || []).length && <p style={{ color: '#64766b', fontSize: 13.5 }}>No vendors yet.</p>}
        </div>
      </div>

      <div style={card}>
        <h3 style={{ marginTop: 0, fontSize: 15 }}>Payout history</h3>
        <div style={{ display: 'grid', gap: 8 }}>
          {(data.payouts || []).map(p => (
            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid #eef2ee', paddingBottom: 8 }}>
              <div style={{ fontSize: 13.5 }}>
                <strong>{p.reference}</strong>
                <span style={{ color: '#64766b' }}> · {p.businessName} · {money(p.amount)} · {fmtDate(p.createdAt)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Chip value={p.status} />
                {p.status !== 'paid' && p.status !== 'cancelled' && (
                  <button onClick={() => markPaid(p)} disabled={actionBusy === p.id} style={btn('#2d6a4f', '#fff', actionBusy === p.id)}>
                    {actionBusy === p.id ? 'Saving…' : 'Mark paid'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {!(data.payouts || []).length && <p style={{ color: '#64766b', fontSize: 13.5 }}>No payouts recorded.</p>}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Categories (existing management, kept)
// ---------------------------------------------------------------------

function CategoriesSection() {
  const { showToast } = useGarden();
  const { data: categories, setData, error, busy, reload } = useSectionData(() => api.adminGetCategories(), []);
  const [newCategory, setNewCategory] = useState('');

  const addCategory = async (e) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    try {
      const c = await api.adminCreateCategory({ name: newCategory.trim() });
      setData(cs => [...(cs || []), { ...c, plantsCount: 0 }]);
      setNewCategory('');
      showToast('Category added', c.name);
    } catch (err) {
      showToast('Failed', err.message, 'error');
    }
  };

  const deleteCategory = async (id) => {
    if (!window.confirm('Delete this category? Plants keep their other data.')) return;
    try {
      await api.adminDeleteCategory(id);
      setData(cs => (cs || []).filter(c => c.id !== id));
      showToast('Category deleted', '');
    } catch (err) {
      showToast('Failed', err.message, 'error');
    }
  };

  return (
    <>
      <SectionHeader title="Categories" sub="The curated list vendors pick from.">
        <button onClick={reload} disabled={busy} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>
      <div style={card}>
        <form onSubmit={addCategory} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input style={{ ...inputStyle, flex: 1 }} placeholder="New category name…" value={newCategory} onChange={e => setNewCategory(e.target.value)} />
          <button type="submit" style={btn('#2d6a4f')}>Add Category</button>
        </form>
        {error && <LoadError message={error} onRetry={reload} />}
        <div style={{ display: 'grid', gap: 8 }}>
          {(categories || []).map(c => (
            <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #eef2ee', paddingBottom: 8 }}>
              <div style={{ fontSize: 14 }}>
                <strong>{c.name}</strong>
                <span style={{ color: '#64766b', fontSize: 12.5 }}> · /{c.slug} · {c.plantsCount} plants</span>
              </div>
              <button onClick={() => deleteCategory(c.id)} style={{ ...btn('#fff', '#b3261e'), border: '1px solid #f3c2be' }}>
                <Trash2 size={13} /> Delete
              </button>
            </div>
          ))}
          {!busy && (categories || []).length === 0 && !error && <p style={{ color: '#64766b', fontSize: 13.5 }}>No categories yet.</p>}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Community moderation (existing, kept)
// ---------------------------------------------------------------------

function CommunitySection() {
  const { showToast } = useGarden();
  const { data: community, setData, error, busy, reload } = useSectionData(() => api.adminGetCommunity(), []);
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const visible = (community || []).filter(c =>
    !q || [c.caption, c.authorName, c.kind].some(x => String(x || '').toLowerCase().includes(q))
  );

  const moderatePost = async (id, status) => {
    try {
      await api.adminModerateCommunityPost(id, status);
      setData(cs => (cs || []).map(c => (c.id === id ? { ...c, moderationStatus: status } : c)));
      showToast(status === 'hidden' ? 'Post hidden' : 'Post visible', 'Community updated.');
    } catch (err) {
      showToast('Failed', err.message, 'error');
    }
  };

  return (
    <>
      <SectionHeader title="Community" sub="Moderate posts across Inspiration, Stories, Tips and Questions.">
        <button onClick={reload} disabled={busy} style={btn('#eef4ef', '#2d6a4f')}><RefreshCw size={13} /> Refresh</button>
      </SectionHeader>

      <input style={{ ...inputStyle, width: '100%', marginBottom: 14, boxSizing: 'border-box' }} placeholder="Search posts…" value={search} onChange={e => setSearch(e.target.value)} />

      {busy && !community && <Loading label="Loading posts…" />}
      {error && <LoadError message={error} onRetry={reload} />}
      {!busy && !error && visible.length === 0 && <Empty>No posts match.</Empty>}

      <div style={{ display: 'grid', gap: 10 }}>
        {visible.map(c => (
          <div key={c.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
              {c.imageUrl && <img src={api.assetUrl(c.imageUrl)} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover' }} />}
              <div style={{ fontSize: 13.5, minWidth: 0 }}>
                <strong style={{ textTransform: 'capitalize' }}>{c.kind}</strong>
                <span style={{ color: '#64766b' }}> · {c.authorName} · {c.likesCount} likes · {c.commentsCount} comments</span>
                <div style={{ color: '#64766b', fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 480 }}>
                  {c.caption}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Chip value={c.moderationStatus} />
              {c.moderationStatus === 'visible' ? (
                <button onClick={() => moderatePost(c.id, 'hidden')} style={btn('#92610a')}><XIcon size={13} /> Hide</button>
              ) : (
                <button onClick={() => moderatePost(c.id, 'visible')} style={btn('#2d6a4f')}><Check size={13} /> Show</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// Settings — only what NIVA actually needs today
// ---------------------------------------------------------------------

function SettingsSection() {
  const { user, showToast, logoutUser } = useGarden();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateMe({ fullName, phone });
      showToast('Settings saved', 'Your admin profile is up to date.');
    } catch (err) {
      showToast('Save failed', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHeader title="Settings" sub="Basic account settings for the admin console." />
      <div style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
        <form onSubmit={save} style={card}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>Admin profile</h3>
          <FieldLabel>Email</FieldLabel>
          <input value={user?.email || ''} disabled style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', color: '#8a9a8e' }} />
          <FieldLabel>Display name</FieldLabel>
          <input value={fullName} onChange={e => setFullName(e.target.value)} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} placeholder="NIVA Admin" />
          <FieldLabel>Phone</FieldLabel>
          <input value={phone} onChange={e => setPhone(e.target.value)} style={{ ...inputStyle, width: '100%', boxSizing: 'border-box' }} placeholder="Optional" />
          <button type="submit" disabled={saving} style={{ marginTop: 14, ...btn('#2d6a4f') }}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <div style={card}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>Session</h3>
          <p style={{ fontSize: 13.5, color: '#64766b', marginTop: 4 }}>
            Signed in as <strong>{user?.email}</strong> (admin). The sidebar's <em>Sign out</em> ends this session everywhere in NIVA.
          </p>
          <button onClick={logoutUser} style={btn('#b3261e')}><XIcon size={13} /> Log out now</button>
        </div>

        <div style={card}>
          <h3 style={{ marginTop: 0, fontSize: 15 }}>Platform notes</h3>
          <ul style={{ fontSize: 13.5, color: '#64766b', margin: '4px 0 0', paddingLeft: 18, lineHeight: 1.8 }}>
            <li>Payments run in <strong>test mode</strong> — no gateway keys are stored.</li>
            <li>Vendor approval is what makes a store public on the marketplace.</li>
            <li>Deleting a plant keeps order history intact (snapshots).</li>
          </ul>
        </div>
      </div>
    </>
  );
}
