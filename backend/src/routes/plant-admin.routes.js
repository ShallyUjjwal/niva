import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';

const router = Router();

const vendorOnly = [requireAuth, requireRole('vendor')];

function slugify(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

const AVAILABILITY_TO_DB = { 'In Stock': 'in_stock', 'Low Stock': 'low_stock', 'Out of Stock': 'out_of_stock' };
const AVAILABILITY_FROM_DB = { in_stock: 'In Stock', low_stock: 'Low Stock', out_of_stock: 'Out of Stock' };

function availabilityForQty(qty) {
  if (qty <= 0) return 'out_of_stock';
  if (qty <= 5) return 'low_stock';
  return 'in_stock';
}

async function loadOwnedVendor(userId) {
  const { rows } = await pool.query('select * from vendors where user_id = $1', [userId]);
  return rows[0] || null;
}

async function loadOwnedPlant(plantId, userId) {
  const { rows } = await pool.query(
    `select p.* from plants p join vendors v on v.id = p.vendor_id
     where p.id = $1 and v.user_id = $2`,
    [plantId, userId]
  );
  return rows[0] || null;
}

async function loadPlantFull(plantId) {
  const { rows } = await pool.query(
    `select p.*, coalesce(json_agg(json_build_object('url', pi.url, 'sortOrder', pi.sort_order, 'isPrimary', pi.is_primary)
              order by pi.sort_order) filter (where pi.id is not null), '[]') as images
     from plants p left join plant_images pi on pi.plant_id = p.id
     where p.id = $1 group by p.id`,
    [plantId]
  );
  return rows[0] || null;
}

function plantJson(r) {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    price: Number(r.price),
    compareAtPrice: r.compare_at_price == null ? null : Number(r.compare_at_price),
    availability: AVAILABILITY_FROM_DB[r.availability],
    quantity: r.quantity,
    light: r.light_requirement,
    water: r.watering_requirement,
    difficulty: r.difficulty,
    size: r.size,
    indoorOutdoor: r.indoor_outdoor,
    categoryId: r.category_id,
    attributes: r.attributes || {},
    images: r.images || [],
    image: (r.images || []).find(i => i.isPrimary)?.url || (r.images || [])[0]?.url || null,
  };
}

// -------------------------------------------------------------------------
// GET /api/my-plants — vendor's own listings
// -------------------------------------------------------------------------
router.get('/', ...vendorOnly, ah(async (req, res) => {
  const v = await loadOwnedVendor(req.user.sub);
  if (!v) return res.json([]);

  const { rows } = await pool.query(
    `select p.*, coalesce(json_agg(json_build_object('url', pi.url, 'sortOrder', pi.sort_order, 'isPrimary', pi.is_primary)
              order by pi.sort_order) filter (where pi.id is not null), '[]') as images
     from plants p
     left join plant_images pi on pi.plant_id = p.id
     where p.vendor_id = $1
     group by p.id
     order by p.created_at desc`,
    [v.id]
  );

  res.json(rows.map(plantJson));
}));

// -------------------------------------------------------------------------
// POST /api/my-plants — create a listing (multipart with "image", or JSON)
// -------------------------------------------------------------------------
router.post('/', ...vendorOnly, uploadImage, ah(async (req, res) => {
  const b = req.body || {};
  if (!b.name || !String(b.name).trim()) {
    return res.status(400).json({ error: 'Name is required.' });
  }
  const price = Number(b.price);
  if (!Number.isFinite(price) || price < 0) {
    return res.status(400).json({ error: 'Price must be a non-negative number.' });
  }
  const quantity = Math.max(0, Math.floor(Number(b.quantity) || 0));

  const v = await loadOwnedVendor(req.user.sub);
  if (!v) return res.status(400).json({ error: 'Create your vendor store first.' });

  // Category: by id if given; otherwise left null (admin-curated list).
  let categoryId = null;
  if (b.categoryId) {
    const { rows: catRows } = await pool.query('select id from categories where id = $1', [b.categoryId]);
    categoryId = catRows[0]?.id || null;
  }

  // Availability derives from quantity unless explicitly provided.
  const availability = b.availability
    ? (AVAILABILITY_TO_DB[b.availability] || 'in_stock')
    : availabilityForQty(quantity);

  const slug = `${slugify(b.name)}-${Date.now().toString(36).slice(-5)}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `insert into plants (vendor_id, category_id, name, slug, description, price, compare_at_price,
                           availability, quantity, light_requirement, watering_requirement,
                           difficulty, size, indoor_outdoor, attributes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
      [v.id, categoryId, b.name.trim(), slug, b.description || null, price,
       b.compareAtPrice ? Number(b.compareAtPrice) : null,
       availability, quantity,
       b.light || null, b.water || null, b.difficulty || null, b.size || null,
       b.indoorOutdoor || null,
       JSON.stringify(b.attributes || {})]
    );
    const plantId = rows[0].id;

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : (b.image || null);
    if (imageUrl) {
      await client.query(
        'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,0,true)',
        [plantId, imageUrl]
      );
    }

    await client.query('COMMIT');
    const full = await loadPlantFull(plantId);
    res.status(201).json(plantJson(full));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// -------------------------------------------------------------------------
// PATCH /api/my-plants/:id — update own listing (multipart with "image", or JSON)
// -------------------------------------------------------------------------
router.patch('/:id', ...vendorOnly, uploadImage, ah(async (req, res) => {
  const b = req.body || {};
  const plant = await loadOwnedPlant(req.params.id, req.user.sub);
  if (!plant) return res.status(404).json({ error: 'Plant not found (or not yours).' });

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };

  if (b.name !== undefined && String(b.name).trim()) bind('name', String(b.name).trim());
  if (b.description !== undefined) bind('description', b.description);
  if (b.price !== undefined) {
    const price = Number(b.price);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: 'Price must be a non-negative number.' });
    }
    bind('price', price);
  }
  if (b.compareAtPrice !== undefined) {
    const cap = b.compareAtPrice === null || b.compareAtPrice === '' ? null : Number(b.compareAtPrice);
    if (cap !== null && (!Number.isFinite(cap) || cap < 0)) {
      return res.status(400).json({ error: 'compareAtPrice must be a non-negative number or null.' });
    }
    bind('compare_at_price', cap);
  }
  if (b.quantity !== undefined) {
    const qty = Math.max(0, Math.floor(Number(b.quantity) || 0));
    bind('quantity', qty);
    if (b.availability === undefined) bind('availability', availabilityForQty(qty));
  }
  if (b.availability !== undefined) bind('availability', AVAILABILITY_TO_DB[b.availability] || 'in_stock');
  if (b.light !== undefined) bind('light_requirement', b.light);
  if (b.water !== undefined) bind('watering_requirement', b.water);
  if (b.difficulty !== undefined) bind('difficulty', b.difficulty);
  if (b.size !== undefined) bind('size', b.size);
  if (b.indoorOutdoor !== undefined) bind('indoor_outdoor', b.indoorOutdoor);
  if (b.categoryId !== undefined) {
    let categoryId = null;
    if (b.categoryId) {
      const { rows: catRows } = await pool.query('select id from categories where id = $1', [b.categoryId]);
      categoryId = catRows[0]?.id || null;
    }
    bind('category_id', categoryId);
  }
  if (b.attributes !== undefined) bind('attributes', JSON.stringify(b.attributes));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (sets.length) {
      params.push(plant.id);
      await client.query(`update plants set ${sets.join(', ')} where id = $${params.length}`, params);
    }

    // Replace the primary image if a new file (or explicit URL) was sent.
    if (req.file) {
      await client.query('delete from plant_images where plant_id = $1 and is_primary', [plant.id]);
      await client.query(
        'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,0,true)',
        [plant.id, `/uploads/${req.file.filename}`]
      );
    } else if (b.image !== undefined) {
      await client.query('delete from plant_images where plant_id = $1 and is_primary', [plant.id]);
      if (b.image) {
        await client.query(
          'insert into plant_images (plant_id, url, sort_order, is_primary) values ($1,$2,0,true)',
          [plant.id, b.image]
        );
      }
    }

    await client.query('COMMIT');
    const full = await loadPlantFull(plant.id);
    res.json(plantJson(full));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// -------------------------------------------------------------------------
// DELETE /api/my-plants/:id — remove own listing
// -------------------------------------------------------------------------
router.delete('/:id', ...vendorOnly, ah(async (req, res) => {
  const plant = await loadOwnedPlant(req.params.id, req.user.sub);
  if (!plant) return res.status(404).json({ error: 'Plant not found (or not yours).' });
  await pool.query('delete from plants where id = $1', [plant.id]);
  res.json({ ok: true });
}));

export default router;
