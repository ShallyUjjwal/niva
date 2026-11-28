import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { signToken } from './auth.routes.js';
import { SERVICE_CATALOG } from './services.routes.js';
import {
  resolveLocation, loadServiceAreas, serviceabilityFor,
  productServiceable, servicesServiceable,
} from '../location/coverage.js';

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
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 120) : null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'Valid lat and lng are required.' });
  }
  if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 500) {
    return res.status(400).json({ error: 'radiusKm must be between 0 and 500.' });
  }

  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });

  const { rows } = await pool.query(
    'select * from nearby_vendors($1, $2, $3, $4)',
    [lat, lng, radiusKm, search]
  );

  // Without a selected location nothing is hidden (unfiltered browsing). With
  // one, a vendor is discoverable only if it can actually reach that
  // location: delivery/pickup in its city OR a matching service area.
  if (!location.provided) return res.json(rows);

  const areasByVendor = await loadServiceAreas(rows.map((r) => r.id));
  const visible = [];
  for (const row of rows) {
    const serviceability = serviceabilityFor(row, areasByVendor.get(row.id) || [], location);
    if (!serviceability.serviceable) continue;
    visible.push({ ...row, serviceability });
  }
  res.json(visible);
}));

// ---------------------------------------------------------------------
// GET /api/vendors/:slug  — public storefront lookup
// ---------------------------------------------------------------------
router.get('/:slug', ah(async (req, res) => {
  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });

  const { rows } = await pool.query('select * from vendors where slug = $1', [req.params.slug]);
  const vendor = rows[0];
  if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });
  // Admin suspensions/rejections take stores off the public marketplace.
  if (['suspended', 'rejected'].includes(vendor.verification_status)) {
    return res.status(404).json({ error: 'Vendor not found.' });
  }

  const { rows: areaRows } = await pool.query(
    'select area_label from service_areas where vendor_id = $1 order by area_label',
    [vendor.id],
  );
  const serviceAreas = areaRows.map((r) => r.area_label);
  const serviceability = serviceabilityFor(vendor, serviceAreas, location);

  // A bookmarked storefront must not pretend to serve a location it cannot
  // reach. The client renders a friendly location message from this 409.
  if (location.provided && !serviceability.serviceable) {
    return res.status(409).json({
      code: 'OUT_OF_AREA',
      error: 'Sorry, this store doesn’t currently serve your selected location.',
      serviceability,
    });
  }

  // The owner's user id is an internal identifier and is not needed by a
  // public storefront response.
  const { user_id, ...publicVendor } = vendor;
  res.json({ ...publicVendor, serviceAreas, serviceability });
}));

// ---------------------------------------------------------------------
// POST /api/vendors  — "become a vendor" self-onboarding.
// Requires a logged-in user (any role); promotes them to 'vendor' and
// creates their store, in one transaction.
// ---------------------------------------------------------------------
router.post('/', requireAuth, ah(async (req, res) => {
  const b = req.body || {};
  const businessName = typeof b.businessName === 'string' ? b.businessName.trim() : '';
  const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
  if (!businessName || !phone) {
    return res.status(400).json({ error: 'businessName and phone are required.' });
  }
  if (businessName.length > 160 || phone.length > 30) {
    return res.status(400).json({ error: 'businessName or phone is too long.' });
  }
  if (b.deliveryAvailable !== undefined && typeof b.deliveryAvailable !== 'boolean') {
    return res.status(400).json({ error: 'deliveryAvailable must be true or false.' });
  }
  if (b.pickupAvailable !== undefined && typeof b.pickupAvailable !== 'boolean') {
    return res.status(400).json({ error: 'pickupAvailable must be true or false.' });
  }
  if (Array.isArray(b.services) && b.services.length > 20) {
    return res.status(400).json({ error: 'Too many services selected.' });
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
         delivery_available, pickup_available, offering_type, verification_status
       ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pending')
       returning *`,
      [
        req.user.sub, businessName, slug, b.ownerName || null, b.tagline || null,
        b.description || null, phone, b.whatsapp || phone, b.address || null,
        b.area || null, b.city || 'Noida', b.pincode || null,
        b.latitude ?? null, b.longitude ?? null,
        !!b.deliveryAvailable, b.pickupAvailable !== false,
        ['products', 'services', 'both'].includes(b.offeringType) ? b.offeringType
          : (Array.isArray(b.services) && b.services.length ? 'both' : 'products'),
      ]
    );

    // §4 onboarding: enable the selected services right away so the new
    // vendor's storefront can show them (with starter pricing they can edit).
    if (Array.isArray(b.services) && b.services.length) {
      const { rows: catalogRows } = await client.query(
        `select unnest($1::text[]) as service_key`, [b.services]
      );
      const catalogByKey = new Map(SERVICE_CATALOG.map((s) => [s.key, s]));
      for (const { service_key } of catalogRows.map((r) => r)) {
        const meta = catalogByKey.get(service_key);
        if (!meta) continue; // unknown keys are ignored
        await client.query(
          `insert into vendor_services
             (vendor_id, service_key, name, emoji, price, price_type, duration_label)
           values ($1, $2, $3, $4, 299, 'starting', $5)
           on conflict (vendor_id, service_key) do nothing`,
          [rows[0].id, service_key, meta.name, meta.emoji, meta.defaultDuration],
        );
      }
      await client.query(
        `update vendors set service_tags = coalesce((
           select array_agg(distinct name order by name)
           from vendor_services where vendor_id = $1 and is_active
         ), '{}') where id = $1`,
        [rows[0].id],
      );
    }

    const { rows: promoted } = await client.query(
      `update users set role = 'vendor', full_name = coalesce($1, full_name), phone = coalesce($2, phone)
       where id = $3 returning *`,
      [b.ownerName || null, phone, req.user.sub]
    );

    // Re-read so the response carries the service_tags computed above.
    const { rows: fresh } = await client.query('select * from vendors where id = $1', [rows[0].id]);

    await client.query('COMMIT');

    // The signup-time JWT carries role:'customer' — issue a fresh token
    // with role:'vendor' so vendor-only routes accept the caller.
    res.status(201).json({ ...fresh[0], token: signToken(promoted[0]) });
  } catch (err) {
    await client.query('ROLLBACK');
    // users.phone is unique. A vendor can supply a different phone from the
    // one used at signup, so map that collision to the same field-scoped
    // message instead of the generic "value already in use" fallback.
    if (err.code === '23505' && err.constraint === 'users_phone_key') {
      return res.status(409).json({
        field: 'phone',
        error: 'An account with this phone number already exists. Please use another number or log in.',
      });
    }
    if (err.code === '23505' && err.constraint === 'vendors_user_id_key') {
      return res.status(409).json({ error: 'This account already has a vendor store.' });
    }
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

  const b = req.body || {};
  for (const key of ['deliveryAvailable', 'pickupAvailable']) {
    if (b[key] !== undefined && typeof b[key] !== 'boolean') {
      return res.status(400).json({ error: `${key} must be true or false.` });
    }
  }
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
  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });

  const { rows: vendorRows } = await pool.query(
    `select id from vendors where slug = $1 and verification_status = 'approved'`,
    [req.params.slug],
  );
  if (!vendorRows[0]) return res.json([]);

  // Installers are service staff, so their discovery follows the vendor's
  // service coverage (not product delivery).
  if (location.provided) {
    const { rows: areaRows } = await pool.query(
      'select area_label from service_areas where vendor_id = $1',
      [vendorRows[0].id],
    );
    if (!servicesServiceable(areaRows.map((r) => r.area_label), location)) {
      return res.json([]);
    }
  }

  const { rows } = await pool.query(
    `select i.* from vendor_installers i
     join vendors v on v.id = i.vendor_id
     where v.slug = $1 and i.is_active = true
       and v.verification_status = 'approved'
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
  const { rows: vRows } = await pool.query(
    "select id from vendors where slug = $1 and verification_status not in ('suspended','rejected')",
    [req.params.slug],
  );
  if (!vRows[0]) return res.status(404).json({ error: 'Vendor not found.' });

  const location = await resolveLocation(req.query);
  if (location.error) return res.status(400).json({ error: location.error });
  if (location.provided) {
    const { rows: coverageRows } = await pool.query(
      'select city, delivery_available, pickup_available from vendors where id = $1',
      [vRows[0].id],
    );
    if (!productServiceable(coverageRows[0], location)) return res.json([]);
  }

  const { rows } = await pool.query(
    `select p.*,
       coalesce(
         json_agg(json_build_object('url', pi.url, 'sortOrder', pi.sort_order, 'isPrimary', pi.is_primary) order by pi.sort_order)
         filter (where pi.id is not null),
         '[]'
       ) as images
     from plants p
     left join plant_images pi on pi.plant_id = p.id
     where p.vendor_id = $1 and p.archived_at is null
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

  const b = req.body || {};
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!name || b.price == null) {
    return res.status(400).json({ error: 'name and price are required.' });
  }
  const price = Number(b.price);
  const quantity = Math.floor(Number(b.quantity ?? 0));
  if (!Number.isFinite(price) || price < 0) {
    return res.status(400).json({ error: 'price must be a non-negative number.' });
  }
  if (!Number.isFinite(quantity) || quantity < 0) {
    return res.status(400).json({ error: 'quantity must be a non-negative whole number.' });
  }
  if (!['in_stock', 'low_stock', 'out_of_stock'].includes(b.availability || 'in_stock')) {
    return res.status(400).json({ error: 'Invalid availability value.' });
  }
  const image = typeof b.image === 'string' && /^(\/uploads\/|https?:\/\/)/i.test(b.image) ? b.image : null;

  const plantSlug = `${slugify(name)}-${Date.now().toString(36).slice(-5)}`;
  const { rows } = await pool.query(
    `insert into plants (
       vendor_id, name, slug, description, price, availability, quantity,
       light_requirement, watering_requirement, difficulty, size
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     returning id`,
    [
      vendor.id, name, plantSlug, b.description || '', price,
      b.availability || 'in_stock', quantity,
      b.light || null, b.watering || null, b.difficulty || null, b.size || null,
    ]
  );

  if (image) {
    await pool.query(
      'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1, $2, 0, true)',
      [rows[0].id, image]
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
    // Archived listings are not stock the store is offering, so they are left
    // out of the availability bands the dashboard shows.
    pool.query('select availability from plants where vendor_id = $1 and archived_at is null', [vendor.id]),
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
