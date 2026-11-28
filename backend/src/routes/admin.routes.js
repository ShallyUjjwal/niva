import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
// Availability mapping + band rule are defined once in catalog/availability.js.
// The copy that used to live here was keyed by DB values while callers passed
// UI labels ("Out of Stock"), so an admin's out-of-stock action silently
// stored `in_stock`.
import { availabilityForQty, toDbAvailability } from '../catalog/availability.js';
import { UUID_RE } from '../catalog/listingIdentity.js';
import {
  findOpenOrders, loadArchiveImpact, plantSnapshot, safeReason,
} from '../catalog/plantLifecycle.js';
import { adminAction } from '../services/adminAudit.js';

const router = Router();

// Every /api/admin route requires an authenticated admin. `requireAuth` re-reads
// the role from the database on every request, so a demoted admin loses access
// immediately instead of keeping it for the life of their token.
router.use(requireAuth, requireRole('admin'));

// Longest archive reason accepted (matches the amount the audit trail stores).
const MAX_ARCHIVE_REASON = 280;

// Statuses the admin listing can be filtered by.
const PLANT_STATUS_FILTERS = ['active', 'archived', 'all'];

// -------------------------------------------------------------------------
// GET /api/admin/stats — platform-wide dashboard numbers
// -------------------------------------------------------------------------
router.get('/stats', ah(async (req, res) => {
  const { rows: userRows } = await pool.query(
    `select count(*)::int as n from users`
  );
  const { rows: roleRows } = await pool.query(
    `select role, count(*)::int as n from users group by role`
  );
  const { rows: vendorRows } = await pool.query(
    `select verification_status, count(*)::int as n from vendors group by verification_status`
  );
  const { rows: orderRows } = await pool.query(
    `select status, count(*)::int as n from orders group by status`
  );
  const { rows: totals } = await pool.query(
    `select coalesce(sum(total_amount),0)::float as revenue,
            count(*)::int as order_count
     from orders where payment_status = 'paid'`
 );
  // Archived listings are not part of what the marketplace offers, so the
  // catalogue number counts active listings only and the archived count is
  // reported next to it.
  const { rows: plantRows } = await pool.query(
    `select count(*) filter (where archived_at is null)::int as active,
            count(*) filter (where archived_at is not null)::int as archived
       from plants`
  );
  const { rows: enquiryRows } = await pool.query('select count(*)::int as n from enquiries');
  const { rows: reviewRows } = await pool.query('select count(*)::int as n from reviews');
  const { rows: cityRows } = await pool.query('select count(*)::int as n from cities');
  const { rows: societyRows } = await pool.query('select count(*)::int as n from societies');
  const { rows: pendingOrders } = await pool.query(
    "select count(*)::int as n from orders where status = 'pending'"
  );
  const { rows: waitlistRows } = await pool.query(
    `select count(*)::int as total,
            count(*) filter (where status = 'waiting')::int as waiting
       from waitlist_signups`
  );
  const { rows: recentOrders } = await pool.query(
    `select o.id, o.status, o.payment_status, o.total_amount, o.created_at,
            coalesce(u.full_name, u.email) as customer_name, v.business_name as vendor_name
     from orders o join users u on u.id = o.customer_id join vendors v on v.id = o.vendor_id
     order by o.created_at desc limit 6`
  );
  const { rows: recentVendors } = await pool.query(
    `select v.slug, v.business_name, v.city, v.verification_status, v.created_at
     from vendors v order by v.created_at desc limit 5`
  );

  const byRole = Object.fromEntries(roleRows.map(r => [r.role, r.n]));
  const byVendorStatus = Object.fromEntries(vendorRows.map(r => [r.verification_status, r.n]));
  const byOrderStatus = Object.fromEntries(orderRows.map(r => [r.status, r.n]));

  res.json({
    users: { total: userRows[0].n, customers: byRole.customer || 0, vendors: byRole.vendor || 0, admins: byRole.admin || 0 },
    vendors: byVendorStatus,
    orders: byOrderStatus,
    pendingOrders: pendingOrders[0].n,
    gmv: totals[0].revenue,
    paidOrders: totals[0].order_count,
    plants: plantRows[0].active,
    archivedPlants: plantRows[0].archived,
    enquiries: enquiryRows[0].n,
    reviews: reviewRows[0].n,
    cities: cityRows[0].n,
    societies: societyRows[0].n,
    waitlist: { total: waitlistRows[0].total, waiting: waitlistRows[0].waiting },
    recentOrders: recentOrders.map(o => ({
      id: o.id, status: o.status, paymentStatus: o.payment_status,
      totalAmount: Number(o.total_amount), createdAt: o.created_at,
      customerName: o.customer_name, vendorName: o.vendor_name,
    })),
    recentVendors: recentVendors.map(v => ({
      slug: v.slug, businessName: v.business_name, city: v.city,
      verificationStatus: v.verification_status, createdAt: v.created_at,
    })),
  });
}));

// -------------------------------------------------------------------------
// GET /api/admin/waitlist?status=&search= — demand captured outside the
// served areas, newest first. Without this the signups would be write-only.
// -------------------------------------------------------------------------
router.get('/waitlist', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) { params.push(req.query.status); where.push(`w.status = $${params.length}`); }
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(w.society ilike $${params.length} or w.name ilike $${params.length} or w.phone ilike $${params.length})`);
  }
  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select w.id, w.name, w.phone, w.email, w.society, w.city, w.sector, w.note,
            w.source, w.status, w.created_at,
            (select count(*)::int from waitlist_signups x
              where lower(x.society) = lower(w.society) and x.status = 'waiting') as society_waiting
       from waitlist_signups w
       ${whereSql}
      order by w.created_at desc limit 300`,
    params,
  );
  res.json(rows.map((w) => ({
    id: w.id, name: w.name, phone: w.phone, email: w.email,
    society: w.society, city: w.city, sector: w.sector, note: w.note,
    source: w.source, status: w.status, createdAt: w.created_at,
    societyWaiting: w.society_waiting,
  })));
}));

// -------------------------------------------------------------------------
// PATCH /api/admin/waitlist/:id — move a signup along its ops lifecycle
// -------------------------------------------------------------------------
router.patch('/waitlist/:id', adminAction('waitlist.status.change', 'waitlist_signup', async (req, client) => {
  const status = req.body?.status;
  if (!['waiting', 'contacted', 'converted', 'declined'].includes(status)) {
    return { abort: { status: 400, body: { error: 'status must be waiting, contacted, converted, or declined.' } } };
  }
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' } } };
  }
  const { rows: found } = await client.query(
    'select id, status from waitlist_signups where id = $1 for update',
    [req.params.id],
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Waitlist signup not found.' } } };

  const { rows } = await client.query(
    'update waitlist_signups set status = $1 where id = $2 returning id, status',
    [status, req.params.id],
  );
  return {
    entityId: rows[0].id,
    before: { status: found[0].status },
    after: { status: rows[0].status },
    body: { ok: true, id: rows[0].id, status: rows[0].status },
  };
}));

// -------------------------------------------------------------------------
// GET /api/admin/orders/:id — full order detail (admin-only), items included
// -------------------------------------------------------------------------
router.get('/orders/:id', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select o.*, u.full_name as customer_name, u.phone as customer_phone, u.email as customer_email,
            v.business_name
     from orders o
     join users u on u.id = o.customer_id
     join vendors v on v.id = o.vendor_id
     where o.id = $1`,
    [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Order not found.' });
  const o = rows[0];
  const { rows: items } = await pool.query(
    `select oi.*, pi.url as plant_image
     from order_items oi
     left join plant_images pi on pi.plant_id = oi.plant_id and pi.is_primary
     where oi.order_id = $1 order by oi.id`,
    [o.id]
  );
  res.json({
    id: o.id,
    customerName: o.customer_name, customerPhone: o.customer_phone, customerEmail: o.customer_email,
    vendorName: o.business_name,
    status: o.status, deliveryType: o.delivery_type, deliveryAddress: o.delivery_address,
    subtotal: Number(o.subtotal), totalAmount: Number(o.total_amount),
    paymentStatus: o.payment_status, paymentMethod: o.payment_method, paymentReference: o.payment_reference,
    createdAt: o.created_at, updatedAt: o.updated_at,
    items: items.map(i => ({
      plantName: i.plant_name_snapshot, unitPrice: Number(i.unit_price),
      quantity: i.quantity, subtotal: Number(i.subtotal), image: i.plant_image,
    })),
  });
}));

// -------------------------------------------------------------------------
// Admin plant management — GET (all incl. archived), POST (create),
// PATCH (edit), archive/restore (below). Nothing here hard-deletes a listing.
// -------------------------------------------------------------------------
router.get('/plants', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(p.name ilike $${params.length} or v.business_name ilike $${params.length})`);
  }
  if (req.query.vendor) { params.push(req.query.vendor); where.push(`v.slug = $${params.length}`); }

  // ?status=active|archived|all — management view keeps archived listings
  // visible (and restorable); the default is what the marketplace offers.
  const status = String(req.query.status || 'active').toLowerCase();
  if (!PLANT_STATUS_FILTERS.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${PLANT_STATUS_FILTERS.join(', ')}.` });
  }
  if (status === 'active') where.push('p.archived_at is null');
  if (status === 'archived') where.push('p.archived_at is not null');

  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select p.id, p.name, p.slug, p.price, p.quantity, p.availability, p.created_at,
            p.archived_at, p.archive_reason,
            p.description, p.light_requirement, p.watering_requirement, p.difficulty, p.size,
            c.name as category_name,
            v.slug as vendor_slug, v.business_name as vendor_name,
            (select pi.url from plant_images pi where pi.plant_id = p.id order by pi.is_primary desc, pi.sort_order limit 1) as image
     from plants p
     left join categories c on c.id = p.category_id
     join vendors v on v.id = p.vendor_id
     ${whereSql}
     order by p.created_at desc limit 300`,
    params
  );
  res.json(rows.map(p => ({
    id: p.id, name: p.name, slug: p.slug, price: Number(p.price),
    quantity: p.quantity, availability: p.availability, createdAt: p.created_at,
    category: p.category_name, vendorSlug: p.vendor_slug, vendorName: p.vendor_name,
    image: p.image,
    archivedAt: p.archived_at || null,
    archiveReason: p.archive_reason || null,
    description: p.description, light: p.light_requirement, water: p.watering_requirement,
    difficulty: p.difficulty, size: p.size,
  })));
}));

router.post('/plants', adminAction('plant.create', 'plant', async (req, client) => {
  const b = req.body || {};
  if (!b.name || !String(b.name).trim()) return { abort: { status: 400, body: { error: 'Name is required.' } } };
  const price = Number(b.price);
  if (!Number.isFinite(price) || price < 0) return { abort: { status: 400, body: { error: 'Price must be a non-negative number.' } } };
  if (!b.vendorId) return { abort: { status: 400, body: { error: 'A vendor is required — pick which store sells this plant.' } } };

  const { rows: vRows } = await client.query('select id from vendors where id = $1', [b.vendorId]);
  if (!vRows[0]) return { abort: { status: 400, body: { error: 'Vendor not found.' } } };

  const quantity = Math.max(0, Math.floor(Number(b.quantity) || 0));
  let categoryId = null;
  if (b.categoryId) {
    const { rows: cRows } = await client.query('select id from categories where id = $1', [b.categoryId]);
    categoryId = cRows[0]?.id || null;
  }
  const availability = b.availability ? toDbAvailability(b.availability, quantity) : availabilityForQty(quantity);
  const slug = `${String(b.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-5)}`;

  const { rows } = await client.query(
    `insert into plants (vendor_id, category_id, name, slug, description, price,
                         availability, quantity, light_requirement, watering_requirement,
                         difficulty, size, indoor_outdoor)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
    [vRows[0].id, categoryId, b.name.trim(), slug, b.description || null, price,
     availability, quantity, b.light || null, b.water || null,
     b.difficulty || null, b.size || null, b.indoorOutdoor || null]
  );
  const plantId = rows[0].id;
  if (b.image) {
    await client.query(
      'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,0,true)',
      [plantId, b.image]
    );
  }
  return {
    status: 201,
    entityId: plantId,
    after: plantSnapshot(rows[0]),
    detail: { images: b.image ? 1 : 0 },
    body: { ok: true, id: plantId },
  };
}));

router.patch('/plants/:id', adminAction('plant.update', 'plant', async (req, client) => {
  const b = req.body || {};
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' } } };
  }
  const { rows: found } = await client.query(
    'select * from plants where id = $1 for update',
    [req.params.id]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Plant not found.' } } };

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (b.name !== undefined && String(b.name).trim()) bind('name', String(b.name).trim());
  if (b.description !== undefined) bind('description', b.description);
  if (b.price !== undefined) {
    const price = Number(b.price);
    if (!Number.isFinite(price) || price < 0) return { abort: { status: 400, body: { error: 'Price must be a non-negative number.' } } };
    bind('price', price);
  }
  if (b.quantity !== undefined) {
    const qty = Math.max(0, Math.floor(Number(b.quantity) || 0));
    bind('quantity', qty);
    if (b.availability === undefined) bind('availability', availabilityForQty(qty));
  }
  // Accepts the UI label ("Out of Stock") or the enum; an unrecognised value
  // falls back to what the stock level implies, never to "in_stock".
  if (b.availability !== undefined) bind('availability', toDbAvailability(b.availability, b.quantity ?? 0));
  if (b.light !== undefined) bind('light_requirement', b.light);
  if (b.water !== undefined) bind('watering_requirement', b.water);
  if (b.difficulty !== undefined) bind('difficulty', b.difficulty);
  if (b.size !== undefined) bind('size', b.size);
  if (b.indoorOutdoor !== undefined) bind('indoor_outdoor', b.indoorOutdoor);
  if (b.categoryId !== undefined) {
    let categoryId = null;
    if (b.categoryId) {
      const { rows: cRows } = await client.query('select id from categories where id = $1', [b.categoryId]);
      categoryId = cRows[0]?.id || null;
    }
    bind('category_id', categoryId);
  }
  if (!sets.length && b.image === undefined) {
    return { abort: { status: 400, body: { error: 'No valid fields to update.' } } };
  }

  let updated = found[0];
  if (sets.length) {
    params.push(found[0].id);
    const { rows } = await client.query(
      `update plants set ${sets.join(', ')} where id = $${params.length} returning *`,
      params
    );
    updated = rows[0];
  }
  if (b.image !== undefined) {
    await client.query('delete from plant_images where plant_id = $1 and is_primary', [found[0].id]);
    if (b.image) {
      await client.query(
        'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,0,true)',
        [found[0].id, b.image]
      );
    }
  }

  const before = plantSnapshot(found[0]);
  const after = plantSnapshot(updated);
  return {
    entityId: found[0].id,
    before,
    after,
    detail: {
      changedFields: Object.keys(after).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])),
      imageChanged: b.image !== undefined,
    },
    body: { ok: true },
  };
}));

// -------------------------------------------------------------------------
// POST /api/admin/plants/:id/archive   (DELETE /plants/:id is the legacy alias)
//
// Archival, never deletion: the row, its images, reviews, carts, wishlists and
// order references are all preserved, so a restore is lossless. A listing that
// still has open orders is refused unless the admin sends
// { force: true, reason: "…" } — and even then no order is touched.
// -------------------------------------------------------------------------
const archivePlant = adminAction('plant.archive', 'plant', async (req, client) => {
  const body = req.body || {};
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const force = body.force === true;

  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' }, entityId: req.params.id } };
  }
  if (force && !reason) {
    return { abort: { status: 400, body: { error: 'A reason is required to archive a listing that still has open orders.' } } };
  }
  if (reason.length > MAX_ARCHIVE_REASON) {
    return { abort: { status: 400, body: { error: `Reason must be ${MAX_ARCHIVE_REASON} characters or fewer.` } } };
  }

  const { rows: found } = await client.query(
    'select * from plants where id = $1 for update',
    [req.params.id]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Plant not found.' } } };
  const before = plantSnapshot(found[0]);

  if (found[0].archived_at) {
    return {
      entityId: found[0].id,
      before,
      after: before,
      detail: { alreadyArchived: true },
      body: {
        ok: true, action: 'archived', alreadyArchived: true,
        plantId: found[0].id, archivedAt: found[0].archived_at,
      },
    };
  }

  const openOrders = await findOpenOrders(client, found[0].id);
  if (openOrders.length && !force) {
    return {
      abort: {
        status: 409,
        entityId: found[0].id,
        detail: { openOrders: openOrders.length },
        body: {
          code: 'PLANT_HAS_OPEN_ORDERS',
          error: `${openOrders.length} open ${openOrders.length === 1 ? 'order still needs' : 'orders still need'} this listing fulfilled.`,
          openOrders,
          canForce: true,
        },
      },
    };
  }

  const { rows: updated } = await client.query(
    `update plants
        set archived_at = now(), archived_by = $2, archive_reason = $3
      where id = $1
      returning *`,
    [found[0].id, req.user.sub, reason || null]
  );
  const impact = await loadArchiveImpact(client, found[0].id);
  const safe = safeReason(reason);

  return {
    entityId: found[0].id,
    before,
    after: plantSnapshot(updated[0]),
    detail: {
      forced: force,
      openOrders: openOrders.length,
      affected: impact,
      ...(safe ? { reason: safe } : {}),
    },
    body: {
      ok: true, action: 'archived', plantId: found[0].id,
      archivedAt: updated[0].archived_at, forced: force, affected: impact,
    },
  };
});

router.post('/plants/:id/archive', archivePlant);
// Backwards-compatible alias: callers that used DELETE now archive. The
// response says so explicitly (`action: 'archived'`), so no client can believe
// a listing was permanently removed.
router.delete('/plants/:id', archivePlant);

// -------------------------------------------------------------------------
// POST /api/admin/plants/:id/restore — bring an archived listing back with the
// price, stock, images and reviews it had before. Idempotent.
// -------------------------------------------------------------------------
router.post('/plants/:id/restore', adminAction('plant.restore', 'plant', async (req, client) => {
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' }, entityId: req.params.id } };
  }
  const { rows: found } = await client.query(
    'select * from plants where id = $1 for update',
    [req.params.id]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Plant not found.' } } };
  const before = plantSnapshot(found[0]);

  if (!found[0].archived_at) {
    return {
      entityId: found[0].id,
      before,
      after: before,
      detail: { alreadyActive: true },
      body: { ok: true, action: 'restored', alreadyActive: true, plantId: found[0].id, archivedAt: null },
    };
  }

  const { rows: updated } = await client.query(
    `update plants
        set archived_at = null, archived_by = null, archive_reason = null
      where id = $1
      returning *`,
    [found[0].id]
  );
  const impact = await loadArchiveImpact(client, found[0].id);

  return {
    entityId: found[0].id,
    before,
    after: plantSnapshot(updated[0]),
    detail: { affected: impact },
    body: {
      ok: true, action: 'restored', plantId: found[0].id,
      archivedAt: null, price: Number(updated[0].price), quantity: updated[0].quantity,
    },
  };
}));

// -------------------------------------------------------------------------
// GET /api/admin/orders?status=&vendor=&search=
// -------------------------------------------------------------------------
router.get('/orders', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) { params.push(req.query.status); where.push(`o.status = $${params.length}`); }
  if (req.query.vendor) { params.push(req.query.vendor); where.push(`v.slug = $${params.length}`); }
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(u.email ilike $${params.length} or v.business_name ilike $${params.length} or o.id::text ilike $${params.length})`);
  }
  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select o.id, o.status, o.payment_status, o.total_amount, o.created_at,
            u.email as customer_email, u.full_name as customer_name,
            v.slug as vendor_slug, v.business_name as vendor_name
     from orders o
     join users u on u.id = o.customer_id
     join vendors v on v.id = o.vendor_id
     ${whereSql}
     order by o.created_at desc limit 200`,
    params
  );
  res.json(rows.map(o => ({
    id: o.id, status: o.status, paymentStatus: o.payment_status,
    totalAmount: Number(o.total_amount), createdAt: o.created_at,
    customerEmail: o.customer_email, customerName: o.customer_name,
    vendorSlug: o.vendor_slug, vendorName: o.vendor_name,
  })));
}));

// -------------------------------------------------------------------------
// GET /api/admin/users?role=&search=
// -------------------------------------------------------------------------
router.get('/users', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.role) { params.push(req.query.role); where.push(`role = $${params.length}`); }
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(email ilike $${params.length} or coalesce(full_name,'') ilike $${params.length})`);
  }
  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select u.id, u.email, u.role, u.full_name, u.phone, u.created_at,
            (select count(*)::int from orders o where o.customer_id = u.id) as orders_count,
            (select json_build_object('slug', v.slug, 'businessName', v.business_name, 'verificationStatus', v.verification_status)
             from vendors v where v.user_id = u.id) as vendor
     from users u ${whereSql}
     order by u.created_at desc limit 200`,
    params
  );
  res.json(rows.map(u => ({
    id: u.id, email: u.email, role: u.role, fullName: u.full_name, phone: u.phone,
    createdAt: u.created_at, ordersCount: u.orders_count, vendor: u.vendor,
  })));
}));

// -------------------------------------------------------------------------
// PATCH /api/admin/users/:id/role — change a user's role
//
// The last active administrator cannot be demoted: that would lock every
// admin screen out of the platform. The check locks the admin set, so two
// concurrent demotions of the final two admins cannot both succeed.
// -------------------------------------------------------------------------
router.patch('/users/:id/role', adminAction('user.role.change', 'user', async (req, client) => {
  const role = req.body?.role;
  if (!['customer', 'vendor', 'admin'].includes(role)) {
    return { abort: { status: 400, body: { error: 'Role must be customer, vendor, or admin.' } } };
  }
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' } } };
  }
  // Lock every administrator in a deterministic order. Under READ COMMITTED a
  // blocked row is re-evaluated after the other transaction commits, so the
  // second of two concurrent demotions sees the shrunken set and is refused.
  const { rows: admins } = await client.query(
    "select id from users where role = 'admin' order by id for update"
  );
  const targetIsAdmin = admins.some(a => a.id === req.params.id);

  const { rows: targetRows } = await client.query(
    targetIsAdmin
      ? 'select id, role from users where id = $1'
      : 'select id, role from users where id = $1 for update',
    [req.params.id]
  );
  if (!targetRows[0]) return { abort: { status: 404, body: { endpoint: 'not found', error: 'User not found.' } } };

  // The final administrator can never be demoted — including by themselves —
  // or nobody could reach any admin screen again.
  if (targetIsAdmin && role !== 'admin' && admins.length <= 1) {
    return {
      abort: {
        status: 409,
        entityId: req.params.id,
        code: 'CONFLICT',
        detail: { reason: 'LAST_ACTIVE_ADMIN' },
        body: {
          code: 'LAST_ACTIVE_ADMIN',
          error: 'This is the only remaining administrator. Promote another admin first.',
        },
      },
    };
  }
  if (req.params.id === req.user.sub && role !== 'admin') {
    return { abort: { status: 409, body: { error: 'You cannot demote your own admin account.' } } };
  }

  await client.query('update users set role = $1 where id = $2', [role, req.params.id]);
  return {
    entityId: req.params.id,
    before: { role: targetRows[0].role },
    after: { role },
    body: { ok: true },
  };
}));

// -------------------------------------------------------------------------
// GET /api/admin/vendors?status=&search= — all vendors incl. pending
// -------------------------------------------------------------------------
router.get('/vendors', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) { params.push(req.query.status); where.push(`v.verification_status = $${params.length}`); }
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(v.business_name ilike $${params.length} or v.slug ilike $${params.length})`);
  }
  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select v.*, u.email as owner_email,
            (select count(*)::int from plants p where p.vendor_id = v.id and p.archived_at is null) as plants_count
     from vendors v join users u on u.id = v.user_id
     ${whereSql}
     order by case v.verification_status when 'pending' then 0 else 1 end, v.created_at desc
     limit 200`,
    params
  );
  res.json(rows.map(v => ({
    id: v.id, slug: v.slug, businessName: v.business_name, ownerEmail: v.owner_email,
    city: v.city, area: v.area, phone: v.phone, rating: Number(v.rating),
    reviewsCount: v.reviews_count, plantsCount: v.plants_count,
    verificationStatus: v.verification_status, createdAt: v.created_at,
  })));
}));

// -------------------------------------------------------------------------
// PATCH /api/admin/vendors/:slug/status — approve/reject/suspend a vendor
// -------------------------------------------------------------------------
router.patch('/vendors/:slug/status', adminAction('vendor.status.change', 'vendor', async (req, client) => {
  const status = req.body?.status;
  if (!['pending', 'approved', 'rejected', 'suspended'].includes(status)) {
    return { abort: { status: 400, body: { error: 'status must be pending, approved, rejected, or suspended.' } } };
  }
  const { rows: found } = await client.query(
    'select slug, verification_status from vendors where slug = $1 for update',
    [req.params.slug]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Vendor not found.' } } };

  const { rows } = await client.query(
    `update vendors set verification_status = $1::verification_status,
        verified_at = case when $1::text = 'approved' then now() else verified_at end
     where slug = $2 returning slug, verification_status`,
    [status, req.params.slug]
  );
  return {
    entityId: rows[0].slug,
    before: { verificationStatus: found[0].verification_status },
    after: { verificationStatus: rows[0].verification_status },
    body: { ok: true, slug: rows[0].slug, verificationStatus: rows[0].verification_status },
  };
}));

// -------------------------------------------------------------------------
// Categories management
// -------------------------------------------------------------------------

router.get('/categories', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select c.*, (select count(*)::int from plants p
                   where p.category_id = c.id and p.archived_at is null) as plants_count
     from categories c order by c.sort_order`
  );
  res.json(rows.map(c => ({
    id: c.id, name: c.name, slug: c.slug, description: c.description,
    icon: c.icon, sortOrder: c.sort_order, plantsCount: c.plants_count,
  })));
}));

router.post('/categories', adminAction('category.create', 'category', async (req, client) => {
  const b = req.body || {};
  if (!b.name) return { abort: { status: 400, body: { error: 'Category name is required.' } } };
  const slug = (b.slug || b.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (!slug) return { abort: { status: 400, body: { error: 'Could not derive a slug from the name.' } } };

  const { rows } = await client.query(
    `insert into categories (name, slug, description, icon, sort_order)
     values ($1,$2,$3,$4,$5) returning *`,
    [b.name.trim(), slug, b.description || null, b.icon || null, Number(b.sortOrder) || 0]
  );
  const c = rows[0];
  return {
    status: 201,
    entityId: c.id,
    after: { name: c.name, slug: c.slug, description: c.description, icon: c.icon, sortOrder: c.sort_order },
    body: {
      id: c.id, name: c.name, slug: c.slug, description: c.description,
      icon: c.icon, sortOrder: c.sort_order, plantsCount: 0,
    },
  };
}));

router.patch('/categories/:id', adminAction('category.update', 'category', async (req, client) => {
  const b = req.body || {};
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' } } };
  }
  const { rows: found } = await client.query(
    'select * from categories where id = $1 for update',
    [req.params.id]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Category not found.' } } };

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (b.name !== undefined) bind('name', b.name);
  if (b.description !== undefined) bind('description', b.description);
  if (b.icon !== undefined) bind('icon', b.icon);
  if (b.sortOrder !== undefined) bind('sort_order', Number(b.sortOrder));
  if (!sets.length) return { abort: { status: 400, body: { error: 'No valid fields to update.' } } };

  params.push(req.params.id);
  const { rows } = await client.query(
    `update categories set ${sets.join(', ')} where id = $${params.length} returning *`,
    params
  );
  const c = rows[0];
  const snap = (r) => ({ name: r.name, slug: r.slug, description: r.description, icon: r.icon, sortOrder: r.sort_order });
  return {
    entityId: c.id,
    before: snap(found[0]),
    after: snap(c),
    body: {
      id: c.id, name: c.name, slug: c.slug, description: c.description,
      icon: c.icon, sortOrder: c.sort_order,
    },
  };
}));

router.delete('/categories/:id', adminAction('category.delete', 'category', async (req, client) => {
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' } } };
  }
  const { rows: found } = await client.query(
    'select * from categories where id = $1 for update',
    [req.params.id]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Category not found.' } } };

  // category_id is set null on plants via FK on-delete — record how many
  // listings were detached so the audit trail explains the catalog change.
  const { rows: affected } = await client.query(
    'select count(*)::int as n from plants where category_id = $1',
    [req.params.id]
  );
  await client.query('delete from categories where id = $1', [req.params.id]);
  return {
    entityId: found[0].id,
    before: { name: found[0].name, slug: found[0].slug },
    after: null,
    detail: { detachedPlants: affected[0].n },
    body: { ok: true },
  };
}));

// -------------------------------------------------------------------------
// GET /api/admin/community — all posts incl. hidden, for moderation
// POST /api/admin/community/:id/moderate { status: 'visible' | 'hidden' }
// -------------------------------------------------------------------------
router.get('/community', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select p.id, p.kind, p.caption, p.image_url as "imageUrl",
            p.moderation_status as "moderationStatus", p.created_at as "createdAt",
            coalesce(u.full_name, u.email) as "authorName",
            jsonb_array_length(p.comments)::int as "commentsCount",
            coalesce(array_length(p.liked_by, 1), 0)::int as "likesCount"
     from community_posts p join users u on u.id = p.user_id
     order by p.created_at desc limit 200`
  );
  res.json(rows);
}));

router.post('/community/:id/moderate', adminAction('community.post.moderate', 'community_post', async (req, client) => {
  const status = req.body?.status;
  if (!['visible', 'hidden'].includes(status)) {
    return { abort: { status: 400, body: { error: "status must be 'visible' or 'hidden'." } } };
  }
  if (!UUID_RE.test(req.params.id)) {
    return { abort: { status: 400, body: { error: 'Invalid identifier format.' } } };
  }
  const { rows: found } = await client.query(
    'select id, moderation_status from community_posts where id = $1::uuid for update',
    [req.params.id]
  );
  if (!found[0]) return { abort: { status: 404, body: { error: 'Post not found.' } } };

  const { rows } = await client.query(
    'update community_posts set moderation_status = $2 where id = $1::uuid returning id, moderation_status as "moderationStatus"',
    [req.params.id, status]
  );
  return {
    entityId: rows[0].id,
    before: { moderationStatus: found[0].moderation_status },
    after: { moderationStatus: rows[0].moderationStatus },
    body: rows[0],
  };
}));

export default router;
