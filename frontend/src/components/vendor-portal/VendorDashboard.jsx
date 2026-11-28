import React, { useState, useEffect, useCallback } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as api from '../../lib/api';
import {
  getVendorOwnListings,
  getVendorDashboardStats,
  addVendorPlant,
  updateVendorPlant,
  deleteVendorPlant,
  updateVendorProfile,
  vendorLogout,
} from '../../lib/vendorsApi';
import {
  AVAILABILITY, AVAILABILITY_LABELS, availabilityForQty,
} from '../../lib/availability';
import { InstallersSection } from './InstallersSection';
import ServicesSection from './ServicesSection';
import {
  Eye,
  MessageSquare,
  ShoppingBag,
  Leaf,
  AlertTriangle,
  Plus,
  Pencil,
  Trash2,
  LogOut,
  ExternalLink,
  BadgeCheck,
  Clock,
  Store,
  X,
  Check,
  Package,
  Upload,
  Star,
  Wallet,
} from 'lucide-react';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'orders', label: 'Orders' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'plants', label: 'Listings' },
  { id: 'installers', label: 'Services' },
  { id: 'store', label: 'Storefront' },
  { id: 'show-your-work', label: 'Show Your Work' },
];

const inputStyle = {
  width: '100%',
  padding: '10px 13px',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border)',
  fontSize: '0.86rem',
  background: '#fff',
  marginBottom: '12px',
};
const labelStyle = {
  display: 'block',
  fontSize: '0.75rem',
  fontWeight: '700',
  color: 'var(--color-charcoal)',
  marginBottom: '5px',
};

const AVAILABILITY_OPTIONS = AVAILABILITY_LABELS;

const NEXT_STATUS = {
  pending: ['accepted', 'declined'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'completed', 'cancelled'],
  out_for_delivery: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  declined: [],
};

const STATUS_LABEL = {
  pending: 'Pending', accepted: 'Accepted', preparing: 'Preparing',
  ready: 'Ready', out_for_delivery: 'Out for Delivery',
  completed: 'Completed', cancelled: 'Cancelled', declined: 'Declined',
};

/* ---------------- Stat Card ---------------- */
function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="card-base" style={{ padding: '18px 20px' }}>
      <div style={{
        width: '34px', height: '34px', borderRadius: 'var(--radius-md)',
        background: accent || 'rgba(24,58,42,0.08)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        marginBottom: '10px',
      }}>
        <Icon size={17} color="var(--color-forest)" />
      </div>
      <div style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--color-forest)', lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', marginTop: '5px' }}>
        {label}
      </div>
    </div>
  );
}

/* ---------------- Plant Form Modal ---------------- */
function PlantFormModal({ open, onClose, onSave, initial, categories }) {
  const isEdit = !!initial;
  const [form, setForm] = useState(() => ({
    name: initial?.name || '',
    categoryId: initial?.categoryId || categories[0]?.id || '',
    price: initial?.price ?? '',
    quantity: initial?.quantity ?? '',
    availability: initial?.availability || 'In Stock',
    description: initial?.description || '',
    image: initial?.image || '',
    light: initial?.light || 'Bright Indirect Light',
    watering: initial?.watering || 'Weekly',
    difficulty: initial?.difficulty || 'Easy',
    size: initial?.size || 'Medium',
  }));
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  // Escape closes the plant form — same affordance as the ✕/backdrop.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = (key) => (e) => setForm(prev => ({ ...prev, [key]: e.target.value }));

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const { url } = await api.uploadImage(file);
      setForm(prev => ({ ...prev, image: url }));
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || form.price === '') return;
    onSave(form);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '560px' }}>
        <div style={{
          padding: '18px 22px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-forest)' }}>
            {isEdit ? 'Edit Plant' : 'Add a Plant'}
          </h3>
          <button onClick={onClose}><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '20px 22px', maxHeight: '65vh', overflowY: 'auto' }}>
          <label style={labelStyle}>Plant Name *</label>
          <input style={inputStyle} value={form.name} onChange={update('name')} placeholder="e.g. Monstera Deliciosa" required />

          <div style={{ display: 'flex', gap: '12px' }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Price (₹) *</label>
              <input style={inputStyle} type="number" min="0" value={form.price} onChange={update('price')} placeholder="899" required />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Quantity</label>
              <input style={inputStyle} type="number" min="0" value={form.quantity} onChange={update('quantity')} placeholder="10" />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Category</label>
              <select style={inputStyle} value={form.categoryId} onChange={update('categoryId')}>
                {categories.length === 0 && <option value="">Loading…</option>}
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Availability</label>
              <select style={inputStyle} value={form.availability} onChange={update('availability')}>
                {AVAILABILITY_OPTIONS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>

          <label style={labelStyle}>Plant Image</label>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '12px' }}>
            {form.image && (
              <img src={api.assetUrl(form.image)} alt="" style={{ width: 46, height: 46, borderRadius: 'var(--radius-md)', objectFit: 'cover' }} />
            )}
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer',
              padding: '9px 14px', borderRadius: 'var(--radius-md)',
              border: '1px dashed var(--color-border)', fontSize: '0.82rem', fontWeight: '600',
              color: 'var(--color-charcoal)', background: '#fff',
            }}>
              <Upload size={14} />
              {uploading ? 'Uploading…' : 'Upload image'}
              <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFile} disabled={uploading} />
            </label>
          </div>
          {uploadError && <div style={{ color: '#C62828', fontSize: '0.78rem', marginBottom: '10px' }}>{uploadError}</div>}
          <input style={inputStyle} value={form.image} onChange={update('image')} placeholder="…or paste an image URL" />

          <label style={labelStyle}>Description</label>
          <textarea
            style={{ ...inputStyle, minHeight: '70px', resize: 'vertical' }}
            value={form.description}
            onChange={update('description')}
            placeholder="Short description shown on the plant page..."
          />

          <div style={{ display: 'flex', gap: '12px' }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Light</label>
              <input style={inputStyle} value={form.light} onChange={update('light')} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Watering</label>
              <input style={inputStyle} value={form.watering} onChange={update('watering')} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Care Difficulty</label>
              <select style={inputStyle} value={form.difficulty} onChange={update('difficulty')}>
                {['Easy', 'Moderate', 'Expert'].map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Size</label>
              <select style={inputStyle} value={form.size} onChange={update('size')}>
                {['Small', 'Medium', 'Large'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" style={{ flex: 2, justifyContent: 'center' }}>
              {isEdit ? 'Save Changes' : 'Add Plant'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---------------- Main Dashboard ---------------- */
export default function VendorDashboard({ vendor, onVendorUpdate, onLogout, section }) {
  const { showToast, setActiveTab, setSelectedVendorId } = useGarden();
  // `section` is the URL-controlled page (from VendorShell); local `tab` syncs
  // to it so the shell sidebar and in-page tabs never disagree.
  const [tab, setTab] = useState(section || 'overview');
  useEffect(() => { if (section) setTab(section); }, [section]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [plantModal, setPlantModal] = useState({ open: false, editing: null });
  const [listings, setListings] = useState([]);
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const bump = useCallback(() => setRefreshKey(k => k + 1), []);

  // Real categories (shared with admin + customer browse) — powers the
  // plant form's category select instead of a hardcoded list.
  useEffect(() => {
    api.getCategories().then(setCategories).catch(() => {});
  }, []);
  const categoryName = (id) => categories.find(c => c.id === id)?.name;

  // Real data: own listings + dashboard stats + incoming orders.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [l, s, o, e] = await Promise.all([
          getVendorOwnListingsReal(),
          getVendorDashboardStats(vendor.slug),
          api.getVendorOrders(),
          api.getVendorEnquiries(vendor.slug),
        ]);
        if (cancelled) return;
        setListings(l);
        setStats(s);
        setOrders(o);
        setEnquiries(e);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to load dashboard.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendor.slug, refreshKey]);

  const handleSavePlant = async (form) => {
    try {
      if (plantModal.editing) {
        await updateVendorPlant(plantModal.editing.id, {
          ...form,
          price: Number(form.price) || 0,
          quantity: Number(form.quantity) || 0,
        });
        showToast('Plant updated ✅', `${form.name} has been saved.`);
      } else {
        await addVendorPlant(vendor.id, form);
        showToast('Plant listed 🌱', `${form.name} is now live on your store.`);
      }
      setPlantModal({ open: false, editing: null });
      bump();
    } catch (err) {
      showToast('Could not save plant', err.message, 'error');
    }
  };

  // Listings are archived, not deleted: the product, its reviews, images and
  // past order references are kept, and NIVA support can restore it.
  const handleDelete = async (listing) => {
    if (!window.confirm(`Archive "${listing.name}"?\n\nIt will be hidden from your storefront and cannot be ordered. Nothing is deleted — images, reviews and order history are kept.`)) return;
    try {
      await deleteVendorPlant(listing.id);
      showToast('Plant archived', `${listing.name} is hidden from your store. Contact NIVA support to restore it.`);
      bump();
    } catch (err) {
      showToast('Could not archive', err.message, 'error');
    }
  };

  const toggleAvailability = async (listing) => {
    const next = listing.availability === AVAILABILITY.OUT_OF_STOCK
      ? availabilityForQty(listing.quantity || 1)
      : AVAILABILITY.OUT_OF_STOCK;
    try {
      await updateVendorPlant(listing.id, {
        availability: next,
        quantity: next === AVAILABILITY.OUT_OF_STOCK ? 0 : undefined,
      });
      showToast('Availability updated', `${listing.name} marked ${next}.`);
      bump();
    } catch (err) {
      showToast('Could not update', err.message, 'error');
    }
  };

  const setOrderStatus = async (order, status) => {
    try {
      await api.updateOrderStatus(order.id, status);
      showToast('Order updated', `Order is now ${STATUS_LABEL[status]}.`);
      bump();
    } catch (err) {
      showToast('Could not update order', err.message, 'error');
    }
  };

  const handleLogout = () => {
    vendorLogout();
    showToast('Logged out', 'You have signed out of your vendor account.');
    onLogout();
  };

  const viewStorefront = () => {
    setSelectedVendorId(vendor.id);
    setActiveTab('vendor-store');
  };

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '28px 20px 80px' }}>
      {/* Header */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: '16px',
        alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <img
            src={api.assetUrl(vendor.logoImage)}
            alt=""
            style={{ width: '54px', height: '54px', borderRadius: 'var(--radius-lg)', objectFit: 'cover' }}
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', color: 'var(--color-forest)' }}>
                {vendor.businessName}
              </h1>
              {vendor.verified ? (
                <span className="badge badge-forest" style={{ fontSize: '0.66rem', display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <BadgeCheck size={11} /> Verified
                </span>
              ) : (
                <span className="badge badge-terracotta" style={{ fontSize: '0.66rem', display: 'flex', alignItems: 'center', gap: '3px' }}>
                  <Clock size={11} /> Pending Verification
                </span>
              )}
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)' }}>
              Vendor Dashboard · {vendor.area}, {vendor.city}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '9px' }}>
          <button onClick={viewStorefront} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 15px' }}>
            <ExternalLink size={14} /> View Storefront
          </button>
          <button onClick={handleLogout} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 15px' }}>
            <LogOut size={14} /> Log Out
          </button>
        </div>
      </div>

      {/* Verification banner */}
      {!vendor.verified && (
        <div style={{
          padding: '13px 18px',
          borderRadius: 'var(--radius-md)',
          background: 'var(--color-gold-pale)',
          border: '1px solid rgba(212,163,115,0.5)',
          fontSize: '0.83rem',
          color: '#8C561B',
          marginBottom: '22px',
          display: 'flex', alignItems: 'center', gap: '9px',
        }}>
          <AlertTriangle size={16} />
          Your store is awaiting NIVA verification. You can add plants now — your store goes fully live once approved.
        </div>
      )}

      {/* Tabs — scrollable horizontally on narrow screens, no page overflow */}
      <div style={{
        display: 'flex', gap: '8px', marginBottom: '22px', borderBottom: '1px solid var(--color-border)',
        overflowX: 'auto', maxWidth: '100%',
      }} className="vendor-tabs">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '10px 16px',
              fontSize: '0.87rem',
              fontWeight: tab === t.id ? '700' : '500',
              color: tab === t.id ? 'var(--color-forest)' : 'var(--color-charcoal-muted)',
              borderBottom: tab === t.id ? '2px solid var(--color-forest)' : '2px solid transparent',
              marginBottom: '-1px',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div style={{ padding: '14px 18px', borderRadius: 'var(--radius-md)', background: 'rgba(198,40,40,0.08)', color: '#C62828', fontSize: '0.86rem', marginBottom: '18px' }}>
          {error}
        </div>
      )}
      {loading && <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading live data…</p>}

      {/* --- OVERVIEW --- */}
      {tab === 'overview' && stats && (
        <div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))',
            gap: '14px',
            marginBottom: '26px',
          }}>
            <StatCard icon={Eye} label="Store views" value={(stats.storeViews ?? 0).toLocaleString()} />
            <StatCard icon={Leaf} label="Product views" value={(stats.productViews ?? 0).toLocaleString()} />
            <StatCard icon={MessageSquare} label="Enquiries" value={stats.enquiries} />
            <StatCard icon={ShoppingBag} label="Order requests" value={stats.ordersRequested} />
            <StatCard icon={Store} label="Active plants" value={stats.activePlants} accent="rgba(46,125,50,0.12)" />
            <StatCard icon={AlertTriangle} label="Out of stock" value={stats.outOfStockPlants} accent="rgba(198,40,40,0.1)" />
          </div>

          <div className="card-base" style={{ padding: '22px 24px' }}>
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-forest)', marginBottom: '10px' }}>
              Getting started
            </h3>
            <ul style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', lineHeight: '1.9', paddingLeft: '18px' }}>
              <li>Add your plants under the <strong>Plants</strong> tab so customers can find them.</li>
              <li>Keep availability accurate — out-of-stock listings hurt your conversion.</li>
              <li>Manage incoming orders under the <strong>Orders</strong> tab.</li>
              <li>Complete your <strong>Store Profile</strong> with hours, address and a good description.</li>
            </ul>
          </div>
        </div>
      )}

      {/* --- ENQUIRIES --- */}
      {tab === 'enquiries' && (
        <EnquiriesTab enquiries={enquiries} onRespond={() => bump()} vendorSlug={vendor.slug} />
      )}

      {/* --- INSTALLERS --- */}
      {tab === 'installers' && <InstallersSection vendorSlug={vendor.slug} showToast={showToast} />}
      {tab === 'services' && <ServicesSection />}

      {/* --- REVIEWS --- */}
      {tab === 'reviews' && <ReviewsSection vendorSlug={vendor.slug} />}

      {/* --- PLANTS --- */}
      {tab === 'plants' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
              {listings.length} plant{listings.length === 1 ? '' : 's'} listed
            </p>
            <button
              onClick={() => setPlantModal({ open: true, editing: null })}
              className="btn btn-primary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}
            >
              <Plus size={15} /> Add Plant
            </button>
          </div>

          <div className="card-base" style={{ overflow: 'hidden' }}>
            {listings.length === 0 && (
              <div style={{ padding: '46px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
                No plants yet. Click <strong>Add Plant</strong> to list your first one.
              </div>
            )}

            {listings.map((l, idx) => (
              <div
                key={l.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '13px 18px',
                  borderBottom: idx === listings.length - 1 ? 'none' : '1px solid var(--color-border)',
                }}
              >
                <img
                  src={api.assetUrl(l.image || (l.images && l.images[0]))}
                  alt=""
                  style={{ width: '48px', height: '48px', borderRadius: 'var(--radius-md)', objectFit: 'cover', flexShrink: 0 }}
                />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--color-forest)' }}>
                    {l.name}
                    {l.archivedAt && (
                      <span
                        style={{
                          marginLeft: '8px', fontSize: '0.6rem', fontWeight: 800,
                          letterSpacing: '0.05em', textTransform: 'uppercase',
                          padding: '2px 7px', borderRadius: 'var(--radius-full)',
                          background: 'rgba(0,0,0,0.07)', color: 'var(--color-charcoal)',
                        }}
                        title="Hidden from your storefront — NIVA support can restore it"
                      >
                        Archived
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)' }}>
                    {l.archivedAt
                      ? 'Hidden from customers · inventory and order history kept'
                      : `${categoryName(l.categoryId) || l.categoryName || l.category || '—'} · Qty ${l.quantity ?? 0}`}
                  </div>
                </div>

                <div style={{ fontWeight: '800', color: 'var(--color-forest)', fontSize: '0.92rem', flexShrink: 0 }}>
                  ₹{(l.price ?? l.vendorPrice ?? 0).toLocaleString()}
                </div>

                <button
                  onClick={() => toggleAvailability(l)}
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: '700',
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)',
                    flexShrink: 0,
                    color: l.availability === AVAILABILITY.OUT_OF_STOCK ? '#C62828' : '#2E7D32',
                    background: l.availability === AVAILABILITY.OUT_OF_STOCK ? 'rgba(198,40,40,0.1)' : 'rgba(46,125,50,0.1)',
                  }}
                  title="Toggle availability"
                >
                  {l.availability}
                </button>

                <div style={{ display: 'flex', gap: '5px', flexShrink: 0 }}>
                  <button
                    onClick={() => setPlantModal({ open: true, editing: l })}
                    style={{ padding: '7px', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface-subtle)' }}
                    title="Edit"
                  >
                    <Pencil size={14} color="var(--color-charcoal)" />
                  </button>
                  <button
                    onClick={() => handleDelete(l)}
                    style={{ padding: '7px', borderRadius: 'var(--radius-md)', background: 'rgba(198,40,40,0.08)' }}
                    title="Archive listing"
                  >
                    <Trash2 size={14} color="#C62828" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'earnings' && <EarningsSection />}

      {/* --- ORDERS --- */}
      {tab === 'orders' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
              {orders.length} order{orders.length === 1 ? '' : 's'} received
            </p>
            <button onClick={bump} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 15px' }}>
              Refresh
            </button>
          </div>

          <div style={{ display: 'grid', gap: '12px' }}>
            {orders.length === 0 && (
              <div className="card-base" style={{ padding: '46px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
                No orders yet. Orders customers place with your store appear here in real time.
              </div>
            )}

            {orders.map(order => (
              <div key={order.id} className="card-base" style={{ padding: '16px 18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--color-forest)' }}>
                      #{String(order.id).slice(0, 8).toUpperCase()}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>
                      {new Date(order.createdAt).toLocaleString('en-IN')} · {order.customerName || 'Customer'}
                      {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{
                      fontSize: '0.7rem', fontWeight: 700, padding: '4px 10px',
                      borderRadius: 'var(--radius-full)',
                      background: ['completed'].includes(order.status) ? 'rgba(46,125,50,0.12)'
                        : ['cancelled', 'declined'].includes(order.status) ? 'rgba(198,40,40,0.1)'
                        : 'rgba(212,163,115,0.18)',
                      color: ['completed'].includes(order.status) ? '#2E7D32'
                        : ['cancelled', 'declined'].includes(order.status) ? '#C62828'
                        : '#8C561B',
                    }}>
                      {STATUS_LABEL[order.status] || order.status}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)' }}>
                      pay: {order.paymentStatus}
                    </span>
                  </div>
                </div>

                <div style={{ borderTop: '1px dashed var(--color-border)', margin: '12px 0' }} />

                {order.items.map(item => (
                  <div key={item.id} style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6 }}>
                    {item.image && <img src={api.assetUrl(item.image)} alt="" style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover' }} />}
                    <div style={{ flex: 1, fontSize: '0.84rem' }}>
                      <div style={{ fontWeight: 600 }}>{item.plantName}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>₹{item.unitPrice} × {item.quantity}</div>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>₹{item.subtotal}</div>
                  </div>
                ))}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                    {order.deliveryType === 'delivery' ? `🚚 Deliver to: ${order.deliveryAddress || '—'}` : '🏬 Store pickup'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>₹{order.totalAmount.toLocaleString()}</div>
                    {(NEXT_STATUS[order.status] || []).map(s => (
                      <button
                        key={s}
                        onClick={() => setOrderStatus(order, s)}
                        style={{
                          fontSize: '0.72rem', fontWeight: 700, padding: '6px 11px',
                          borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)',
                          background: s === 'declined' || s === 'cancelled' ? 'rgba(198,40,40,0.06)' : 'var(--color-forest-pale)',
                          color: s === 'declined' || s === 'cancelled' ? '#C62828' : 'var(--color-forest)',
                          cursor: 'pointer',
                        }}
                      >
                        {s === 'accepted' ? 'Accept' : s === 'declined' ? 'Decline' : s === 'out_for_delivery' ? 'Dispatch' : STATUS_LABEL[s] || s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* --- STORE PROFILE --- */}
      {tab === 'store' && (
        <StoreProfileForm
          vendor={vendor}
          onSaved={(updated) => {
            onVendorUpdate(updated);
            showToast('Store updated ✅', 'Your storefront details have been saved.');
            bump();
          }}
        />
      )}

      {/* Show Your Work — curate what customers see on the storefront:
          service staff, photos, tagline and store story. Reuses the existing
          vendor/storefront architecture (vendor profile + installers CRUD).
      */}
      {tab === 'show-your-work' && (
        <ShowYourWork vendor={vendor} onVendorUpdate={onVendorUpdate} vendorSlug={vendor.slug} showToast={showToast} bump={bump} />
      )}

      <PlantFormModal
        key={plantModal.editing?.id || 'new'}
        open={plantModal.open}
        initial={plantModal.editing}
        categories={categories}
        onClose={() => setPlantModal({ open: false, editing: null })}
        onSave={handleSavePlant}
      />
    </div>
  );
}

// Real listings for the logged-in vendor (their own store, any status).
async function getVendorOwnListingsReal() {
  const res = await fetch(`${api.API_BASE}/api/my-plants`, {
    headers: { Authorization: `Bearer ${api.getToken() || ''}` },
  });
  if (!res.ok) throw new Error('Failed to load your listings.');
  const rows = await res.json();
  return rows.map(r => ({
    ...r,
    images: r.images || [],
  }));
}

/* ---------------- Vendor Earnings ---------------- */
function EarningsSection() {
  const { showToast } = useGarden();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    api.getVendorEarnings()
      .then(setData)
      .catch(err => setError(err.message || 'Could not load earnings.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const copy = async (value) => {
    try {
      await navigator.clipboard.writeText(String(value));
      showToast('Copied', 'Reference copied to clipboard.');
    } catch { showToast('Copy failed', 'Select the reference manually.', 'error'); }
  };

  if (loading && !data) return <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading earnings…</p>;
  if (error && !data) return <div style={{ padding: '14px 18px', borderRadius: 'var(--radius-md)', background: 'rgba(198,40,40,0.08)', color: '#C62828', fontSize: '0.86rem' }}>{error}</div>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-forest)', margin: 0 }}>Earnings & settlements</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', margin: '4px 0 0' }}>
            Your configured commission is {data?.commissionRate ?? '—'}%. NIVA records payouts here after an operator confirms the transfer.
          </p>
        </div>
        <button onClick={load} className="btn btn-secondary btn-sm" style={{ padding: '9px 15px' }}>Refresh</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))', gap: 14, marginBottom: 20 }}>
        <StatCard icon={Wallet} label="Available to settle" value={`₹${Number(data?.available || 0).toLocaleString('en-IN')}`} />
        <StatCard icon={Clock} label="Pending orders" value={`₹${Number(data?.pending || 0).toLocaleString('en-IN')}`} />
        <StatCard icon={Package} label="Reserved for payout" value={`₹${Number(data?.payoutPending || 0).toLocaleString('en-IN')}`} />
        <StatCard icon={Check} label="Paid out" value={`₹${Number(data?.paid || 0).toLocaleString('en-IN')}`} />
      </div>

      {error && <div style={{ color: '#C62828', fontSize: '0.82rem', marginBottom: 12 }}>{error}</div>}

      <div className="card-base" style={{ padding: '18px 20px', marginBottom: 16 }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--color-forest)', margin: '0 0 10px' }}>Payout history</h3>
        {!(data?.payouts || []).length && <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>No payouts recorded yet.</p>}
        {(data?.payouts || []).map(p => (
          <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--color-border)', padding: '8px 0', fontSize: '0.82rem' }}>
            <button onClick={() => copy(p.reference)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-forest)', fontWeight: 700 }} title="Copy reference">{p.reference}</button>
            <span>₹{Number(p.amount).toLocaleString('en-IN')} · {p.status} · {new Date(p.createdAt).toLocaleDateString('en-IN')}</span>
          </div>
        ))}
      </div>

      <div className="card-base" style={{ padding: '18px 20px' }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--color-forest)', margin: '0 0 10px' }}>Ledger</h3>
        {!(data?.entries || []).length && <p style={{ fontSize: '0.84rem', color: 'var(--color-charcoal-muted)' }}>Ledger entries appear when orders are paid or completed.</p>}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--color-charcoal-muted)' }}><th style={{ padding: '6px 8px' }}>Date</th><th style={{ padding: '6px 8px' }}>Type</th><th style={{ padding: '6px 8px' }}>Order</th><th style={{ padding: '6px 8px', textAlign: 'right' }}>Amount</th><th style={{ padding: '6px 8px' }}>Status</th></tr></thead>
            <tbody>
              {(data?.entries || []).map(e => (
                <tr key={e.id} style={{ borderTop: '1px solid var(--color-border)' }}>
                  <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{new Date(e.createdAt).toLocaleDateString('en-IN')}</td>
                  <td style={{ padding: '6px 8px', textTransform: 'capitalize' }}>{e.entryType.replace(/_/g, ' ')}</td>
                  <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontSize: '0.73rem' }}>#{String(e.orderId).slice(0, 8)}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: Number(e.amount) < 0 ? '#C62828' : '#2E7D32' }}>₹{Number(e.amount).toLocaleString('en-IN')}</td>
                  <td style={{ padding: '6px 8px', textTransform: 'capitalize' }}>{e.status.replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Store Profile Form ---------------- */
function StoreProfileForm({ vendor, onSaved }) {
  const { showToast } = useGarden();
  const [form, setForm] = useState({
    businessName: vendor.businessName || '',
    tagline: vendor.tagline || '',
    description: vendor.description || '',
    phone: vendor.phone || '',
    whatsapp: vendor.whatsapp || '',
    address: vendor.address || '',
    area: vendor.area || '',
    city: vendor.city || '',
    pincode: vendor.pincode || '',
    coverImage: vendor.coverImage || '',
    logoImage: vendor.logoImage || '',
    deliveryAvailable: !!vendor.deliveryAvailable,
    pickupAvailable: !!vendor.pickupAvailable,
  });
  const [uploading, setUploading] = useState(null); // 'cover' | 'logo' | null
  const [saving, setSaving] = useState(false);

  const update = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm(prev => ({ ...prev, [key]: val }));
  };

  const handleUpload = async (kind) => async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(kind);
    try {
      const { url } = await api.uploadVendorImage(file, kind);
      setForm(prev => ({ ...prev, [kind === 'cover' ? 'coverImage' : 'logoImage']: url }));
    } catch (err) {
      showToast('Upload failed', err.message, 'error');
    } finally {
      setUploading(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateVendorProfile(vendor.id, form);
      onSaved(updated);
    } catch (err) {
      showToast('Could not save', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card-base" style={{ padding: '24px 26px' }}>
      <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)', marginBottom: '16px' }}>
        Store Profile
      </h3>

      <label style={labelStyle}>Business Name</label>
      <input style={inputStyle} value={form.businessName} onChange={update('businessName')} required />

      <label style={labelStyle}>Tagline</label>
      <input style={inputStyle} value={form.tagline} onChange={update('tagline')} />

      <label style={labelStyle}>About Your Store</label>
      <textarea
        style={{ ...inputStyle, minHeight: '90px', resize: 'vertical' }}
        value={form.description}
        onChange={update('description')}
      />

      <div style={{ display: 'flex', gap: '12px' }}>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Phone</label>
          <input style={inputStyle} value={form.phone} onChange={update('phone')} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>WhatsApp</label>
          <input style={inputStyle} value={form.whatsapp} onChange={update('whatsapp')} />
        </div>
      </div>

      <label style={labelStyle}>Address</label>
      <input style={inputStyle} value={form.address} onChange={update('address')} />

      <div style={{ display: 'flex', gap: '12px' }}>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Area</label>
          <input style={inputStyle} value={form.area} onChange={update('area')} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>City</label>
          <input style={inputStyle} value={form.city} onChange={update('city')} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Pincode</label>
          <input style={inputStyle} value={form.pincode} onChange={update('pincode')} />
        </div>
      </div>

      <label style={labelStyle}>Cover Image</label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        {form.coverImage && <img src={api.assetUrl(form.coverImage)} alt="" style={{ width: 64, height: 40, borderRadius: 8, objectFit: 'cover' }} />}
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '8px 13px', borderRadius: 'var(--radius-md)', border: '1px dashed var(--color-border)', fontSize: '0.8rem', fontWeight: 600 }}>
          <Upload size={13} /> {uploading === 'cover' ? 'Uploading…' : 'Upload cover'}
          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUpload('cover')} disabled={uploading === 'cover'} />
        </label>
      </div>

      <label style={labelStyle}>Logo Image</label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        {form.logoImage && <img src={api.assetUrl(form.logoImage)} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }} />}
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '8px 13px', borderRadius: 'var(--radius-md)', border: '1px dashed var(--color-border)', fontSize: '0.8rem', fontWeight: 600 }}>
          <Upload size={13} /> {uploading === 'logo' ? 'Uploading…' : 'Upload logo'}
          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUpload('logo')} disabled={uploading === 'logo'} />
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '18px', margin: '8px 0 18px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
          <input type="checkbox" checked={form.deliveryAvailable} onChange={update('deliveryAvailable')} /> Offers delivery
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
          <input type="checkbox" checked={form.pickupAvailable} onChange={update('pickupAvailable')} /> Offers pickup
        </label>
      </div>

      <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '11px 22px' }} disabled={saving}>
        <Check size={16} /> {saving ? 'Saving…' : 'Save Changes'}
      </button>
    </form>
  );
}

/* ---------------- Enquiries Tab ---------------- */
function EnquiriesTab({ enquiries, onRespond, vendorSlug }) {
  const { showToast } = useGarden();
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);

  const sendReply = async (enquiry) => {
    if (!replyText.trim()) return;
    setBusy(true);
    try {
      await api.respondToEnquiry(enquiry.id, { vendor_response: replyText.trim(), status: 'responded' });
      showToast('Reply sent ✉️', 'Your response is saved to the enquiry.');
      setReplyTo(null);
      setReplyText('');
      onRespond();
    } catch (err) {
      showToast('Could not send reply', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
          {enquiries.length} customer message{enquiries.length === 1 ? '' : 's'}
        </p>
        <button onClick={onRespond} className="btn btn-secondary btn-sm" style={{ padding: '9px 15px' }}>
          Refresh
        </button>
      </div>

      {enquiries.length === 0 && (
        <div className="card-base" style={{ padding: '46px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
          No enquiries yet. Messages customers send from your storefront appear here.
        </div>
      )}

      {enquiries.map(enq => (
        <div key={enq.id} className="card-base" style={{ padding: '16px 18px', marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-forest)' }}>
                {enq.customer_name || 'Customer'}
                {enq.customer_phone ? <span style={{ fontWeight: 400, color: 'var(--color-charcoal-muted)' }}> · {enq.customer_phone}</span> : null}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)' }}>
                {new Date(enq.created_at).toLocaleString('en-IN')}
              </div>
            </div>
            <span style={{
              fontSize: '0.7rem', fontWeight: 700, padding: '4px 10px', borderRadius: 'var(--radius-full)',
              background: enq.status === 'new' ? 'rgba(212,163,115,0.18)' : 'rgba(46,125,50,0.12)',
              color: enq.status === 'new' ? '#8C561B' : '#2E7D32',
              textTransform: 'capitalize',
            }}>
              {enq.status}
            </span>
          </div>

          <p style={{ fontSize: '0.88rem', color: 'var(--color-charcoal)', margin: '10px 0', lineHeight: 1.55 }}>
            “{enq.message}”
          </p>

          {enq.vendor_response ? (
            <div style={{ background: 'var(--color-forest-pale)', padding: '9px 12px', borderRadius: 8, fontSize: '0.82rem', color: 'var(--color-forest)' }}>
              <strong>Your reply:</strong> {enq.vendor_response}
            </div>
          ) : replyTo === enq.id ? (
            <div>
              <textarea
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                placeholder="Write your response…"
                style={{ width: '100%', minHeight: 70, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--color-border)', fontSize: '0.84rem', resize: 'vertical', boxSizing: 'border-box', marginBottom: 8 }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary btn-sm" onClick={() => sendReply(enq)} disabled={busy || !replyText.trim()}>
                  {busy ? 'Sending…' : 'Send Reply'}
                </button>
                <button className="btn btn-secondary btn-sm" onClick={() => { setReplyTo(null); setReplyText(''); }}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={() => setReplyTo(enq.id)}>
              Respond
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Reviews (vendor console) ---------------- */
function ReviewsSection({ vendorSlug }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.getVendorReviews(vendorSlug)
      .then(list => { if (!cancelled) setReviews(list || []); })
      .catch(err => { if (!cancelled) setError(err.message || 'Could not load reviews.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [vendorSlug]);

  const avg = reviews.length
    ? (reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
    : null;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 16 }}>
        <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', color: 'var(--color-forest)' }}>
          {avg ?? '—'}
        </span>
        <span style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)' }}>
          {reviews.length} customer review{reviews.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading && <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading reviews…</p>}
      {error && <p style={{ color: '#C62828', fontSize: '0.86rem' }}>{error}</p>}
      {!loading && !error && reviews.length === 0 && (
        <div className="card-base" style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-charcoal-muted)', fontSize: '0.88rem' }}>
          No reviews yet. They'll appear here as customers rate your store.
        </div>
      )}

      {reviews.map(r => (
        <div key={r.id} className="card-base" style={{ padding: '14px 18px', marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 3, marginBottom: 4 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <Star key={n} size={13} fill={n <= r.rating ? '#D4A373' : 'none'} color="#D4A373" />
            ))}
            <span style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginLeft: 8 }}>
              {r.customer_name || 'Customer'} · {new Date(r.created_at).toLocaleDateString('en-IN')}
            </span>
          </div>
          {r.comment && <p style={{ fontSize: '0.88rem', margin: 0, color: 'var(--color-charcoal)' }}>{r.comment}</p>}
        </div>
      ))}
    </div>
  );
}


// -------------------------------------------------------------------------
// Show Your Work — curate what customers see on this store's public page.
// Reuses the existing storefront architecture (vendor profile fields +
// vendor_installers staff); no second showcase system.
// -------------------------------------------------------------------------
function ShowYourWork({ vendor, onVendorUpdate, vendorSlug, showToast, bump }) {
  const [tagline, setTagline] = useState(vendor.tagline || '');
  const [description, setDescription] = useState(vendor.description || '');
  const [coverImage, setCoverImage] = useState(vendor.coverImage || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await api.uploadVendorImage(file, 'cover');
      setCoverImage(url);
    } catch (err) {
      showToast('Upload failed', err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateVendorProfile(vendor.id, {
        tagline,
        description,
        coverImage,
      });
      onVendorUpdate(updated);
      showToast('Showcase updated ✅', 'Customers will see this on your storefront.');
      bump();
    } catch (err) {
      showToast('Could not save', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: '18px', maxWidth: 760 }}>
      <div style={{
        padding: '13px 18px', borderRadius: 'var(--radius-md)',
        background: 'var(--color-forest-pale)', fontSize: '0.85rem', color: 'var(--color-forest)',
      }}>
        Everything here is what customers see on your public storefront. Keep it fresh — it is your shop window.
      </div>

      <form onSubmit={save} className="card-base" style={{ padding: '22px 24px' }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)', margin: '0 0 14px' }}>
          Storefront story
        </h3>

        <label style={formLabel}>Tagline (one line under your store name)</label>
        <input style={formInput} value={tagline} onChange={e => setTagline(e.target.value)} placeholder="e.g. Rare begonias & balcony makeovers since 2014" maxLength={120} />

        <label style={{ ...formLabel, marginTop: 14 }}>Your work & story</label>
        <textarea style={{ ...formInput, resize: 'vertical', minHeight: 110 }} value={description} onChange={e => setDescription(e.target.value)} placeholder="Tell customers what you grow, your specialties, and what makes your store worth a visit." maxLength={800} />

        <label style={{ ...formLabel, marginTop: 14 }}>Cover photo</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {coverImage
            ? <img src={api.assetUrl(coverImage)} alt="" style={{ width: 120, height: 68, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--color-border)' }} />
            : <div style={{ width: 120, height: 68, borderRadius: 10, background: 'var(--color-sage-light)' }} />}
          <label className="btn btn-secondary btn-sm" style={{ cursor: uploading ? 'wait' : 'pointer' }}>
            <Upload size={13} /> {uploading ? 'Uploading…' : 'Upload photo'}
            <input type="file" accept="image/*" hidden disabled={uploading} onChange={handleUpload} />
          </label>
          {coverImage && (
            <button type="button" onClick={() => setCoverImage('')} style={{ background: 'none', border: 'none', color: '#C62828', fontSize: '0.8rem', cursor: 'pointer' }}>
              Remove
            </button>
          )}
        </div>

        <button type="submit" disabled={saving || uploading} className="btn btn-primary" style={{ marginTop: 18 }}>
          {saving ? 'Saving…' : 'Save showcase'}
        </button>
      </form>

      {/* Service team shown on the storefront — the existing installers CRUD */}
      <div className="card-base" style={{ padding: '22px 24px' }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)', margin: '0 0 6px' }}>
          Your people on the storefront
        </h3>
        <p style={{ fontSize: '0.83rem', color: 'var(--color-charcoal-muted)', margin: '0 0 12px' }}>
          The gardeners and installers customers see and book on your store page.
        </p>
        <InstallersSection vendorSlug={vendorSlug} showToast={showToast} />
      </div>

      <div style={{ textAlign: 'center' }}>
        <a
          href={`#/vendors/${vendorSlug}`}
          style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-forest)', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Eye size={14} /> Preview your storefront
        </a>
      </div>
    </div>
  );
}

const formLabel = {
  display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-forest)', margin: '0 0 6px',
};
const formInput = {
  width: '100%', padding: '10px 12px', borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border)', fontSize: '0.88rem', background: '#fbfcfa',
  outline: 'none', boxSizing: 'border-box',
};
