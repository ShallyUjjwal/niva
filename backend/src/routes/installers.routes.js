import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapInstaller(r) {
  return {
    id: r.id,
    vendorId: r.vendor_id,
    name: r.name,
    phone: r.phone,
    photoUrl: r.photo_url,
    specialities: r.specialities || [],
    experienceYears: r.experience_years,
    languages: r.languages || [],
    isActive: r.is_active,
  };
}

async function vendorForUser(userId) {
  const { rows } = await pool.query('select id, slug from vendors where user_id = $1', [userId]);
  return rows[0] || null;
}

// -------------------------------------------------------------------------
// Vendor-managed CRUD (ownership enforced via the JWT's vendor row).
// NOTE: the public read endpoint (GET /api/vendors/:slug/installers) lives in
// vendors.routes.js since it is scoped by the vendor's public slug.
// -------------------------------------------------------------------------

// GET /api/my-installers — all staff for the logged-in vendor (incl. inactive)
router.get('/mine', requireAuth, requireRole('vendor'), ah(async (req, res) => {
  const vendor = await vendorForUser(req.user.sub);
  if (!vendor) return res.json([]);
  const { rows } = await pool.query(
    'select * from vendor_installers where vendor_id = $1 order by is_active desc, name asc',
    [vendor.id]
  );
  res.json(rows.map(mapInstaller));
}));

// POST /api/my-installers — add an installer to the logged-in vendor's store
router.post('/', requireAuth, ah(async (req, res) => {
  const vendor = await vendorForUser(req.user.sub);
  if (!vendor) return res.status(403).json({ error: 'Only vendors can manage installers.' });

  const { name, phone, photoUrl, specialities, experienceYears, languages, isActive } = req.body;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Installer name is required.' });
  }
  const specList = Array.isArray(specialities)
    ? specialities.map(s => String(s).trim()).filter(Boolean)
    : String(specialities || '').split(',').map(s => s.trim()).filter(Boolean);
  const langList = Array.isArray(languages)
    ? languages.map(s => String(s).trim()).filter(Boolean)
    : String(languages || '').split(',').map(s => s.trim()).filter(Boolean);

  const { rows } = await pool.query(
    `insert into vendor_installers (vendor_id, name, phone, photo_url, specialities, experience_years, languages, is_active)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning *`,
    [
      vendor.id, String(name).trim(), phone || null, photoUrl || null,
      specList, Math.max(0, parseInt(experienceYears, 10) || 0),
      langList, isActive === undefined ? true : !!isActive,
    ]
  );
  res.status(201).json(mapInstaller(rows[0]));
}));

// PATCH /api/my-installers/:id — update; 404 unless the row belongs to them
router.patch('/:id', requireAuth, ah(async (req, res) => {
  const vendor = await vendorForUser(req.user.sub);
  if (!vendor) return res.status(403).json({ error: 'Only vendors can manage installers.' });
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Installer not found.' });

  const { rows: owned } = await pool.query(
    'select id from vendor_installers where id = $1::uuid and vendor_id = $2::uuid',
    [req.params.id, vendor.id]
  );
  if (!owned[0]) return res.status(404).json({ error: 'Installer not found.' });

  const b = req.body;
  const { rows } = await pool.query(
    `update vendor_installers set
       name = coalesce($2, name),
       phone = coalesce($3, phone),
       photo_url = coalesce($4, photo_url),
       specialities = coalesce($5, specialities),
       experience_years = coalesce($6, experience_years),
       languages = coalesce($7, languages),
       is_active = coalesce($8, is_active)
     where id = $1::uuid
     returning *`,
    [
      req.params.id,
      b.name ? String(b.name).trim() : null,
      b.phone !== undefined ? b.phone : null,
      b.photoUrl !== undefined ? b.photoUrl : null,
      Array.isArray(b.specialities) ? b.specialities.map(s => String(s).trim()).filter(Boolean) : null,
      b.experienceYears !== undefined ? Math.max(0, parseInt(b.experienceYears, 10) || 0) : null,
      Array.isArray(b.languages) ? b.languages.map(s => String(s).trim()).filter(Boolean) : null,
      b.isActive !== undefined ? !!b.isActive : null,
    ]
  );
  res.json(mapInstaller(rows[0]));
}));

// DELETE /api/my-installers/:id — remove; 404 unless the row belongs to them
router.delete('/:id', requireAuth, ah(async (req, res) => {
  const vendor = await vendorForUser(req.user.sub);
  if (!vendor) return res.status(403).json({ error: 'Only vendors can manage installers.' });
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Installer not found.' });

  const { rowCount } = await pool.query(
    'delete from vendor_installers where id = $1::uuid and vendor_id = $2::uuid',
    [req.params.id, vendor.id]
  );
  if (!rowCount) return res.status(404).json({ error: 'Installer not found.' });
  res.json({ ok: true });
}));

export default router;
