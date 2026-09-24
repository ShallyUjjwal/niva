import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// Every /api/admin route requires an authenticated admin.
router.use(requireAuth, requireRole('admin'));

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
  const { rows: plantRows } = await pool.query('select count(*)::int as n from plants');
  const { rows: enquiryRows } = await pool.query('select count(*)::int as n from enquiries');
  const { rows: reviewRows } = await pool.query('select count(*)::int as n from reviews');
  const { rows: cityRows } = await pool.query('select count(*)::int as n from cities');
  const { rows: societyRows } = await pool.query('select count(*)::int as n from societies');
  const { rows: pendingOrders } = await pool.query(
    "select count(*)::int as n from orders where status = 'pending'"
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
    plants: plantRows[0].n,
    enquiries: enquiryRows[0].n,
    reviews: reviewRows[0].n,
    cities: cityRows[0].n,
    societies: societyRows[0].n,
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
// Admin plant management — GET (all), POST (create), PATCH (edit)
// DELETE already exists below (/plants/:id).
// -------------------------------------------------------------------------
router.get('/plants', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(p.name ilike $${params.length} or v.business_name ilike $${params.length})`);
  }
  if (req.query.vendor) { params.push(req.query.vendor); where.push(`v.slug = $${params.length}`); }
  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select p.id, p.name, p.slug, p.price, p.quantity, p.availability, p.created_at,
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
    description: p.description, light: p.light_requirement, water: p.watering_requirement,
    difficulty: p.difficulty, size: p.size,
  })));
}));

const AVAILABILITY_TO_DB = { in_stock: 'in_stock', low_stock: 'low_stock', out_of_stock: 'out_of_stock' };
function availabilityForQty(qty) {
  if (qty <= 0) return 'out_of_stock';
  if (qty <= 5) return 'low_stock';
  return 'in_stock';
}

router.post('/plants', ah(async (req, res) => {
  const b = req.body || {};
  if (!b.name || !String(b.name).trim()) return res.status(400).json({ error: 'Name is required.' });
  const price = Number(b.price);
  if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Price must be a non-negative number.' });
  if (!b.vendorId) return res.status(400).json({ error: 'A vendor is required — pick which store sells this plant.' });
  const { rows: vRows } = await pool.query('select id from vendors where id = $1', [b.vendorId]);
  if (!vRows[0]) return res.status(400).json({ error: 'Vendor not found.' });

  const quantity = Math.max(0, Math.floor(Number(b.quantity) || 0));
  let categoryId = null;
  if (b.categoryId) {
    const { rows: cRows } = await pool.query('select id from categories where id = $1', [b.categoryId]);
    categoryId = cRows[0]?.id || null;
  }
  const availability = b.availability ? (AVAILABILITY_TO_DB[b.availability] || 'in_stock') : availabilityForQty(quantity);
  const slug = `${String(b.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-5)}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `insert into plants (vendor_id, category_id, name, slug, description, price,
                           availability, quantity, light_requirement, watering_requirement,
                           difficulty, size, indoor_outdoor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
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
    await client.query('COMMIT');
    res.status(201).json({ ok: true, id: plantId });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

router.patch('/plants/:id', ah(async (req, res) => {
  const b = req.body || {};
  const { rows: found } = await pool.query('select id from plants where id = $1', [req.params.id]);
  if (!found[0]) return res.status(404).json({ error: 'Plant not found.' });

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (b.name !== undefined && String(b.name).trim()) bind('name', String(b.name).trim());
  if (b.description !== undefined) bind('description', b.description);
  if (b.price !== undefined) {
    const price = Number(b.price);
    if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Price must be a non-negative number.' });
    bind('price', price);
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
      const { rows: cRows } = await pool.query('select id from categories where id = $1', [b.categoryId]);
      categoryId = cRows[0]?.id || null;
    }
    bind('category_id', categoryId);
  }
  if (!sets.length && b.image === undefined) return res.status(400).json({ error: 'No valid fields to update.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (sets.length) {
      params.push(found[0].id);
      await client.query(`update plants set ${sets.join(', ')} where id = $${params.length}`, params);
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
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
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
// -------------------------------------------------------------------------
router.patch('/users/:id/role', ah(async (req, res) => {
  const role = req.body?.role;
  if (!['customer', 'vendor', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Role must be customer, vendor, or admin.' });
  }
  if (req.params.id === req.user.sub && role !== 'admin') {
    return res.status(409).json({ error: 'You cannot demote your own admin account.' });
  }
  const { rowCount } = await pool.query('update users set role = $1 where id = $2', [role, req.params.id]);
  if (!rowCount) return res.status(404).json({ endpoint: 'not found', error: 'User not found.' });
  res.json({ ok: true });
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
            (select count(*)::int from plants p where p.vendor_id = v.id) as plants_count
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
router.patch('/vendors/:slug/status', ah(async (req, res) => {
  const status = req.body?.status;
  if (!['pending', 'approved', 'rejected', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'status must be pending, approved, rejected, or suspended.' });
  }
  const { rows } = await pool.query(
    `update vendors set verification_status = $1::verification_status,
        verified_at = case when $1::text = 'approved' then now() else verified_at end
     where slug = $2 returning slug, verification_status`,
    [status, req.params.slug]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Vendor not found.' });
  res.json({ ok: true, slug: rows[0].slug, verificationStatus: rows[0].verification_status });
}));

// -------------------------------------------------------------------------
// DELETE /api/admin/plants/:id — remove any listing (kept from original)
// -------------------------------------------------------------------------
router.delete('/plants/:id', ah(async (req, res) => {
  const { rowCount } = await pool.query('delete from plants where id = $1', [req.params.id]);
  if (!rowCount) return res.status(404).json({ error: 'Plant not found.' });
  res.json({ ok: true });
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
// Categories management
// -------------------------------------------------------------------------

router.get('/categories', ah(async (req, res) => {
  const { rows } = await pool.query(
    `select c.*, (select count(*)::int from plants p where p.category_id = c.id) as plants_count
     from categories c order by c.sort_order`
  );
  res.json(rows.map(c => ({
    id: c.id, name: c.name, slug: c.slug, description: c.description,
    icon: c.icon, sortOrder: c.sort_order, plantsCount: c.plants_count,
  })));
}));

router.post('/categories', ah(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Category name is required.' });
  const slug = (b.slug || b.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (!slug) return res.status(400).json({ error: 'Could not derive a slug from the name.' });

  const { rows } = await pool.query(
    `insert into categories (name, slug, description, icon, sort_order)
     values ($1,$2,$3,$4,$5) returning *`,
    [b.name.trim(), slug, b.description || null, b.icon || null, Number(b.sortOrder) || 0]
  );
  const c = rows[0];
  res.status(201).json({
    id: c.id, name: c.name, slug: c.slug, description: c.description,
    icon: c.icon, sortOrder: c.sort_order, plantsCount: 0,
  });
}));

router.patch('/categories/:id', ah(async (req, res) => {
  const b = req.body || {};
  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (b.name !== undefined) bind('name', b.name);
  if (b.description !== undefined) bind('description', b.description);
  if (b.icon !== undefined) bind('icon', b.icon);
  if (b.sortOrder !== undefined) bind('sort_order', Number(b.sortOrder));
  if (!sets.length) return res.status(400).json({ error: 'No valid fields to update.' });
  params.push(req.params.id);
  const { rows } = await pool.query(`update categories set ${sets.join(', ')} where id = $${params.length} returning *`, params);
  if (!rows[0]) return res.status(404).json({ error: 'Category not found.' });
  const c = rows[0];
  res.json({
    id: c.id, name: c.name, slug: c.slug, description: c.description,
    icon: c.icon, sortOrder: c.sort_order,
  });
}));

router.delete('/categories/:id', ah(async (req, res) => {
  // category_id is set null on plants via FK on-delete
  const { rowCount } = await pool.query('delete from categories where id = $1', [req.params.id]);
  if (!rowCount) return res.status(404).json({ error: 'Category not found.' });
  res.json({ ok: true });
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

router.post('/community/:id/moderate', ah(async (req, res) => {
  const status = req.body.status;
  if (!['visible', 'hidden'].includes(status)) {
    return res.status(400).json({ error: "status must be 'visible' or 'hidden'." });
  }
  const { rows } = await pool.query(
    'update community_posts set moderation_status = $2 where id = $1::uuid returning id, moderation_status as "moderationStatus"',
    [req.params.id, status]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Post not found.' });
  res.json(rows[0]);
}));

export default router;
