import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { signToken } from './auth.routes.js';

const router = Router();

function slugify(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// Loads a vendor by slug and confirms req.user owns it.
// Returns { vendor } on success, or { status, error } to send straight back.
async function loadOwnedVendor(slug, userId) {
  const { rows } = await pool.query('select * from vendors where slug = $1', [slug]);
  const vendor = rows[0];
  if (!vendor) return { status: 404, error: 'Vendor not found.' };
  if (vendor.user_id !== userId) return { status: 403, error: 'You do not own this store.' };
  return { vendor };
}

// ---------------------------------------------------------------------
// GET /api/vendors?lat=&lng=&radiusKm=&search=
// The core "nearby vendors" discovery query — pure PostGIS underneath.
// ---------------------------------------------------------------------
router.get('/', ah(async (req, res) => {
  const lat = req.query.lat ? parseFloat(req.query.lat) : 28.5355; // defaults to Noida
  const lng = req.query.lng ? parseFloat(req.query.lng) : 77.3910;
  const radiusKm = req.query.radiusKm ? parseFloat(req.query.radiusKm) : 50;
  const search = req.query.search || null;

  const { rows } = await pool.query(
    'select * from nearby_vendors($1, $2, $3, $4)',
    [lat, lng, radiusKm, search]
  );
  res.json(rows);
}));

// ---------------------------------------------------------------------
// GET /api/vendors/:slug  — public storefront lookup
// ---------------------------------------------------------------------
router.get('/:slug', ah(async (req, res) => {
  const { rows } = await pool.query('select * from vendors where slug = $1', [req.params.slug]);
  if (!rows[0]) return res.status(404).json({ error: 'Vendor not found.' });
  // Admin suspensions/rejections take stores off the public marketplace.
  if (['suspended', 'rejected'].includes(rows[0].verification_status)) {
    return res.status(404).json({ error: 'Vendor not found.' });
  }
  res.json(rows[0]);
}));

// ---------------------------------------------------------------------
// POST /api/vendors  — "become a vendor" self-onboarding.
// Requires a logged-in user (any role); promotes them to 'vendor' and
// creates their store, in one transaction.
// ---------------------------------------------------------------------
router.post('/', requireAuth, ah(async (req, res) => {
  const b = req.body;
  if (!b.businessName || !b.phone) {
    return res.status(400).json({ error: 'businessName and phone are required.' });
  }

  const slug = `${slugify(b.businessName)}-${Date.now().toString(36).slice(-5)}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: existing } = await client.query('select id from vendors where user_id = $1', [req.user.sub]);
    if (existing.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'You already have a vendor store.' });
    }

    const { rows } = await client.query(
      `insert into vendors (
         user_id, business_name, slug, owner_name, tagline, description,
         phone, whatsapp, address, area, city, pincode, latitude, longitude,
         delivery_available, pickup_available, verification_status
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'pending')
       returning *`,
      [
        req.user.sub, b.businessName, slug, b.ownerName || null, b.tagline || null,
        b.description || null, b.phone, b.whatsapp || b.phone, b.address || null,
        b.area || null, b.city || 'Noida', b.pincode || null,
        b.latitude ?? null, b.longitude ?? null,
        !!b.deliveryAvailable, b.pickupAvailable !== false,
      ]
    );

    const { rows: promoted } = await client.query(
      `update users set role = 'vendor', full_name = coalesce($1, full_name), phone = coalesce($2, phone)
       where id = $3 returning *`,
      [b.ownerName || null, b.phone || null, req.user.sub]
    );

    await client.query('COMMIT');

    // The signup-time JWT carries role:'customer' — issue a fresh token
    // with role:'vendor' so vendor-only routes accept the caller.
    res.status(201).json({ ...rows[0], token: signToken(promoted[0]) });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// ---------------------------------------------------------------------
// PATCH /api/vendors/:slug  — edit own store profile
// ---------------------------------------------------------------------
router.patch('/:slug', requireAuth, ah(async (req, res) => {
  const { vendor, status, error } = await loadOwnedVendor(req.params.slug, req.user.sub);
  if (error) return res.status(status).json({ error });

  const b = req.body;
  const { rows } = await pool.query(
    `update vendors set
       business_name = coalesce($1, business_name),
       tagline = coalesce($2, tagline),
       description = coalesce($3, description),
       phone = coalesce($4, phone),
       whatsapp = coalesce($5, whatsapp),
       address = coalesce($6, address),
       area = coalesce($7, area),
       city = coalesce($8, city),
       pincode = coalesce($9, pincode),
       cover_image_url = coalesce($10, cover_image_url),
       logo_image_url = coalesce($11, logo_image_url),
       delivery_available = coalesce($12, delivery_available),
       pickup_available = coalesce($13, pickup_available)
     where id = $14
     returning *`,
    [
      b.businessName, b.tagline, b.description, b.phone, b.whatsapp, b.address,
      b.area, b.city, b.pincode, b.coverImage, b.logoImage,
      b.deliveryAvailable, b.pickupAvailable, vendor.id,
    ]
  );
  res.json(rows[0]);
}));

// ---------------------------------------------------------------------
// GET /api/vendors/:slug/plants  — that vendor's catalog (public)
// ---------------------------------------------------------------------
// GET /api/vendors/:slug/installers — public list of the store's active
// installation staff (shown on the storefront).
router.get('/:slug/installers', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select i.* from vendor_installers i
     join vendors v on v.id = i.vendor_id
     where v.slug = $1 and i.is_active = true
     order by i.experience_years desc, i.name asc`,
    [req.params.slug]
  );
  res.json(rows.map(r => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    photoUrl: r.photo_url,
    specialities: r.specialities || [],
    experienceYears: r.experience_years,
    languages: r.languages || [],
    isActive: r.is_active,
  })));
}));

router.get('/:slug/plants', ah(async (req, res) => {
  const { rows: vRows } = await pool.query('select id from vendors where slug = $1', [req.params.slug]);
  if (!vRows[0]) return res.status(404).json({ error: 'Vendor not found.' });

  const { rows } = await pool.query(
    `select p.*,
       coalesce(
         json_agg(json_build_object('url', pi.url, 'sortOrder', pi.sort_order, 'isPrimary', pi.is_primary) order by pi.sort_order)
         filter (where pi.id is not null),
         '[]'
       ) as images
     from plants p
     left join plant_images pi on pi.plant_id = p.id
     where p.vendor_id = $1
     group by p.id
     order by p.created_at desc`,
    [vRows[0].id]
  );
  res.json(rows);
}));

// ---------------------------------------------------------------------
// POST /api/vendors/:slug/plants  — add a plant (owner only)
// ---------------------------------------------------------------------
router.post('/:slug/plants', requireAuth, ah(async (req, res) => {
  const { vendor, status, error } = await loadOwnedVendor(req.params.slug, req.user.sub);
  if (error) return res.status(status).json({ error });

  const b = req.body;
  if (!b.name || b.price == null) {
    return res.status(400).json({ error: 'name and price are required.' });
  }

  const plantSlug = `${slugify(b.name)}-${Date.now().toString(36).slice(-5)}`;
  const { rows } = await pool.query(
    `insert into plants (
       vendor_id, name, slug, description, price, availability, quantity,
       light_requirement, watering_requirement, difficulty, size
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     returning *`,
    [
      vendor.id, b.name, plantSlug, b.description || '', Number(b.price) || 0,
      b.availability || 'in_stock', Number(b.quantity) || 0,
      b.light || null, b.watering || null, b.difficulty || null, b.size || null,
    ]
  );

  if (b.image) {
    await pool.query(
      'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1, $2, 0, true)',
      [rows[0].id, b.image]
    );
  }

  res.status(201).json(rows[0]);
}));

// ---------------------------------------------------------------------
// GET /api/vendors/:slug/dashboard-stats  — owner only
// ---------------------------------------------------------------------
router.get('/:slug/dashboard-stats', requireAuth, ah(async (req, res) => {
  const { vendor, status, error } = await loadOwnedVendor(req.params.slug, req.user.sub);
  if (error) return res.status(status).json({ error });

  const [{ rows: plantRows }, { rows: enqRows }, { rows: ordRows }] = await Promise.all([
    pool.query('select availability from plants where vendor_id = $1', [vendor.id]),
    pool.query('select count(*)::int as count from enquiries where vendor_id = $1', [vendor.id]),
    pool.query('select count(*)::int as count from orders where vendor_id = $1', [vendor.id]),
  ]);

  res.json({
    // No analytics/events table exists yet — these are honestly 0,
    // not a fabricated placeholder number. Add an events table (page
    // view logging) when you actually need this.
    storeViews: 0,
    productViews: 0,
    enquiries: enqRows[0].count,
    ordersRequested: ordRows[0].count,
    activePlants: plantRows.filter(p => p.availability !== 'out_of_stock').length,
    outOfStockPlants: plantRows.filter(p => p.availability === 'out_of_stock').length,
    totalPlants: plantRows.length,
  });
}));

// ---------------------------------------------------------------------
// GET /api/vendors/:slug/enquiries  — owner only
// ---------------------------------------------------------------------
router.get('/:slug/enquiries', requireAuth, ah(async (req, res) => {
  const { vendor, status, error } = await loadOwnedVendor(req.params.slug, req.user.sub);
  if (error) return res.status(status).json({ error });

  const { rows } = await pool.query(
    `select e.*, u.full_name as customer_name, u.phone as customer_phone
     from enquiries e join users u on u.id = e.customer_id
     where e.vendor_id = $1 order by e.created_at desc`,
    [vendor.id]
  );
  res.json(rows);
}));

export default router;
