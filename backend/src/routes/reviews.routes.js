import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { reviewLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Resolve a vendor row from either a slug or a vendor db id.
async function findVendor({ vendorSlug, vendorId }) {
  if (vendorSlug) {
    const { rows } = await pool.query('select id, slug from vendors where slug = $1', [vendorSlug]);
    return rows[0];
  }
  if (vendorId) {
    const { rows } = await pool.query('select id, slug from vendors where id = $1::uuid', [vendorId]);
    return rows[0];
  }
  return null;
}

// Resolve a plant for optional plant-scoped reviews. The client may pass the
// plant's public uuid or its slug; the plant must belong to the vendor.
async function findPlantForVendor(plantRef, vendorDbId) {
  if (!plantRef) return { plant: null, error: null };
  const byId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(plantRef)
    ? await pool.query('select id, slug from plants where id = $1::uuid', [plantRef])
    : { rows: [] };
  const { rows: bySlug } = await pool.query(
    'select id, slug from plants where slug = $1 and vendor_id = $2::uuid',
    [plantRef, vendorDbId]
  );
  const plant = byId.rows[0] || bySlug[0];
  if (!plant) return { plant: null, error: 'Plant not found for this vendor.' };
  const belongs = bySlug[0] || await (async () => {
    const { rows } = await pool.query('select 1 from plants where id = $1::uuid and vendor_id = $2::uuid', [plant.id, vendorDbId]);
    return rows[0];
  })();
  if (!belongs) return { plant: null, error: 'Plant not found for this vendor.' };
  return { plant, error: null };
}

// POST /api/reviews — create or update the customer's review for a vendor
// (optionally tied to a specific plant via plantSlug / plantId).
router.post('/', requireAuth, reviewLimiter, ah(async (req, res) => {
  const body = req.body || {};
  const { vendorSlug, vendorId, plantSlug, plantId, comment } = body;
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'rating must be a whole number between 1 and 5.' });
  }
  if (comment !== undefined && comment !== null && typeof comment !== 'string') {
    return res.status(400).json({ error: 'comment must be text.' });
  }
  const safeComment = comment ? comment.trim().slice(0, 2000) : null;

  // Resolve the vendor: explicitly, or implicitly from the plant when the
  // client only knows the plant (e.g. reviews posted from a plant page).
  const plantRef = plantSlug || plantId || null;
  let vendor = await findVendor({ vendorSlug, vendorId });
  if (!vendor && plantRef) {
    const byId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(plantRef);
    const { rows } = await pool.query(
      `select v.id, v.slug from plants p join vendors v on v.id = p.vendor_id
       where ${byId ? 'p.id = $1::uuid' : 'p.slug = $1'} limit 1`,
      [plantRef]
    );
    vendor = rows[0] || null;
    if (!vendor) return res.status(404).json({ error: 'Plant not found.' });
  }
  if (!vendor) {
    return res.status(400).json({ error: 'vendorSlug (or vendorId) or plantId is required.' });
  }

  const { plant, error: plantError } = await findPlantForVendor(plantRef, vendor.id);
  if (plantError) return res.status(404).json({ error: plantError });

  // A store cannot write its own reviews (fake-rating / reputation abuse).
  const { rows: ownerRows } = await pool.query(
    'select 1 from vendors where id = $1 and user_id = $2',
    [vendor.id, req.user.sub],
  );
  if (ownerRows[0]) {
    return res.status(403).json({ error: 'You cannot review your own store.' });
  }

  // Manual upsert — NULLs are distinct in unique indexes, so a single
  // ON CONFLICT clause can't cover both store-level and plant-level reviews.
  const { rows: existing } = await pool.query(
    'select id from reviews where customer_id = $1::uuid and vendor_id = $2::uuid and plant_id is not distinct from $3::uuid',
    [req.user.sub, vendor.id, plant ? plant.id : null]
  );
  const { rows } = existing[0]
    ? await pool.query(
        'update reviews set rating = $2, comment = $3, updated_at = now() where id = $1::uuid returning *',
        [existing[0].id, rating, safeComment]
      )
    : await pool.query(
        `insert into reviews (customer_id, vendor_id, plant_id, rating, comment)
         values ($1, $2, $3, $4, $5) returning *`,
        [req.user.sub, vendor.id, plant ? plant.id : null, rating, safeComment]
      );
  res.status(201).json(rows[0]);
}));

// GET /api/reviews/vendor/:slug — public list of a vendor's reviews
router.get('/vendor/:slug', ah(async (req, res) => {
  const { rows: vRows } = await pool.query('select id from vendors where slug = $1', [req.params.slug]);
  if (!vRows[0]) return res.status(404).json({ error: 'Vendor not found.' });

  const { rows } = await pool.query(
    `select r.id, r.rating, r.comment, r.vendor_reply as "vendorReply",
            r.created_at as "createdAt", u.full_name as customer_name,
            p.name as plant_name, p.slug as plant_slug
     from reviews r
     join users u on u.id = r.customer_id
     left join plants p on p.id = r.plant_id
     where r.vendor_id = $1
     order by r.created_at desc`,
    [vRows[0].id]
  );
  // Explicit public fields only — never customer_id / vendor_id internals.
  res.json(rows);
}));

// GET /api/reviews/plant/:plantId — public reviews for one plant listing
router.get('/plant/:plantId', ah(async (req, res) => {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.plantId);
  const { rows: pRows } = await pool.query(
    isUuid
      ? 'select id from plants where id = $1::uuid'
      : 'select id from plants where slug = $1',
    [req.params.plantId]
  );
  if (!pRows[0]) return res.status(404).json({ error: 'Plant not found.' });

  const { rows } = await pool.query(
    `select r.id, r.rating, r.comment, r.vendor_reply as "vendorReply",
            r.created_at as "createdAt", u.full_name as "customerName"
     from reviews r join users u on u.id = r.customer_id
     where r.plant_id = $1::uuid
     order by r.created_at desc`,
    [pRows[0].id]
  );
  res.json(rows);
}));

export default router;
