import { Router } from 'express';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import { resolvePlantId } from '../utils/resolvePlant.js';

const router = Router();

const cust = [requireAuth];

// ===========================================================================
// CART
// ===========================================================================

async function getOrCreateCart(client, customerId) {
  const { rows } = await client.query(
    `insert into carts (customer_id) values ($1)
     on conflict (customer_id) do update set customer_id = excluded.customer_id
     returning id`,
    [customerId]
  );
  return rows[0].id;
}

// GET /api/account/cart — current cart with live prices/availability
router.get('/cart', ...cust, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select ci.id, ci.plant_id, ci.quantity,
            p.name, p.price, p.compare_at_price, p.availability, p.quantity as stock_qty,
            v.slug as vendor_slug, v.business_name as vendor_name,
            pi.url as image
     from carts c
     join cart_items ci on ci.cart_id = c.id
     join plants p on p.id = ci.plant_id
     join vendors v on v.id = p.vendor_id
     left join plant_images pi on pi.plant_id = p.id and pi.is_primary
     where c.customer_id = $1 and p.archived_at is null
     order by ci.added_at desc`,
    [req.user.sub]
  );

  res.json(rows.map(r => ({
    id: r.plant_id,
    itemId: r.id,
    name: r.name,
    price: Number(r.price),
    compareAtPrice: r.compare_at_price == null ? null : Number(r.compare_at_price),
    availability: r.availability,
    stockQty: r.stock_qty,
    quantity: r.quantity,
    vendorSlug: r.vendor_slug,
    vendorName: r.vendor_name,
    image: r.image,
  })));
}));

// POST /api/account/cart/items — add or increment { plantId, quantity }
router.post('/cart/items', ...cust, ah(async (req, res) => {
  const b = req.body || {};
  if (typeof b.plantId !== 'string' && typeof b.plantId !== 'number') {
    return res.status(400).json({ error: 'plantId is required.' });
  }
  const qty = Math.floor(Number(b.quantity ?? 1));
  if (!Number.isFinite(qty) || qty < 1 || qty > 99) {
    return res.status(400).json({ error: 'quantity must be a whole number between 1 and 99.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cartId = await getOrCreateCart(client, req.user.sub);

    const plantUuid = await resolvePlantId(pool, b.plantId);
    if (!plantUuid) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Plant not found.' });
    }

    const { rows: plantRows } = await client.query(
      `select p.quantity, p.availability, p.archived_at, v.verification_status
       from plants p join vendors v on v.id = p.vendor_id
       where p.id = $1 for update`,
      [plantUuid]
    );
    const plant = plantRows[0];
    if (!plant) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Plant not found.' }); }
    // Archived listings are kept (so a restore is lossless) but are not for
    // sale: the cart is the last place a stale reference could still be bought.
    if (plant.archived_at) {
      await client.query('ROLLBACK');
      return res.status(409).json({ code: 'LISTING_ARCHIVED', error: 'This listing is no longer available.' });
    }
    if (plant.verification_status !== 'approved' || plant.availability === 'out_of_stock' || plant.quantity < 1) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This plant is currently unavailable.' });
    }

    const { rows: existing } = await client.query(
      'select id, quantity from cart_items where cart_id = $1 and plant_id = $2 for update',
      [cartId, plantUuid]
    );

    let newQty;
    if (existing[0]) {
      newQty = Math.min(existing[0].quantity + qty, plant.quantity);
      await client.query('update cart_items set quantity = $1 where id = $2', [newQty, existing[0].id]);
    } else {
      newQty = Math.min(qty, plant.quantity);
      await client.query(
        'insert into cart_items (cart_id, plant_id, quantity) values ($1,$2,$3)',
        [cartId, plantUuid, newQty]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ok: true, quantity: newQty });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// PATCH /api/account/cart/items/:plantId — set quantity (0 removes)
router.patch('/cart/items/:plantId', ...cust, ah(async (req, res) => {
  const plantUuid = await resolvePlantId(pool, req.params.plantId);
  if (!plantUuid) return res.status(404).json({ error: 'Plant not found.' });
  const qty = Math.floor(Number(req.body?.quantity));
  if (!Number.isFinite(qty) || qty < 0 || qty > 99) {
    return res.status(400).json({ error: 'quantity must be between 0 and 99.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cartId = await getOrCreateCart(client, req.user.sub);

    if (qty === 0) {
      await client.query(
        `delete from cart_items
         where cart_id = $1 and plant_id = $2`,
        [cartId, plantUuid]
      );
      await client.query('COMMIT');
      return res.json({ ok: true, removed: true });
    }

    const { rows: plantRows } = await client.query(
      'select quantity from plants where id = $1',
      [plantUuid]
    );
    if (!plantRows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Plant not found.' }); }

    const newQty = Math.min(qty, plantRows[0].quantity);
    await client.query(
      `update cart_items set quantity = $1
       where cart_id = $2 and plant_id = $3`,
      [newQty, cartId, plantUuid]
    );
    await client.query('COMMIT');
    res.json({ ok: true, quantity: newQty });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// DELETE /api/account/cart/items/:plantId
router.delete('/cart/items/:plantId', ...cust, ah(async (req, res) => {
  const plantUuid = await resolvePlantId(pool, req.params.plantId);
  if (!plantUuid) return res.status(404).json({ error: 'Plant not found.' });
  await pool.query(
    `delete from cart_items
     where cart_id = (select id from carts where customer_id = $1) and plant_id = $2`,
    [req.user.sub, plantUuid]
  );
  res.json({ ok: true });
}));

// ===========================================================================
// WISHLIST
// ===========================================================================

// GET /api/account/wishlist
router.get('/wishlist', ...cust, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select p.id, p.name, p.price, p.compare_at_price, p.availability,
            v.slug as vendor_slug, v.business_name as vendor_name,
            pi.url as image
     from wishlists w
     join plants p on p.id = w.plant_id
     join vendors v on v.id = p.vendor_id
     left join plant_images pi on pi.plant_id = p.id and pi.is_primary
     where w.customer_id = $1 and p.archived_at is null
     order by w.created_at desc`,
    [req.user.sub]
  );
  res.json(rows.map(r => ({
    id: r.id,
    name: r.name,
    price: Number(r.price),
    compareAtPrice: r.compare_at_price == null ? null : Number(r.compare_at_price),
    availability: r.availability,
    vendorSlug: r.vendor_slug,
    vendorName: r.vendor_name,
    image: r.image,
  })));
}));

// DELETE /api/account/wishlist — clear the customer's entire wishlist
router.delete('/wishlist', ...cust, ah(async (req, res) => {
  await pool.query('delete from wishlists where customer_id = $1', [req.user.sub]);
  res.json({ ok: true });
}));

// POST /api/account/wishlist/:plantId — toggle (plantId may be UUID or slug)
router.post('/wishlist/:plantId', ...cust, ah(async (req, res) => {
  const plantUuid = await resolvePlantId(pool, req.params.plantId);
  if (!plantUuid) return res.status(404).json({ error: 'Plant not found.' });

  // Removing a saved listing must always be possible — including one archived
  // after it was saved — so the "already saved" branch comes first. Hidden
  // rows are kept on archive precisely so a restore brings the item back.
  const { rows: existing } = await pool.query(
    'select plant_id from wishlists where customer_id = $1 and plant_id = $2',
    [req.user.sub, plantUuid]
  );
  if (existing[0]) {
    await pool.query(
      'delete from wishlists where customer_id = $1 and plant_id = $2',
      [req.user.sub, plantUuid]
    );
    return res.json({ ok: true, wishlisted: false });
  }

  const { rows: active } = await pool.query(
    'select id from plants where id = $1 and archived_at is null',
    [plantUuid]
  );
  if (!active[0]) {
    return res.status(409).json({ code: 'LISTING_ARCHIVED', error: 'This listing is no longer available.' });
  }

  await pool.query(
    `insert into wishlists (customer_id, plant_id) values ($1, $2)
     on conflict (customer_id, plant_id) do nothing`,
    [req.user.sub, plantUuid]
  );
  res.json({ ok: true, wishlisted: true });
}));

// GET /api/account/wishlist/ids — lightweight id list for heart states
router.get('/wishlist/ids', ...cust, ah(async (req, res) => {
  // Only listings that can still be opened get a filled heart; an archived
  // listing has no reachable PDP, so showing it as saved would be a dead link.
  const { rows } = await pool.query(
    `select w.plant_id from wishlists w
       join plants p on p.id = w.plant_id
      where w.customer_id = $1 and p.archived_at is null`,
    [req.user.sub]
  );
  res.json(rows.map(r => r.plant_id));
}));

// ===========================================================================
// ADDRESSES
// ===========================================================================

// GET /api/account/addresses
router.get('/addresses', ...cust, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select * from addresses where customer_id = $1 order by is_default desc, created_at desc`,
    [req.user.sub]
  );
  res.json(rows.map(a => ({
    id: a.id, label: a.label, recipientName: a.recipient_name, phone: a.phone,
    flatTower: a.flat_tower, society: a.society, city: a.city, pincode: a.pincode,
    isDefault: a.is_default,
  })));
}));

// POST /api/account/addresses
router.post('/addresses', ...cust, ah(async (req, res) => {
  const b = req.body || {};
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const flatTower = text(b.flatTower);
  const city = text(b.city);
  if (!flatTower || !city) {
    return res.status(400).json({ error: 'Flat/tower and city are required.' });
  }
  if (flatTower.length > 200 || city.length > 120) {
    return res.status(400).json({ error: 'Address fields are too long.' });
  }
  for (const key of ['label', 'recipientName', 'phone', 'society', 'pincode']) {
    if (b[key] !== undefined && b[key] !== null && typeof b[key] !== 'string') {
      return res.status(400).json({ error: `${key} must be text.` });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: countRows } = await client.query(
      'select count(*)::int as n from addresses where customer_id = $1',
      [req.user.sub]
    );
    const makeDefault = b.isDefault || countRows[0].n === 0;
    if (makeDefault) {
      await client.query('update addresses set is_default = false where customer_id = $1', [req.user.sub]);
    }
    const { rows } = await client.query(
      `insert into addresses (customer_id, label, recipient_name, phone, flat_tower, society, city, pincode, is_default)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      [req.user.sub, text(b.label) || null, text(b.recipientName) || null, text(b.phone) || null,
       flatTower, text(b.society) || null, city, text(b.pincode) || null, makeDefault]
    );
    await client.query('COMMIT');
    const a = rows[0];
    res.status(201).json({
      id: a.id, label: a.label, recipientName: a.recipient_name, phone: a.phone,
      flatTower: a.flat_tower, society: a.society, city: a.city, pincode: a.pincode,
      isDefault: a.is_default,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// DELETE /api/account/addresses/:id
router.delete('/addresses/:id', ...cust, ah(async (req, res) => {
  const { rowCount } = await pool.query(
    'delete from addresses where id = $1 and customer_id = $2',
    [req.params.id, req.user.sub]
  );
  if (!rowCount) return res.status(404).json({ error: 'Address not found.' });
  res.json({ ok: true });
}));

export default router;
