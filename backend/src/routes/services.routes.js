// =====================================================================
// Vendor Services routes — /api/services
//
// The services layer for the marketplace: vendors enable services from
// a catalog, customers book them, vendors manage the booking lifecycle,
// completed bookings get reports + reviews.
//
// Route groups:
//   GET  /catalog                     — the NIVA service catalog (for vendor forms)
//   GET  /vendor/:slug                — public: a vendor's enabled services
//   GET  /vendor/:slug/reviews        — public: that vendor's service reviews
//   *    /my                          — vendor-only management (CRUD, areas,
//                                       bookings, status transitions, reports)
//   POST /bookings                    — customer books a service (all §15 rules)
//   GET  /mine                        — customer's own bookings
//   PATCH /bookings/:id/cancel        — customer cancels
//   POST /bookings/:id/review         — customer reviews a completed booking
//
// Business rules (§15) are enforced server-side: service enabled, service
// area match, availability window, per-day cap (double-booking guard),
// server-side pricing, lifecycle transition validation, review-only-after-
// completion, and niva_care source flagging.
// =====================================================================
import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { bookingLimiter, reviewLimiter } from '../middleware/rateLimit.js';
import { resolveLocation, servicesServiceable, areaMatches } from '../location/coverage.js';

const router = Router();
const vnd = [requireAuth, requireRole('vendor')];

// ---------------------------------------------------------------------------
// The NIVA service catalog — canonical keys vendors pick from during
// onboarding and in the dashboard. Public metadata only; vendor pricing,
// duration etc. live in vendor_services rows.
// ---------------------------------------------------------------------------
export const SERVICE_CATALOG = [
  { key: 'plant_care_visit',   name: 'Plant Care Visit',         emoji: '🌿',   defaultDuration: '60 min' },
  { key: 'repotting_refresh',  name: 'Repotting & Soil Refresh', emoji: '🪴',   defaultDuration: '30–45 min' },
  { key: 'pruning_grooming',   name: 'Pruning & Plant Grooming', emoji: '✂️',   defaultDuration: '45 min' },
  { key: 'pest_control',       name: 'Pest Control',             emoji: '🐞',   defaultDuration: '45 min' },
  { key: 'balcony_setup',      name: 'Balcony Garden Setup',     emoji: '🌱',   defaultDuration: '60–90 min' },
  { key: 'terrace_setup',      name: 'Terrace Garden Setup',     emoji: '🏡',   defaultDuration: '2–3 hours' },
  { key: 'garden_maintenance', name: 'Garden Maintenance',       emoji: '🧑‍🌾', defaultDuration: '90 min' },
  { key: 'plant_consultation', name: 'Plant Consultation',       emoji: '💬',   defaultDuration: '30 min' },
  { key: 'pot_installation',   name: 'Pot/Planter Installation', emoji: '🪟',   defaultDuration: '45 min' },
  { key: 'holiday_plant_care', name: 'Holiday Plant Care',       emoji: '✈️',   defaultDuration: '60 min' },
];

// Booking lifecycle (§6). Which statuses each status may move to.
const NEXT_BOOKING_STATUS = {
  requested:   ['accepted', 'rejected', 'cancelled', 'rescheduled'],
  accepted:    ['scheduled', 'rejected', 'cancelled', 'rescheduled'],
  scheduled:   ['on_the_way', 'rejected', 'cancelled', 'rescheduled'],
  on_the_way:  ['in_progress', 'cancelled', 'rescheduled'],
  in_progress: ['completed', 'cancelled'],
  completed:   [],           // vendor cannot modify a completed booking (§15)
  rejected:    [],
  cancelled:   [],
  rescheduled: ['accepted', 'scheduled', 'rejected', 'cancelled'],
};

// A customer may cancel a booking themselves until the provider is on the way.
// After that the visit is already committed (and may be under way), so only the
// vendor can stop it — the vendor's own map still allows cancelling there.
const CUSTOMER_CANCELLABLE = ['requested', 'accepted', 'scheduled', 'rescheduled'];

const SLOT_LABELS = [
  '09:00 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '02:00 PM',
  '03:00 PM', '04:00 PM', '05:00 PM',
];

// Strict calendar-date check: the regex alone accepts 2026-13-99, which then
// reaches Postgres as an invalid date and surfaced as a 500.
function isCalendarDate(value) {
  const s = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Human-readable notes for recorded booking events (mirrored by the migration
// that backfills history for pre-existing bookings).
const BOOKING_EVENT_NOTES = {
  requested: 'Booking request submitted',
  accepted: 'Vendor confirmed the booking',
  scheduled: 'Appointment scheduled',
  on_the_way: 'Service provider on the way',
  in_progress: 'Service in progress',
  completed: 'Service completed',
  rejected: 'Booking rejected by the vendor',
  cancelled: 'Booking cancelled',
  rescheduled: 'Appointment rescheduled',
};

const mapServiceRow = (r) => ({
  id: r.id, vendorId: r.vendor_id, serviceKey: r.service_key,
  name: r.name, description: r.description, emoji: r.emoji,
  priceType: r.price_type, price: Number(r.price), durationLabel: r.duration_label,
  serviceType: r.service_type, isActive: r.is_active,
  maxBookingsPerDay: r.max_bookings_per_day, imageUrl: r.image_url,
  rating: Number(r.rating), reviewsCount: r.reviews_count,
  vendorName: r.business_name, vendorSlug: r.slug,
  vendorArea: r.area, vendorCity: r.city,
});

const mapBookingRow = (r, { includeReport = false } = {}) => {
  const base = {
    id: r.id, vendorId: r.vendor_id, serviceId: r.service_id,
    customerId: r.customer_id,
    vendorName: r.business_name, vendorSlug: r.slug,
    serviceName: r.service_name, serviceEmoji: r.service_emoji,
    serviceType: r.service_type, durationLabel: r.duration_label,
    scheduledDate: r.scheduled_date, scheduledSlot: r.scheduled_slot,
    addressId: r.address_id, addressText: r.address_text, areaLabel: r.area_label,
    status: r.status, basePrice: Number(r.base_price),
    extraCharges: Number(r.extra_charges), travelFee: Number(r.travel_fee),
    totalPrice: Number(r.total_price), notes: r.customer_notes, photos: r.photos || [],
    source: r.source, customerName: r.customer_name, customerPhone: r.customer_phone,
    createdAt: r.created_at, updatedAt: r.updated_at, completedAt: r.completed_at,
    reviewed: r.reviewed,
    // The server's own transition map — the UI derives its actions from this
    // instead of duplicating (and drifting from) the lifecycle rules. The
    // transitions themselves are still re-validated on every write.
    allowedNext: NEXT_BOOKING_STATUS[r.status] || [],
    // Server-computed action eligibility for the CUSTOMER. `allowedNext` is the
    // vendor/admin map (it can cancel an on-the-way visit); the tracking page
    // must render its own cancel button from this flag instead.
    customerCanCancel: CUSTOMER_CANCELLABLE.includes(r.status),
  };
  if (includeReport) base.report = r.report || null;
  return base;
};

// Join helpers — every booking query needs the same joins for names/prices.
const BOOKING_SELECT = `
  select b.*,
         -- DATE columns otherwise arrive as server-local midnight ISO strings
         -- (IST midnight is the previous UTC day), which made clients slice the
         -- wrong calendar day. Send the booked calendar date as YYYY-MM-DD.
         to_char(b.scheduled_date, 'YYYY-MM-DD') as scheduled_date,
         v.business_name, v.slug,
         s.name as service_name, s.emoji as service_emoji,
         s.service_type, s.duration_label,
         u.full_name as customer_name, u.phone as customer_phone,
         exists (select 1 from service_reviews sr where sr.booking_id = b.id) as reviewed
  from vendor_service_bookings b
  join vendors v on v.id = b.vendor_id
  join vendor_services s on s.id = b.service_id
  join users u on u.id = b.customer_id`;

// A reschedule must move the appointment to a real, free slot: a status change
// alone would tell the customer the visit moved while the old date stayed on
// screen. Runs inside the vendor transaction and excludes the booking itself.
async function rescheduleSlotError(client, booking, date, slot) {
  if (!date || !isCalendarDate(date)) {
    return { status: 400, error: 'A valid new scheduledDate (YYYY-MM-DD) is required to reschedule.' };
  }
  if (String(date) < new Date().toISOString().slice(0, 10)) {
    return { status: 400, error: 'Cannot reschedule to a date in the past.' };
  }
  if (!slot || !SLOT_LABELS.includes(String(slot))) {
    return { status: 400, error: `scheduledSlot must be one of: ${SLOT_LABELS.join(', ')}` };
  }
  const { rows: clash } = await client.query(
    `select 1 from vendor_service_bookings
      where service_id = $1 and scheduled_date = $2 and scheduled_slot = $3
        and status not in ('cancelled', 'rejected') and id <> $4
      limit 1`,
    [booking.service_id, date, slot, booking.id],
  );
  if (clash[0]) return { status: 409, error: 'That slot is already booked. Pick another time.' };

  const { rows: svc } = await client.query(
    'select max_bookings_per_day from vendor_services where id = $1',
    [booking.service_id],
  );
  const { rows: dayCount } = await client.query(
    `select count(*)::int as n from vendor_service_bookings
      where service_id = $1 and scheduled_date = $2
        and status not in ('cancelled', 'rejected') and id <> $3`,
    [booking.service_id, date, booking.id],
  );
  if (svc[0] && dayCount[0].n >= svc[0].max_bookings_per_day) {
    return { status: 409, error: 'The vendor is fully booked that day. Pick another date.' };
  }
  return null;
}

async function getVendorByUserId(userId) {
  const { rows } = await pool.query('select * from vendors where user_id = $1', [userId]);
  return rows[0] || null;
}

// Recompute the vendor's cached service badge tags (§2) from enabled services.
async function refreshServiceTags(vendorId) {
  await pool.query(
    `update vendors set service_tags = coalesce((
       select array_agg(distinct name order by name)
       from vendor_services where vendor_id = $1 and is_active
     ), '{}') where id = $1`,
    [vendorId],
  );
}

// ===========================================================================
// PUBLIC
// ===========================================================================

// GET /api/services/catalog — catalog for vendor onboarding/dashboard forms.
router.get('/catalog', ah(async (req, res) => {
  res.json(SERVICE_CATALOG);
}));

// GET /api/services — public marketplace catalog: every active service from
// every approved vendor, cheapest first. This is what the customer-facing
// Services page and the Explore page render, so the prices a customer sees
// are the same rows the booking endpoint prices against server-side. We also
// return each vendor's service areas so the booking modal can show a service
// to a customer whose society is actually covered.
router.get('/', ah(async (req, res) => {
  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });

  const { rows } = await pool.query(
    `select s.id, s.vendor_id, s.service_key, s.name, s.description, s.emoji,
            s.price_type, s.price, s.duration_label, s.service_type,
            s.max_bookings_per_day, s.image_url, s.rating, s.reviews_count,
            v.business_name, v.slug, v.area, v.city,
            coalesce(
              (select json_agg(a.area_label order by a.area_label)
               from service_areas a where a.vendor_id = v.id),
              '[]'
            ) as area_labels
     from vendor_services s
     join vendors v on v.id = s.vendor_id
     where s.is_active and v.verification_status = 'approved'
     order by s.price asc`,
  );
  const services = rows.map((r) => ({
    ...mapServiceRow(r),
    areas: r.area_labels || [],
  }));

  // Home visits are only bookable where the vendor actually travels. Online
  // consultations and store services do not depend on the customer locality.
  if (!location.provided) return res.json(services);
  res.json(services.filter(
    (s) => s.serviceType !== 'home_visit' || servicesServiceable(s.areas, location),
  ));
}));

// GET /api/services/coverage — the areas we can actually serve right now.
// Derived from service_areas joined to approved vendors, so it can never
// claim coverage that no vendor provides. The client uses this to decide
// whether a customer's society is served — and to offer the waitlist when
// it is not.
router.get('/coverage', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select a.area_label as label,
            count(distinct a.vendor_id)::int as vendors,
            count(distinct s.id)::int as services
       from service_areas a
       join vendors v on v.id = a.vendor_id and v.verification_status = 'approved'
       left join vendor_services s on s.vendor_id = a.vendor_id and s.is_active
      group by a.area_label
      order by a.area_label asc`,
  );
  const { rows: cityRows } = await pool.query(
    `select distinct v.city
       from service_areas a
       join vendors v on v.id = a.vendor_id and v.verification_status = 'approved'
      where v.city is not null
      order by v.city asc`,
  );
  // Totals across the whole service catalog (a vendor may serve several
  // areas, so these must not be summed from the per-area rows above).
  const { rows: totals } = await pool.query(
    `select count(distinct s.id)::int as services, count(distinct v.id)::int as vendors
       from vendor_services s
       join vendors v on v.id = s.vendor_id
      where s.is_active and v.verification_status = 'approved'`,
  );
  res.json({
    areas: rows.map((r) => ({ label: r.label, vendors: r.vendors, services: r.services })),
    cities: cityRows.map((r) => r.city),
    serviceCount: totals[0]?.services || 0,
    vendorCount: totals[0]?.vendors || 0,
  });
}));

// GET /api/services/vendor/:slug — a vendor's publicly visible services.
router.get('/vendor/:slug', ah(async (req, res) => {
  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });

  const { rows } = await pool.query(
    `select s.*, v.business_name, v.slug, v.area, v.city,
            coalesce((select json_agg(a.area_label order by a.area_label)
                      from service_areas a where a.vendor_id = v.id), '[]') as area_labels
     from vendor_services s
     join vendors v on v.id = s.vendor_id
     where v.slug = $1 and s.is_active and v.verification_status = 'approved'
     order by s.price asc`,
    [req.params.slug],
  );
  const services = rows.map((r) => ({ ...mapServiceRow(r), areas: r.area_labels || [] }));
  if (!location.provided) return res.json(services);
  res.json(services.filter(
    (s) => s.serviceType !== 'home_visit' || servicesServiceable(s.areas, location),
  ));
}));

// GET /api/services/vendor/:slug/reviews — service reviews (separate from products).
router.get('/vendor/:slug/reviews', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select r.id, r.overall_rating, r.quality_rating, r.professionalism_rating,
            r.punctuality_rating, r.comment, r.photos, r.created_at,
            s.name as service_name, u.full_name as author
     from service_reviews r
     join vendors v on v.id = r.vendor_id
     left join vendor_services s on s.id = r.service_id
     join users u on u.id = r.customer_id
     where v.slug = $1 and v.verification_status = 'approved'
     order by r.created_at desc
     limit 50`,
    [req.params.slug],
  );
  res.json(rows.map((r) => ({
    id: r.id,
    overallRating: r.overall_rating,
    qualityRating: r.quality_rating,
    professionalismRating: r.professionalism_rating,
    punctualityRating: r.punctuality_rating,
    comment: r.comment, photos: r.photos || [],
    serviceName: r.service_name, author: r.author,
    createdAt: r.created_at,
  })));
}));

// ===========================================================================
// VENDOR — service catalog CRUD
// ===========================================================================

// GET /api/services/my — own services (any status) + areas.
router.get('/my', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const { rows } = await pool.query(
    'select * from vendor_services where vendor_id = $1 order by created_at', [vendor.id],
  );
  const areas = await pool.query(
    'select * from service_areas where vendor_id = $1 order by area_label', [vendor.id],
  );
  res.json({
    services: rows.map(mapServiceRow),
    areas: areas.rows.map((a) => ({
      id: a.id, areaLabel: a.area_label, city: a.city, travelFee: Number(a.travel_fee),
    })),
  });
}));

// POST /api/services/my — enable a service from the catalog (or update existing).
router.post('/my', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const b = req.body || {};
  const cat = SERVICE_CATALOG.find((s) => s.key === b.serviceKey);
  if (!cat) return res.status(400).json({ error: 'Unknown serviceKey — pick one from /api/services/catalog.' });

  const price = Number(b.price);
  if (!Number.isFinite(price) || price < 0) {
    return res.status(400).json({ error: 'A valid price is required.' });
  }
  if (b.serviceType && !['home_visit', 'online', 'store'].includes(b.serviceType)) {
    return res.status(400).json({ error: 'serviceType must be home_visit, online or store.' });
  }
  if (b.priceType && !['fixed', 'starting'].includes(b.priceType)) {
    return res.status(400).json({ error: 'priceType must be fixed or starting.' });
  }

  const { rows } = await pool.query(
    `insert into vendor_services
       (vendor_id, service_key, name, description, emoji, price_type, price,
        duration_label, service_type, max_bookings_per_day, image_url, is_active)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     on conflict (vendor_id, service_key) do update set
       name = excluded.name, description = excluded.description,
       emoji = excluded.emoji, price_type = excluded.price_type, price = excluded.price,
       duration_label = excluded.duration_label, service_type = excluded.service_type,
       max_bookings_per_day = excluded.max_bookings_per_day,
       image_url = excluded.image_url, is_active = excluded.is_active,
       updated_at = now()
     returning *`,
    [
      vendor.id, cat.key, b.name || cat.name, b.description || null,
      b.emoji || cat.emoji, b.priceType || 'fixed', price,
      b.durationLabel || cat.defaultDuration, b.serviceType || 'home_visit',
      Math.max(1, parseInt(b.maxBookingsPerDay, 10) || 4),
      b.imageUrl || null, b.isActive !== false,
    ],
  );

  await refreshServiceTags(vendor.id);
  res.status(201).json(mapServiceRow(rows[0]));
}));

// PATCH /api/services/my/:id — edit price/duration/description/availability/etc.
router.patch('/my/:id', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const fields = {
    name: 'name', description: 'description', emoji: 'emoji',
    priceType: 'price_type', price: 'price', durationLabel: 'duration_label',
    serviceType: 'service_type', isActive: 'is_active',
    maxBookingsPerDay: 'max_bookings_per_day', imageUrl: 'image_url',
  };
  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };

  const b = req.body || {};
  for (const [k, col] of Object.entries(fields)) {
    if (b[k] === undefined) continue;
    if (k === 'price' && (!Number.isFinite(Number(b.price)) || Number(b.price) < 0)) {
      return res.status(400).json({ error: 'Price must be a non-negative number.' });
    }
    if (k === 'serviceType' && !['home_visit', 'online', 'store'].includes(b.serviceType)) {
      return res.status(400).json({ error: 'serviceType must be home_visit, online or store.' });
    }
    if (k === 'priceType' && !['fixed', 'starting'].includes(b.priceType)) {
      return res.status(400).json({ error: 'priceType must be fixed or starting.' });
    }
    bind(col, k === 'price' ? Number(b.price) : b[k]);
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });

  params.push(vendor.id, req.params.id);
  const { rows } = await pool.query(
    `update vendor_services set ${sets.join(', ')}, updated_at = now()
     where vendor_id = $${params.length - 1} and id = $${params.length} returning *`,
    params,
  );
  if (!rows[0]) return res.status(404).json({ error: 'Service not found.' });

  await refreshServiceTags(vendor.id);
  res.json(mapServiceRow(rows[0]));
}));

// DELETE /api/services/my/:id — deactivate (soft) so historical bookings survive.
router.delete('/my/:id', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const { rows } = await pool.query(
    `update vendor_services set is_active = false, updated_at = now()
     where vendor_id = $1 and id = $2 returning *`,
    [vendor.id, req.params.id],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Service not found.' });
  await refreshServiceTags(vendor.id);
  res.json({ ok: true, service: mapServiceRow(rows[0]) });
}));

// ===========================================================================
// VENDOR — service areas
// ===========================================================================

router.post('/my/areas', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const label = (req.body?.areaLabel || '').trim();
  if (!label) return res.status(400).json({ error: 'areaLabel is required.' });
  const fee = Number(req.body?.travelFee ?? 0);
  if (!Number.isFinite(fee) || fee < 0) return res.status(400).json({ error: 'travelFee must be a non-negative number.' });

  const { rows } = await pool.query(
    `insert into service_areas (vendor_id, area_label, city, travel_fee)
     values ($1,$2,$3,$4)
     on conflict (vendor_id, area_label) do update set travel_fee = excluded.travel_fee
     returning *`,
    [vendor.id, label, req.body?.city || vendor.city, fee],
  );
  res.status(201).json({ id: rows[0].id, areaLabel: rows[0].area_label, city: rows[0].city, travelFee: Number(rows[0].travel_fee) });
}));

router.delete('/my/areas/:id', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });
  await pool.query('delete from service_areas where vendor_id = $1 and id = $2', [vendor.id, req.params.id]);
  res.json({ ok: true });
}));

// ===========================================================================
// VENDOR — booking management
// ===========================================================================

// GET /api/services/my/bookings?status=&date= — vendor's bookings.
router.get('/my/bookings', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const where = ['b.vendor_id = $1'];
  const params = [vendor.id];
  if (req.query.status) { params.push(req.query.status); where.push(`b.status = $${params.length}`); }
  if (req.query.date) { params.push(req.query.date); where.push(`b.scheduled_date = $${params.length}`); }

  const { rows } = await pool.query(
    `${BOOKING_SELECT} where ${where.join(' and ')}
     order by b.scheduled_date asc, b.scheduled_slot asc`,
    params,
  );
  res.json(rows.map((r) => mapBookingRow(r, { includeReport: true })));
}));

// PATCH /api/services/my/bookings/:id/status — lifecycle transitions.
router.patch('/my/bookings/:id/status', ...vnd, ah(async (req, res) => {
  const vendor = await getVendorByUserId(req.user.sub);
  if (!vendor) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const next = req.body?.status;
  if (!next || !(next in NEXT_BOOKING_STATUS)) {
    return res.status(400).json({ error: 'Unknown status.' });
  }

  const { rows } = await pool.query(
    `${BOOKING_SELECT} where b.id = $1 and b.vendor_id = $2`,
    [req.params.id, vendor.id],
  );
  const booking = rows[0];
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });

  // Completing requires the §8 report. Validated before opening the transaction
  // (it is pure input validation), but written below with the status change.
  let report = booking.report || null;
  if (next === 'completed') {
    report = req.body?.report;
    if (!report || typeof report !== 'object') {
      return res.status(400).json({ error: 'A completion report is required to mark a booking completed.' });
    }
  }

  const client = await pool.connect();
  let updated;
  let newNote = req.body?.note ? String(req.body.note).slice(0, 500) : BOOKING_EVENT_NOTES[next] || null;
  try {
    await client.query('BEGIN');

    // Re-read the status under a row lock: a double-clicked "Accept" or two tabs
    // must not both pass the transition check and append two identical events.
    const { rows: lockRows } = await client.query(
      'select status from vendor_service_bookings where id = $1 and vendor_id = $2 for update',
      [req.params.id, vendor.id],
    );
    if (!lockRows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Booking not found.' });
    }
    const current = lockRows[0].status;

    // §15: vendor cannot mark a booking completed before it is in progress,
    // and cannot modify a completed booking at all.
    if (!NEXT_BOOKING_STATUS[current].includes(next)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `Cannot move a ${current} booking to ${next}.` });
    }

    // Rescheduling means a NEW appointment, not a label: require and persist the
    // date + slot, and refuse a slot that is already taken or a full day.
    let rescheduleDate = null;
    let rescheduleSlot = null;
    if (next === 'rescheduled') {
      rescheduleDate = req.body?.scheduledDate;
      rescheduleSlot = req.body?.scheduledSlot;
      const slotError = await rescheduleSlotError(client, booking, rescheduleDate, rescheduleSlot);
      if (slotError) {
        await client.query('ROLLBACK');
        return res.status(slotError.status).json({ error: slotError.error });
      }
      newNote = `Appointment moved to ${rescheduleDate} at ${rescheduleSlot}`;
    }

    const sets = [`status = $1::booking_status`, `report = coalesce($2::jsonb, report)`];
    const params = [next, report ? JSON.stringify(report) : null];
    if (next === 'completed') sets.push('completed_at = now()');
    if (next === 'rescheduled') {
      params.push(rescheduleDate, rescheduleSlot);
      sets.push(`scheduled_date = $${params.length - 1}::date`, `scheduled_slot = $${params.length}`);
    }
    if (report && Number.isFinite(Number(report.extraCharges))) {
      params.push(Number(report.extraCharges));
      sets.push(`extra_charges = $${params.length}`);
    }
    params.push(req.params.id, current);
    const { rows: updatedRows } = await client.query(
      `update vendor_service_bookings set ${sets.join(', ')}
        where id = $${params.length - 1} and status = $${params.length} returning *`,
      params,
    );
    if (!updatedRows[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This booking changed while you were updating it. Refresh and try again.' });
    }
    updated = updatedRows[0];

    // Status change + its history row commit together: a transition the customer
    // can see in tracking always has a matching persisted event.
    await client.query(
      `insert into vendor_service_booking_events (booking_id, status, note, actor_role)
       values ($1, $2::booking_status, $3, 'vendor')`,
      [req.params.id, next, newNote],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const { rows: refreshed } = await pool.query(`${BOOKING_SELECT} where b.id = $1`, [req.params.id]);
  res.json(mapBookingRow(refreshed[0] || { ...booking, ...updated }, { includeReport: true }));
}));

// ===========================================================================
// CUSTOMER — booking flow
// ===========================================================================

// POST /api/services/bookings — book a vendor service (all rules enforced).
router.post('/bookings', requireAuth, bookingLimiter, ah(async (req, res) => {
  const b = req.body || {};

  const serviceId = b.serviceId;
  const { rows: svcRows } = await pool.query(
    `select s.*, v.business_name, v.slug, v.area, v.city, v.verification_status
     from vendor_services s join vendors v on v.id = s.vendor_id
     where s.id = $1`,
    [serviceId],
  );
  const svc = svcRows[0];

  // §15: service must exist, be active, vendor approved.
  if (!svc || !svc.is_active) return res.status(404).json({ error: 'Service not found or no longer offered.' });
  if (svc.verification_status !== 'approved') {
    return res.status(409).json({ error: 'This vendor is not currently approved for bookings.' });
  }

  const date = b.scheduledDate;
  const slot = b.scheduledSlot;
  if (!date || !isCalendarDate(date)) {
    return res.status(400).json({ error: 'A valid scheduledDate (YYYY-MM-DD) is required.' });
  }
  if (!slot || !SLOT_LABELS.includes(slot)) {
    return res.status(400).json({ error: `scheduledSlot must be one of: ${SLOT_LABELS.join(', ')}` });
  }
  const addressText = typeof b.addressText === 'string' ? b.addressText.trim() : '';
  if (!addressText) {
    return res.status(400).json({ error: 'addressText is required.' });
  }
  if (addressText.length > 500) {
    return res.status(400).json({ error: 'addressText is too long (max 500 characters).' });
  }
  if (String(date) < new Date().toISOString().slice(0, 10)) {
    return res.status(400).json({ error: 'Cannot book in the past.' });
  }

  // A saved address may only be attached when it belongs to the caller — an
  // address id is not a capability on someone else's address row.
  if (b.addressId) {
    const { rows: addressRows } = await pool.query(
      'select id from addresses where id = $1 and customer_id = $2',
      [b.addressId, req.user.sub],
    );
    if (!addressRows[0]) return res.status(404).json({ error: 'Address not found.' });
  }

  // §15: customer location must be inside the vendor's service area
  // (home visits only — online consultations have no travel area).
  // The selected location (societyId) is validated too, so a client cannot
  // book an out-of-area address by simply naming one of the vendor's covered
  // labels while its selected location is elsewhere.
  const location = await resolveLocation({
    societyId: b.societyId, city: b.city, area: b.area, pincode: b.pincode,
  });
  if (location.error) return res.status(400).json({ error: location.error });

  let travelFee = 0;
  const areaLabel = b.areaLabel ? String(b.areaLabel).trim() : null;
  if (svc.service_type === 'home_visit') {
    if (!areaLabel) {
      return res.status(400).json({ error: 'areaLabel is required for home-visit services.' });
    }
    const { rows: areaRows } = await pool.query(
      'select travel_fee from service_areas where vendor_id = $1 and lower(area_label) = lower($2)',
      [svc.vendor_id, areaLabel],
    );
    if (!areaRows[0]) {
      return res.status(409).json({ error: `This vendor does not serve ${areaLabel}. Pick a service the vendor offers in your area.` });
    }
    if (location.provided && !areaMatches(areaLabel, location)) {
      return res.status(409).json({
        code: 'OUT_OF_AREA',
        error: `This vendor doesn’t serve ${location.name || 'your selected location'}. Change your location or pick another service.`,
      });
    }
    travelFee = Number(areaRows[0].travel_fee || 0);
  }

  // §15: prevent double booking — same service, same day, same slot, any
  // non-cancelled booking blocks the slot.
  const { rows: clash } = await pool.query(
    `select 1 from vendor_service_bookings
     where service_id = $1 and scheduled_date = $2 and scheduled_slot = $3
       and status not in ('cancelled', 'rejected')
     limit 1`,
    [serviceId, date, slot],
  );
  if (clash[0]) {
    return res.status(409).json({ error: 'That slot has just been booked. Please pick another time.' });
  }

  // §15: per-day cap (availability) — count active bookings for that day.
  const { rows: dayCount } = await pool.query(
    `select count(*)::int as n from vendor_service_bookings
     where service_id = $1 and scheduled_date = $2 and status not in ('cancelled', 'rejected')`,
    [serviceId, date],
  );
  if (dayCount[0].n >= svc.max_bookings_per_day) {
    return res.status(409).json({ error: 'The vendor is fully booked that day. Try another date.' });
  }

  // §15: price validated server-side — never trust the client amount.
  const base = Number(svc.price);
  const total = base + travelFee;

  // The booking and its first history row are one atomic write: a booking must
  // never exist in the database without the request event that tracking reads.
  const client = await pool.connect();
  let bookingId;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `insert into vendor_service_bookings
         (vendor_id, service_id, customer_id, scheduled_date, scheduled_slot,
          address_id, address_text, area_label, base_price, travel_fee, total_price,
          customer_notes, photos, source)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       returning id`,
      [
        svc.vendor_id, serviceId, req.user.sub, date, slot,
        b.addressId || null, addressText, areaLabel,
        base, travelFee, total,
        b.notes ? String(b.notes).slice(0, 2000) : null,
        Array.isArray(b.photos) ? b.photos.slice(0, 6) : [],
        b.source === 'niva_care' ? 'niva_care' : 'direct',
      ],
    );
    bookingId = rows[0].id;

    // First history row: the request itself. Nothing else is recorded until the
    // vendor (or the customer) actually moves the booking on.
    await client.query(
      `insert into vendor_service_booking_events (booking_id, status, note, actor_role)
       values ($1, 'requested', $2, 'customer')`,
      [bookingId, BOOKING_EVENT_NOTES.requested],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const { rows: joined } = await pool.query(
    `${BOOKING_SELECT} where b.id = $1`, [bookingId],
  );
  res.status(201).json(mapBookingRow(joined[0]));
}));

// GET /api/services/mine — customer's own bookings (for My Orders → Services).
router.get('/mine', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    `${BOOKING_SELECT} where b.customer_id = $1 order by b.created_at desc`,
    [req.user.sub],
  );
  res.json(rows.map((r) => mapBookingRow(r, { includeReport: true })));
}));

// PATCH /api/services/bookings/:id/cancel — customer cancels own booking.
router.patch('/bookings/:id/cancel', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    `${BOOKING_SELECT} where b.id = $1 and b.customer_id = $2`,
    [req.params.id, req.user.sub],
  );
  const booking = rows[0];
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Lock + re-read: two clicks must not cancel twice and append two events.
    const { rows: lockRows } = await client.query(
      'select status from vendor_service_bookings where id = $1 and customer_id = $2 for update',
      [booking.id, req.user.sub],
    );
    if (!lockRows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Booking not found.' });
    }
    const current = lockRows[0].status;
    // Customer cancellation stops before the provider is on the way; after that
    // only the vendor can stop the visit (their transition map still allows it).
    if (!CUSTOMER_CANCELLABLE.includes(current)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `A ${current} booking can no longer be cancelled online. Contact the vendor or NIVA support.` });
    }
    const { rows: moved } = await client.query(
      `update vendor_service_bookings set status = 'cancelled'
        where id = $1 and status = $2 returning id`,
      [booking.id, current],
    );
    if (!moved[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This booking changed while you were cancelling it. Refresh and try again.' });
    }
    await client.query(
      `insert into vendor_service_booking_events (booking_id, status, note, actor_role)
       values ($1, 'cancelled', $2, 'customer')`,
      [booking.id, BOOKING_EVENT_NOTES.cancelled],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  res.json({ ok: true, status: 'cancelled' });
}));

// GET /api/services/bookings/:id — ONE booking for its tracking page, with the
// persisted status history. Owner (customer), the vendor who owns it, or admin.
router.get('/bookings/:id', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(`${BOOKING_SELECT} where b.id = $1`, [req.params.id]);
  const booking = rows[0];
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });

  let allowed = req.user.role === 'admin' || booking.customer_id === req.user.sub;
  if (!allowed) {
    const { rows: vRows } = await pool.query(
      'select id from vendors where id = $1 and user_id = $2',
      [booking.vendor_id, req.user.sub],
    );
    allowed = !!vRows[0];
  }
  if (!allowed) return res.status(403).json({ error: 'You do not have access to this booking.' });

  const { rows: events } = await pool.query(
    `select status, note, actor_role, occurred_at from vendor_service_booking_events
     where booking_id = $1 order by occurred_at, id`,
    [booking.id],
  );

  res.json({
    ...mapBookingRow(booking, { includeReport: true }),
    events: events.map((e) => ({
      status: e.status,
      note: e.note,
      actorRole: e.actor_role,
      occurredAt: e.occurred_at,
    })),
  });
}));

// POST /api/services/bookings/:id/review — review a completed booking (§9).
router.post('/bookings/:id/review', requireAuth, reviewLimiter, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select * from vendor_service_bookings where id = $1 and customer_id = $2`,
    [req.params.id, req.user.sub],
  );
  const booking = rows[0];

  // §15: cannot review a service that was never completed.
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.status !== 'completed') {
    return res.status(409).json({ error: 'You can review a service only after it is completed.' });
  }

  const overall = parseInt(req.body?.overallRating, 10);
  if (!(overall >= 1 && overall <= 5)) {
    return res.status(400).json({ error: 'overallRating (1–5) is required.' });
  }
  const clamp = (v) => {
    const n = parseInt(v, 10);
    return n >= 1 && n <= 5 ? n : null;
  };

  try {
    const { rows: reviewRows } = await pool.query(
      `insert into service_reviews
         (booking_id, vendor_id, customer_id, service_id,
          overall_rating, quality_rating, professionalism_rating, punctuality_rating,
          comment, photos)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       returning *`,
      [
        booking.id, booking.vendor_id, booking.customer_id, booking.service_id,
        overall, clamp(req.body?.qualityRating), clamp(req.body?.professionalismRating),
        clamp(req.body?.punctualityRating),
        req.body?.comment ? String(req.body.comment).slice(0, 2000) : null,
        Array.isArray(req.body?.photos) ? req.body.photos.slice(0, 6) : [],
      ],
    );

    // Fold the review into the service's aggregate rating.
    await pool.query(
      `update vendor_services set
         rating = coalesce((select round(avg(overall_rating)::numeric, 1) from service_reviews where service_id = $1),
                           rating),
         reviews_count = (select count(*) from service_reviews where service_id = $1)
       where id = $1`,
      [booking.service_id],
    );

    res.status(201).json({ id: reviewRows[0].id, ok: true });
  } catch (err) {
    if (String(err.message).includes('unique')) {
      return res.status(409).json({ error: 'You already reviewed this booking.' });
    }
    throw err;
  }
}));

// GET /api/services/bookings/:id/report — customer fetches the service report.
router.get('/bookings/:id/report', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select b.report, b.completed_at, b.status, s.name as service_name,
            v.business_name, b.total_price, b.extra_charges
     from vendor_service_bookings b
     join vendor_services s on s.id = b.service_id
     join vendors v on v.id = b.vendor_id
     where b.id = $1 and b.customer_id = $2`,
    [req.params.id, req.user.sub],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Booking not found.' });
  if (!rows[0].report) return res.status(404).json({ error: 'The vendor has not filed a report yet.' });
  res.json({
    report: rows[0].report,
    completedAt: rows[0].completed_at,
    serviceName: rows[0].service_name,
    vendorName: rows[0].business_name,
    totalPrice: Number(rows[0].total_price),
    extraCharges: Number(rows[0].extra_charges),
  });
}));

export default router;
