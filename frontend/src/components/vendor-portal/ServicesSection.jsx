// ServicesSection — the vendor dashboard's Services tab (§3/§7/§8).
//
// Sub-navigation:
//   • My Services      — enable catalog services, edit price/duration/type,
//                        set availability + daily cap, deactivate
//   • Service Bookings — accept/reject/reschedule/start/complete with the
//                        §8 completion report
//   • Service Areas    — where the vendor offers home visits (drives §15 area
//                        validation on every booking)
import React, { useState, useEffect, useCallback } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import { istDateKey, fmtServiceDate } from '../../lib/serviceDate';
import {
  Plus, Pencil, Trash2, X, Clock, MapPin, Wrench, Star, Calendar,
} from 'lucide-react';

const SERVICE_TYPE_LABEL = {
  home_visit: 'Home visit', online: 'Online', store: 'At store',
};

const STATUS_LABEL = {
  requested: 'Requested', accepted: 'Accepted', scheduled: 'Scheduled',
  on_the_way: 'On the Way', in_progress: 'In Progress', completed: 'Completed',
  rejected: 'Rejected', cancelled: 'Cancelled', rescheduled: 'Rescheduled',
};
const STATUS_TONE = {
  requested: { bg: '#fff7e6', color: '#92610a' },
  accepted: { bg: '#e8f4fd', color: '#0b5d8c' },
  scheduled: { bg: '#e8f4fd', color: '#0b5d8c' },
  on_the_way: { bg: '#eef8e8', color: '#3a6b1f' },
  in_progress: { bg: '#eef8e8', color: '#3a6b1f' },
  completed: { bg: '#eef8e8', color: '#2d6a4f' },
  rejected: { bg: '#fdecea', color: '#b3261e' },
  cancelled: { bg: '#fdecea', color: '#b3261e' },
  rescheduled: { bg: '#fff7e6', color: '#92610a' },
};

// Which vendor action each status exposes (§7).
const ACTIONS = {
  requested: [['accepted', 'Accept'], ['rejected', 'Reject']],
  accepted: [['scheduled', 'Schedule'], ['rejected', 'Reject']],
  scheduled: [['on_the_way', 'Start Visit'], ['rescheduled', 'Reschedule']],
  on_the_way: [['in_progress', 'Start Service']],
  in_progress: [['completed', 'Complete']],
  completed: [], rejected: [], cancelled: [], rescheduled: [['accepted', 'Re-accept']],
};

// The start slots the backend accepts (SLOT_LABELS in services.routes.js).
const BOOKING_SLOTS = [
  '09:00 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM',
  '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM',
];

const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border)', fontSize: '0.84rem', background: '#fff', boxSizing: 'border-box',
};
const labelStyle = { display: 'block', fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-charcoal)', marginBottom: 4 };

/* ================= My Services ================= */

function MyServices() {
  const { showToast } = useGarden();
  const [services, setServices] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [editing, setEditing] = useState(null);   // service being edited
  const [adding, setAdding] = useState(false);    // catalog picker open
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await vendorServicesApi.getMyServices();
      setServices(data.services);
    } catch (err) {
      setServices([]);
      showToast('Could not load services', err.message, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    load();
    vendorServicesApi.getServiceCatalog().then(setCatalog).catch(() => {});
  }, [load]);

  if (!services) return <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading services…</p>;

  const enabledKeys = new Set(services.filter((s) => s.isActive).map((s) => s.serviceKey));

  const enableService = async (catKey) => {
    setBusy(true);
    try {
      const cat = catalog.find((c) => c.key === catKey);
      await vendorServicesApi.upsertMyService({
        serviceKey: catKey,
        name: cat?.name,
        emoji: cat?.emoji,
        durationLabel: cat?.defaultDuration,
        price: 299, // sensible starter the vendor edits right after
        priceType: 'starting',
        description: '',
      });
      showToast('Service enabled 🧑‍🌾', `${cat?.name} is now live on your storefront.`);
      setAdding(false);
      await load();
    } catch (err) {
      showToast('Could not enable service', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (id, patch) => {
    setBusy(true);
    try {
      await vendorServicesApi.updateMyService(id, patch);
      setEditing(null);
      showToast('Service updated ✅', 'Your storefront reflects the change immediately.');
      await load();
    } catch (err) {
      showToast('Could not update', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (svc) => {
    setBusy(true);
    try {
      await vendorServicesApi.updateMyService(svc.id, { isActive: !svc.isActive });
      await load();
    } catch (err) {
      showToast('Could not change availability', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (svc) => {
    setBusy(true);
    try {
      await vendorServicesApi.deactivateMyService(svc.id);
      showToast('Service removed', `${svc.name} is no longer offered.`);
      await load();
    } catch (err) {
      showToast('Could not remove service', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <h3 style={{ fontFamily: 'var(--font-serif)', color: 'var(--color-forest)', margin: 0 }}>My Services</h3>
        <button className="btn btn-primary btn-sm" onClick={() => setAdding((a) => !a)} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <Plus size={14} /> Add Service
        </button>
      </div>

      {adding && (
        <div className="card-base" style={{ padding: '14px 16px', marginBottom: 14 }}>
          <strong style={{ fontSize: '0.84rem', color: 'var(--color-forest)' }}>Pick a service to offer</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, marginTop: 10 }}>
            {catalog.map((cat) => (
              <button
                key={cat.key}
                disabled={busy}
                onClick={() => enableService(cat.key)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px',
                  borderRadius: 10, border: '1px solid var(--color-border)', background: '#fff',
                  cursor: 'pointer', fontSize: '0.82rem', textAlign: 'left', opacity: busy ? 0.6 : 1,
                }}
              >
                <span style={{ fontSize: '18px' }}>{cat.emoji}</span>
                <span style={{ flex: 1 }}>
                  {cat.name}
                  {enabledKeys.has(cat.key) && <span style={{ display: 'block', fontSize: '0.66rem', color: '#2d6a4f' }}>already enabled — edits it</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {services.length === 0 ? (
        <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>
          You haven't enabled any services yet. Add one so customers can book you from your storefront.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {services.map((svc) => (
            <div key={svc.id} className="card-base" style={{ padding: '14px 16px', opacity: svc.isActive ? 1 : 0.6 }}>
              {editing === svc.id ? (
                <ServiceEditForm svc={svc} busy={busy} onCancel={() => setEditing(null)} onSave={(patch) => saveEdit(svc.id, patch)} />
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <span style={{ fontSize: '22px' }}>{svc.emoji}</span>
                      <div>
                        <strong style={{ color: 'var(--color-forest)' }}>{svc.name}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>
                          ₹{Number(svc.price).toLocaleString('en-IN')}{svc.priceType === 'starting' ? ' onwards' : ''} · {svc.durationLabel} · {SERVICE_TYPE_LABEL[svc.serviceType]} · max {svc.maxBookingsPerDay}/day
                        </div>
                        {svc.description && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: 3, maxWidth: 480 }}>{svc.description}</div>
                        )}
                        {svc.reviewsCount > 0 && (
                          <div style={{ fontSize: '0.74rem', color: 'var(--color-charcoal-muted)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Star size={11} fill="#D4A373" color="#D4A373" /> {svc.rating} ({svc.reviewsCount})
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                      <button
                        onClick={() => toggleActive(svc)}
                        disabled={busy}
                        className="btn btn-sm"
                        style={{
                          fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer',
                          background: svc.isActive ? '#eef8e8' : '#f0f0ec',
                          color: svc.isActive ? '#2d6a4f' : '#64766b',
                          border: '1px solid var(--color-border)', borderRadius: 999, padding: '4px 10px',
                        }}
                      >
                        {svc.isActive ? 'Available' : 'Unavailable'}
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => setEditing(svc.id)} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Pencil size={12} /> Edit
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => deactivate(svc)} title="Stop offering this service" style={{ display: 'flex', alignItems: 'center' }}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ServiceEditForm({ svc, busy, onCancel, onSave }) {
  const [form, setForm] = useState({
    price: String(svc.price), priceType: svc.priceType, durationLabel: svc.durationLabel,
    serviceType: svc.serviceType, description: svc.description || '',
    maxBookingsPerDay: String(svc.maxBookingsPerDay),
  });
  const upd = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div>
      <strong style={{ color: 'var(--color-forest)', fontSize: '0.9rem' }}>{svc.emoji} {svc.name}</strong>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '10px 0' }}>
        <div>
          <label style={labelStyle}>Price (₹)</label>
          <input style={inputStyle} type="number" min="0" value={form.price} onChange={upd('price')} />
        </div>
        <div>
          <label style={labelStyle}>Price type</label>
          <select style={inputStyle} value={form.priceType} onChange={upd('priceType')}>
            <option value="fixed">Fixed price</option>
            <option value="starting">Starting at</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>Duration label</label>
          <input style={inputStyle} value={form.durationLabel} onChange={upd('durationLabel')} placeholder="e.g. 45 min" />
        </div>
        <div>
          <label style={labelStyle}>Service type</label>
          <select style={inputStyle} value={form.serviceType} onChange={upd('serviceType')}>
            <option value="home_visit">Home visit</option>
            <option value="online">Online</option>
            <option value="store">At store</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>Max bookings per day</label>
          <input style={inputStyle} type="number" min="1" value={form.maxBookingsPerDay} onChange={upd('maxBookingsPerDay')} />
        </div>
      </div>
      <label style={labelStyle}>Description</label>
      <textarea
        style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }}
        value={form.description}
        onChange={upd('description')}
        placeholder="What exactly does this service include?"
      />
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
        <button className="btn btn-secondary btn-sm" onClick={onCancel} disabled={busy}>Cancel</button>
        <button
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => onSave({
            price: Number(form.price),
            priceType: form.priceType,
            durationLabel: form.durationLabel,
            serviceType: form.serviceType,
            description: form.description,
            maxBookingsPerDay: Number(form.maxBookingsPerDay),
          })}
        >
          {busy ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </div>
  );
}

/* ================= Service Bookings ================= */

function ServiceBookings() {
  const { showToast } = useGarden();
  const [bookings, setBookings] = useState(null);
  const [reportFor, setReportFor] = useState(null);
  const [rescheduleFor, setRescheduleFor] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setBookings(await vendorServicesApi.getMyVendorServiceBookings());
    } catch (err) {
      setBookings([]);
      showToast('Could not load bookings', err.message, 'error');
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  if (!bookings) return <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading bookings…</p>;

  const act = async (booking, status, extra) => {
    setBusyId(booking.id);
    try {
      await vendorServicesApi.setBookingStatus(booking.id, status, extra);
      const labels = {
        accepted: 'Booking accepted', scheduled: 'Visit scheduled', on_the_way: 'Marked on the way',
        in_progress: 'Service started', completed: 'Visit completed — report sent to the customer 🌿',
        rejected: 'Booking rejected', rescheduled: 'Booking rescheduled',
      };
      showToast(labels[status] || 'Updated', `${booking.serviceName} · ${booking.customerName}`);
      setReportFor(null);
      setRescheduleFor(null);
      await load();
    } catch (err) {
      showToast('Could not update booking', err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const today = istDateKey(Date.now());
  const todays = bookings.filter((b) => istDateKey(b.scheduledDate) === today && !['completed', 'cancelled', 'rejected'].includes(b.status));
  const upcoming = bookings.filter((b) => istDateKey(b.scheduledDate) > today && !['completed', 'cancelled', 'rejected'].includes(b.status));
  const needsAction = bookings.filter((b) => b.status === 'requested');

  const BookingRow = ({ b }) => (
    <div className="card-base" style={{ padding: '13px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: '0.9rem', color: 'var(--color-forest)' }}>{b.serviceEmoji} {b.serviceName}</strong>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)', marginTop: 2 }}>
            {b.customerName} · {b.areaLabel || b.addressText}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Calendar size={11} /> {fmtServiceDate(b.scheduledDate)}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Clock size={11} /> {b.scheduledSlot}</span>
            {b.source === 'niva_care' && (
              <span className="badge badge-forest" style={{ fontSize: '0.62rem' }}>NIVA Care</span>
            )}
          </div>
          {b.notes && (
            <div style={{ fontSize: '0.76rem', color: 'var(--color-charcoal)', background: 'rgba(24,58,42,0.05)', borderRadius: 8, padding: '6px 9px', marginTop: 6 }}>
              “{b.notes}”
            </div>
          )}
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className="badge" style={{ background: STATUS_TONE[b.status].bg, color: STATUS_TONE[b.status].color, fontSize: '0.68rem', fontWeight: 700 }}>
            {STATUS_LABEL[b.status]}
          </span>
          <div style={{ fontWeight: 700, fontFamily: 'var(--font-serif)', marginTop: 4 }}>₹{Number(b.totalPrice).toLocaleString('en-IN')}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        {(ACTIONS[b.status] || [])
          // The server's transition map is the authority; filtering keeps this
          // row from offering an action the API would reject.
          .filter(([status]) => (b.allowedNext || []).includes(status))
          .map(([status, label]) => (
            <button
              key={status}
              className={`btn ${status === 'rejected' ? 'btn-secondary' : 'btn-primary'} btn-sm`}
              disabled={busyId === b.id}
              onClick={() => {
                if (status === 'completed') setReportFor(b);
                else if (status === 'rescheduled') setRescheduleFor(b);
                else act(b, status);
              }}
              style={{ fontSize: '0.76rem' }}
            >
              {status === 'completed' ? 'Complete with Report' : label}
            </button>
          ))}
        {b.customerPhone && (
          <a className="btn btn-secondary btn-sm" href={`tel:${b.customerPhone}`} style={{ fontSize: '0.76rem', textDecoration: 'none' }}>
            Contact Customer
          </a>
        )}
      </div>

      {reportFor?.id === b.id && (
        <CompletionReportForm
          booking={b}
          busy={busyId === b.id}
          onCancel={() => setReportFor(null)}
          onSubmit={(report) => act(b, 'completed', { report })}
        />
      )}

      {rescheduleFor?.id === b.id && (
        <RescheduleForm
          booking={b}
          busy={busyId === b.id}
          onCancel={() => setRescheduleFor(null)}
          onSubmit={(scheduledDate, scheduledSlot) => act(b, 'rescheduled', { scheduledDate, scheduledSlot })}
        />
      )}
    </div>
  );

  return (
    <div>
      <h3 style={{ fontFamily: 'var(--font-serif)', color: 'var(--color-forest)', margin: '0 0 6px' }}>Service Bookings</h3>
      {needsAction.length > 0 && (
        <>
          <p style={{ fontSize: '0.8rem', color: '#92610a', fontWeight: 700, margin: '8px 0' }}>
            {needsAction.length} new booking {needsAction.length > 1 ? 'requests' : 'request'} waiting for your response
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            {needsAction.map((b) => <BookingRow key={b.id} b={b} />)}
          </div>
        </>
      )}

      <p style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-forest)', margin: '10px 0 8px' }}>Today's schedule</p>
      {todays.length === 0 ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', margin: '0 0 14px' }}>Nothing scheduled for today.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
          {todays.map((b) => <BookingRow key={b.id} b={b} />)}
        </div>
      )}

      <p style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-forest)', margin: '10px 0 8px' }}>Upcoming</p>
      {upcoming.length === 0 ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)', margin: 0 }}>No upcoming bookings.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {upcoming.map((b) => <BookingRow key={b.id} b={b} />)}
        </div>
      )}
    </div>
  );
}

// Rescheduling writes a NEW appointment (date + slot). The API rejects a
// reschedule without them, so the dashboard must collect them rather than
// flipping a label and leaving the old visit on the customer's screen.
function RescheduleForm({ booking, busy, onCancel, onSubmit }) {
  const [date, setDate] = useState(() => String(booking.scheduledDate || '').slice(0, 10));
  const [slot, setSlot] = useState(booking.scheduledSlot || BOOKING_SLOTS[0]);

  return (
    <div style={{ background: 'rgba(24,58,42,0.05)', borderRadius: 12, padding: '12px 14px', marginTop: 10 }}>
      <strong style={{ fontSize: '0.84rem', color: 'var(--color-forest)' }}>Move this appointment</strong>
      <p style={{ fontSize: '0.76rem', color: 'var(--color-charcoal-muted)', margin: '4px 0 10px' }}>
        The customer's tracking page shows the new date and time immediately, and the change is recorded in the
        booking history.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div>
          <label style={labelStyle}>New date</label>
          <input style={inputStyle} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>New start time</label>
          <select style={inputStyle} value={slot} onChange={(e) => setSlot(e.target.value)}>
            {BOOKING_SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button
          className="btn btn-primary btn-sm"
          disabled={busy || !date}
          onClick={() => onSubmit(date, slot)}
        >
          {busy ? 'Moving…' : 'Confirm new appointment'}
        </button>
        <button className="btn btn-secondary btn-sm" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function CompletionReportForm({ booking, busy, onCancel, onSubmit }) {
  const [form, setForm] = useState({
    status: 'healthy', plantsTreated: '', workPerformed: '',
    recommendedFollowUp: 'Next visit in 30 days', extraCharges: '0',
    beforePhoto: '', afterPhoto: '',
  });
  const upd = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div style={{ background: 'rgba(24,58,42,0.05)', borderRadius: 12, padding: '12px 14px', marginTop: 10 }}>
      <strong style={{ fontSize: '0.84rem', color: 'var(--color-forest)' }}>Completion report (§8) — sent to the customer</strong>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '10px 0' }}>
        <div>
          <label style={labelStyle}>Plants treated</label>
          <input style={inputStyle} type="number" min="0" value={form.plantsTreated} onChange={upd('plantsTreated')} placeholder="7" />
        </div>
        <div>
          <label style={labelStyle}>Garden status</label>
          <select style={inputStyle} value={form.status} onChange={upd('status')}>
            <option value="healthy">Healthy</option>
            <option value="improving">Improving</option>
            <option value="needs_attention">Needs attention</option>
          </select>
        </div>
      </div>
      <label style={labelStyle}>Work performed (one per line)</label>
      <textarea
        style={{ ...inputStyle, minHeight: 62, resize: 'vertical' }}
        value={form.workPerformed}
        onChange={upd('workPerformed')}
        placeholder={'Pruned 3 plants\nSoil aerated\nApplied organic pest treatment'}
      />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '10px 0' }}>
        <div>
          <label style={labelStyle}>Recommended follow-up</label>
          <input style={inputStyle} value={form.recommendedFollowUp} onChange={upd('recommendedFollowUp')} />
        </div>
        <div>
          <label style={labelStyle}>Additional charges (₹)</label>
          <input style={inputStyle} type="number" min="0" value={form.extraCharges} onChange={upd('extraCharges')} />
        </div>
        <div>
          <label style={labelStyle}>Before photo URL</label>
          <input style={inputStyle} value={form.beforePhoto} onChange={upd('beforePhoto')} placeholder="https://…" />
        </div>
        <div>
          <label style={labelStyle}>After photo URL</label>
          <input style={inputStyle} value={form.afterPhoto} onChange={upd('afterPhoto')} placeholder="https://…" />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary btn-sm" onClick={onCancel}>Cancel</button>
        <button
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => onSubmit({
            status: form.status,
            plantsTreated: form.plantsTreated === '' ? null : Number(form.plantsTreated),
            workPerformed: form.workPerformed.split('\n').map((s) => s.trim()).filter(Boolean),
            recommendedFollowUp: form.recommendedFollowUp,
            extraCharges: Number(form.extraCharges) || 0,
            beforePhoto: form.beforePhoto || null,
            afterPhoto: form.afterPhoto || null,
          })}
        >
          {busy ? 'Completing…' : 'Mark Complete & Send Report'}
        </button>
      </div>
    </div>
  );
}

/* ================= Service Areas ================= */

function ServiceAreas() {
  const { showToast } = useGarden();
  const [data, setData] = useState(null);
  const [newArea, setNewArea] = useState({ label: '', fee: '0' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await vendorServicesApi.getMyServices();
      setData(d.areas);
    } catch (err) {
      showToast('Could not load service areas', err.message, 'error');
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  if (!data) return <p style={{ color: 'var(--color-charcoal-muted)', fontSize: '0.86rem' }}>Loading…</p>;

  const add = async () => {
    if (!newArea.label.trim()) return;
    setBusy(true);
    try {
      await vendorServicesApi.addMyServiceArea({ areaLabel: newArea.label.trim(), travelFee: Number(newArea.fee) || 0 });
      setNewArea({ label: '', fee: '0' });
      showToast('Service area added 📍', 'Customers in this area can now book home visits.');
      await load();
    } catch (err) {
      showToast('Could not add area', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    setBusy(true);
    try {
      await vendorServicesApi.deleteMyServiceArea(id);
      await load();
    } catch (err) {
      showToast('Could not remove area', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 style={{ fontFamily: 'var(--font-serif)', color: 'var(--color-forest)', margin: '0 0 6px' }}>Service Areas</h3>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', marginTop: 0 }}>
        Home-visit bookings are only accepted from these areas (validated server-side on every booking).
      </p>

      <div style={{ display: 'flex', gap: 8, margin: '12px 0 16px', flexWrap: 'wrap' }}>
        <input
          style={{ ...inputStyle, flex: 2, minWidth: 160 }}
          placeholder="Area (e.g. Sector 62)"
          value={newArea.label}
          onChange={(e) => setNewArea((f) => ({ ...f, label: e.target.value }))}
        />
        <input
          style={{ ...inputStyle, flex: 1, minWidth: 110 }}
          placeholder="Travel fee ₹"
          type="number"
          min="0"
          value={newArea.fee}
          onChange={(e) => setNewArea((f) => ({ ...f, fee: e.target.value }))}
        />
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={add} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Plus size={13} /> Add
        </button>
      </div>

      {data.length === 0 ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--color-charcoal-muted)' }}>No service areas yet — add at least one to receive home-visit bookings.</p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {data.map((a) => (
            <span key={a.id} style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              background: 'rgba(24,58,42,0.07)', borderRadius: 999,
              padding: '6px 8px 6px 12px', fontSize: '0.8rem', fontWeight: 600,
            }}>
              <MapPin size={12} /> {a.areaLabel}
              {a.travelFee > 0 && <span style={{ color: 'var(--color-charcoal-muted)', fontWeight: 500 }}>+₹{a.travelFee}</span>}
              <button
                onClick={() => remove(a.id)}
                disabled={busy}
                aria-label={`Remove ${a.areaLabel}`}
                style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--color-charcoal-muted)' }}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Section root ================= */

const SUB_TABS = [
  { id: 'my-services', label: 'My Services' },
  { id: 'bookings', label: 'Service Bookings' },
  { id: 'areas', label: 'Service Areas' },
];

export default function ServicesSection() {
  const [sub, setSub] = useState('my-services');

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setSub(t.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
              padding: '8px 16px', borderRadius: 'var(--radius-full)', fontSize: '0.8rem', fontWeight: 700,
              border: sub === t.id ? '2px solid var(--color-forest)' : '1px solid var(--color-border)',
              background: sub === t.id ? 'rgba(24,58,42,0.08)' : '#fff',
              color: 'var(--color-forest)',
            }}
          >
            {t.id === 'bookings' && <Wrench size={13} />}
            {t.label}
          </button>
        ))}
      </div>

      {sub === 'my-services' && <MyServices />}
      {sub === 'bookings' && <ServiceBookings />}
      {sub === 'areas' && <ServiceAreas />}
    </div>
  );
}
