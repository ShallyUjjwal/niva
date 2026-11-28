import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { uploadImage, newImageKey, verifyImageContent } from '../middleware/upload.js';
import { getStorage } from '../storage/index.js';
import { storageRef } from '../storage/keys.js';
import { uploadLimiter } from '../middleware/rateLimit.js';

const router = Router();

// All /api/vendors/me/* routes require an authenticated vendor.
const vnd = [requireAuth, requireRole('vendor')];

// -------------------------------------------------------------------------
// GET /api/vendors/me — the logged-in vendor's own store (any status)
// -------------------------------------------------------------------------
router.get('/me', ...vnd, ah(async (req, res) => {
  const { rows } = await pool.query('select * from vendors where user_id = $1', [req.user.sub]);
  if (!rows[0]) return res.status(404).json({ error: 'No vendor store found for this account.' });

  const v = rows[0];
  res.json({
    id: v.id, userId: v.user_id, slug: v.slug, businessName: v.business_name,
    ownerName: v.owner_name, tagline: v.tagline, description: v.description,
    phone: v.phone, whatsapp: v.whatsapp, address: v.address, area: v.area,
    city: v.city, state: v.state, pincode: v.pincode, latitude: v.latitude, longitude: v.longitude,
    openingHours: typeof v.opening_hours === 'string'
      ? v.opening_hours
      : (v.opening_hours && typeof v.opening_hours === 'object'
        ? (v.opening_hours.mon?.note || null)
        : null),
    verificationStatus: v.verification_status,
    verified: v.verification_status === 'approved',
    rating: Number(v.rating), reviewsCount: v.reviews_count,
    deliveryAvailable: v.delivery_available, pickupAvailable: v.pickup_available,
    coverImage: v.cover_image_url, logoImage: v.logo_image_url, tags: v.tags || [],
    createdAt: v.created_at,
  });
}));

// -------------------------------------------------------------------------
// PATCH /api/vendors/me — update own store profile
// -------------------------------------------------------------------------
router.patch('/me', ...vnd, ah(async (req, res) => {
  const b = req.body || {};
  const fields = {
    businessName: 'business_name', tagline: 'tagline', description: 'description',
    phone: 'phone', whatsapp: 'whatsapp', address: 'address', area: 'area',
    city: 'city', state: 'state', pincode: 'pincode', latitude: 'latitude', longitude: 'longitude',
    deliveryAvailable: 'delivery_available', pickupAvailable: 'pickup_available',
    coverImage: 'cover_image_url', logoImage: 'logo_image_url',
  };

  for (const key of ['deliveryAvailable', 'pickupAvailable']) {
    if (b[key] !== undefined && typeof b[key] !== 'boolean') {
      return res.status(400).json({ error: `${key} must be true or false.` });
    }
  }
  for (const key of ['latitude', 'longitude']) {
    if (b[key] === undefined || b[key] === null || b[key] === '') continue;
    const n = Number(b[key]);
    const limit = key === 'latitude' ? 90 : 180;
    if (!Number.isFinite(n) || Math.abs(n) > limit) {
      return res.status(400).json({ error: `${key} must be a valid coordinate.` });
    }
  }

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };

  if (b.openingHours !== undefined) {
    if (typeof b.openingHours === 'string') {
      // Free-text hours from the store form: keep JSONB shape, carry the text in every day's note.
      const day = { open: '00:00', close: '23:59', closed: false, note: b.openingHours };
      bind('opening_hours', JSON.stringify(
        Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, day])),
      ));
    } else {
      bind('opening_hours', JSON.stringify(b.openingHours));
    }
  }
  for (const [jsKey, col] of Object.entries(fields)) {
    if (b[jsKey] !== undefined) bind(col, b[jsKey]);
  }
  if (!sets.length) return res.status(400).json({ error: 'No valid fields to update.' });

  params.push(req.user.sub);
  const { rows } = await pool.query(
    `update vendors set ${sets.join(', ')} where user_id = $${params.length} returning *`,
    params
  );
  if (!rows[0]) return res.status(404).json({ error: 'No vendor store found for this account.' });
  res.json({ ok: true, slug: rows[0].slug });
}));

// -------------------------------------------------------------------------
// POST /api/vendors/me/cover-image  |  POST /api/vendors/me/logo-image
// multipart/form-data with field name "image"
// -------------------------------------------------------------------------
async function storeVendorImage(req, column) {
  const key = newImageKey(req.file.mimetype);
  await getStorage().put(key, req.file.buffer, { contentType: req.file.mimetype });
  const url = storageRef(key);
  try {
    await pool.query(`update vendors set ${column} = $1 where user_id = $2`, [url, req.user.sub]);
  } catch (err) {
    // The row was not updated, so the new object is unreferenced: remove it
    // rather than leaving an orphan in storage.
    await getStorage().delete(key).catch(() => {});
    throw err;
  }
  return url;
}

router.post('/me/cover-image', ...vnd, uploadLimiter, uploadImage, verifyImageContent, ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });
  try {
    res.json({ ok: true, url: await storeVendorImage(req, 'cover_image_url') });
  } catch (err) {
    if (err?.name !== 'StorageError') throw err;
    console.error('[vendors] cover image storage failed:', err?.message || 'unknown error');
    res.status(503).json({ error: 'Image storage is unavailable.' });
  }
}));

router.post('/me/logo-image', ...vnd, uploadLimiter, uploadImage, verifyImageContent, ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });
  try {
    res.json({ ok: true, url: await storeVendorImage(req, 'logo_image_url') });
  } catch (err) {
    if (err?.name !== 'StorageError') throw err;
    console.error('[vendors] logo image storage failed:', err?.message || 'unknown error');
    res.status(503).json({ error: 'Image storage is unavailable.' });
  }
}));

export default router;
