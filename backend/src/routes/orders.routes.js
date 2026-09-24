import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

const DELIVERY_TYPES = ['pickup', 'delivery'];
const PAYMENT_METHODS = ['cod', 'upi', 'card', 'netbanking'];

// Which status transitions a vendor/admin may perform.
const ALLOWED_TRANSITIONS = {
  pending: ['accepted', 'declined', 'cancelled'],
  accepted: ['preparing', 'cancelled', 'declined'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'completed', 'cancelled'],
  out_for_delivery: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  declined: [],
};

// Availability recompute after stock changes.
function availabilityForQty(qty) {
  if (qty <= 0) return 'out_of_stock';
  if (qty <= 5) return 'low_stock';
  return 'in_stock';
}

async function loadOrderWithItems(orderId) {
  const { rows } = await pool.query(
    `select o.*, v.slug as vendor_slug, v.business_name, u.full_name as customer_name,
            u.phone as customer_phone, u.email as customer_email
     from orders o
     join vendors v on v.id = o.vendor_id
     join users u on u.id = o.customer_id
     where o.id = $1`,
    [orderId]
  );
  if (!rows[0]) return null;
  const items = await pool.query(
    `select oi.*, pi.url as plant_image
     from order_items oi
     left join plant_images pi on pi.plant_id = oi.plant_id and pi.is_primary
     where oi.order_id = $1 order by oi.id`,
    [orderId]
  );
  return { ...rows[0], items: items.rows };
}

function orderToJson(o) {
  return {
    id: o.id,
    customerId: o.customer_id,
    customerName: o.customer_name,
    customerPhone: o.customer_phone,
    customerEmail: o.customer_email,
    vendorId: o.vendor_id,
    vendorSlug: o.vendor_slug,
    vendorName: o.business_name,
    status: o.status,
    deliveryType: o.delivery_type,
    deliveryAddress: o.delivery_address,
    subtotal: Number(o.subtotal),
    totalAmount: Number(o.total_amount),
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    paymentReference: o.payment_reference,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    items: (o.items || []).map(i => ({
      id: i.id,
      plantId: i.plant_id,
      plantName: i.plant_name_snapshot,
      unitPrice: Number(i.unit_price),
      quantity: i.quantity,
      subtotal: Number(i.subtotal),
      image: i.plant_image,
    })),
  };
}

// -------------------------------------------------------------------------
// POST /api/orders — checkout. Splits the cart into one order per vendor,
// validates stock with row locks, decrements inventory, records payment.
// Body: { items:[{plantId, quantity}], deliveryType, deliveryAddress,
//         deliverySocietyId?, paymentMethod }
// -------------------------------------------------------------------------
router.post('/', requireAuth, ah(async (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items.filter(i => i && i.plantId && i.quantity > 0) : [];
  if (!items.length) return res.status(400).json({ error: 'Your order is empty.' });
  if (items.length > 50) return res.status(400).json({ error: 'Too many items in one order.' });

  const deliveryType = DELIVERY_TYPES.includes(b.deliveryType) ? b.deliveryType : 'delivery';
  const paymentMethod = PAYMENT_METHODS.includes(b.paymentMethod) ? b.paymentMethod : 'cod';
  if (deliveryType === 'delivery' && !b.deliveryAddress) {
    return res.status(400).json({ error: 'A delivery address is required for delivery orders.' });
  }

  // Clients may send the address as a structured object; orders always store
  // a single human-readable line, e.g. "Asha Verma, A-402, Green Meadows, Bengaluru 560001 · 9876543210".
  const normalizeAddress = (addr) => {
    if (typeof addr === 'string') return addr.trim();
    if (addr && typeof addr === 'object') {
      const a = addr;
      const parts = [a.name, a.line1 || a.line, a.line2, a.city, a.pincode || a.zip].filter(Boolean).map(String);
      const line = parts.join(', ');
      return a.phone ? `${line} · ${String(a.phone)}` : line;
    }
    return '';
  };
  const deliveryAddress = deliveryType === 'delivery' ? normalizeAddress(b.deliveryAddress) : '';
  if (deliveryType === 'delivery' && !deliveryAddress) {
    return res.status(400).json({ error: 'A delivery address is required for delivery orders.' });
  }

  // PAYMENTS: with no payment gateway credentials configured, non-COD
  // payments are recorded in safe TEST MODE (marked paid with a test
  // reference). When a real gateway is configured via env vars, this is
  // where the gateway order/verification flow slots in — the schema
  // already carries payment_method / payment_reference / payment_status.
  const paymentsLive = Boolean(process.env.PAYMENTS_LIVE === 'true');
  const simulatedPaid = !paymentsLive && paymentMethod !== 'cod';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock every requested plant row up-front (stable ordering avoids deadlocks).
    const ids = items.map(i => String(i.plantId)).sort();
    const { rows: locked } = await client.query(
      `select p.id, p.name, p.price, p.quantity, p.availability, p.vendor_id,
              v.slug as vendor_slug, v.business_name, v.verification_status, v.user_id as vendor_user_id
       from plants p join vendors v on v.id = p.vendor_id
       where p.id = any($1::uuid[]) order by p.id for update`,
      [ids]
    );

    const byId = new Map(locked.map(r => [r.id, r]));
    for (const item of items) {
      const p = byId.get(String(item.plantId));
      if (!p) { throw Object.assign(new Error('One of the plants no longer exists.'), { status: 404 }); }
      if (p.verification_status !== 'approved') {
        throw Object.assign(new Error(`"${p.name}" is not currently available for sale.`), { status: 409 });
      }
      if (p.availability === 'out_of_stock' || p.quantity < item.quantity) {
        throw Object.assign(new Error(`Only ${p.quantity} left of "${p.name}".`), { status: 409 });
      }
    }

    // Group into per-vendor orders.
    const byVendor = new Map();
    for (const item of items) {
      const p = byId.get(String(item.plantId));
      if (!byVendor.has(p.vendor_id)) byVendor.set(p.vendor_id, { vendor: p, items: [] });
      byVendor.get(p.vendor_id).items.push({ plant: p, qty: Math.floor(item.quantity) });
    }

    const created = [];
    for (const [vendorId, group] of byVendor) {
      const subtotal = group.items.reduce((s, gi) => s + Number(gi.plant.price) * gi.qty, 0);
      const { rows: orderRows } = await client.query(
        `insert into orders (customer_id, vendor_id, status, delivery_type, delivery_address,
                             delivery_society_id, subtotal, total_amount, payment_status, payment_method, payment_reference)
         values ($1,$2,'pending',$3,$4,$5,$6,$6,$7,$8,$9) returning id`,
        [
          req.user.sub, vendorId, deliveryType,
          deliveryType === 'delivery' ? deliveryAddress : null,
          b.deliverySocietyId || null,
          subtotal,
          simulatedPaid ? 'paid' : 'pending',
          paymentMethod,
          simulatedPaid ? `test_${randomBytes(8).toString('hex')}` : null,
        ]
      );
      const orderId = orderRows[0].id;

      for (const gi of group.items) {
        await client.query(
          `insert into order_items (order_id, plant_id, plant_name_snapshot, unit_price, quantity)
           values ($1,$2,$3,$4,$5)`,
          [orderId, gi.plant.id, gi.plant.name, gi.plant.price, gi.qty]
        );
        const newQty = gi.plant.quantity - gi.qty;
        await client.query(
          'update plants set quantity = $1, availability = $2 where id = $3',
          [newQty, availabilityForQty(newQty), gi.plant.id]
        );
      }

      const full = await loadOrderWithItemsOn(client, orderId);
      created.push(orderToJson(full));
    }

    // Remove purchased items from the customer's persisted cart.
    await client.query(
      `delete from cart_items where cart_id = (select id from carts where customer_id = $1)
       and plant_id = any($2::uuid[])`,
      [req.user.sub, ids]
    );

    await client.query('COMMIT');
    res.status(201).json({ orders: created });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err.status ? Object.assign(err, { expose: true }) : err;
  } finally {
    client.release();
  }
}));

async function loadOrderWithItemsOn(client, orderId) {
  const { rows } = await client.query(
    `select o.*, v.slug as vendor_slug, v.business_name
     from orders o join vendors v on v.id = o.vendor_id
     where o.id = $1`,
    [orderId]
  );
  const items = await client.query(
    'select * from order_items where order_id = $1 order by id',
    [orderId]
  );
  return { ...rows[0], items: items.rows };
}

// -------------------------------------------------------------------------
// GET /api/orders/mine — the customer's own order history
// -------------------------------------------------------------------------
router.get('/mine', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query(
    `select o.id from orders o where o.customer_id = $1 order by o.created_at desc`,
    [req.user.sub]
  );
  const orders = [];
  for (const r of rows) orders.push(orderToJson(await loadOrderWithItems(r.id)));
  res.json(orders);
}));

// -------------------------------------------------------------------------
// GET /api/orders/vendor — orders received by the logged-in vendor's store
// -------------------------------------------------------------------------
router.get('/vendor', requireAuth, requireRole('vendor'), ah(async (req, res) => {
  const { rows: vRows } = await pool.query('select id from vendors where user_id = $1', [req.user.sub]);
  if (!vRows[0]) return res.json([]);
  const { rows } = await pool.query(
    'select id from orders where vendor_id = $1 order by (status = \'pending\') desc, created_at desc',
    [vRows[0].id]
  );
  const orders = [];
  for (const r of rows) orders.push(orderToJson(await loadOrderWithItems(r.id)));
  res.json(orders);
}));

// -------------------------------------------------------------------------
// GET /api/orders/:id — customer owner, store owner, or admin
// -------------------------------------------------------------------------
router.get('/:id', requireAuth, ah(async (req, res) => {
  const order = await loadOrderWithItems(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  if (req.user.role === 'admin' || order.customer_id === req.user.sub) {
    return res.json(orderToJson(order));
  }
  const { rows: vRows } = await pool.query(
    'select id from vendors where id = $1 and user_id = $2',
    [order.vendor_id, req.user.sub]
  );
  if (vRows[0]) return res.json(orderToJson(order));

  res.status(403).json({ error: 'You do not have access to this order.' });
}));

// -------------------------------------------------------------------------
// PATCH /api/orders/:id/status — vendor (own store) or admin. Restocks on
// cancellation/decline unless the order was already completed.
// Body: { status }
// -------------------------------------------------------------------------
router.patch('/:id/status', requireAuth, ah(async (req, res) => {
  const next = req.body?.status;
  const order = await loadOrderWithItems(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  // Permission: admin, the customer (cancel own pending/accepted only), or vendor owner.
  let actor = 'forbidden';
  if (req.user.role === 'admin') actor = 'admin';
  else if (order.customer_id === req.user.sub) actor = 'customer';
  else {
    const { rows: vRows } = await pool.query(
      'select id from vendors where id = $1 and user_id = $2',
      [order.vendor_id, req.user.sub]
    );
    if (vRows[0]) actor = 'vendor';
  }
  if (actor === 'forbidden') return res.status(403).json({ error: 'You do not have access to this order.' });

  if (!ALLOWED_TRANSITIONS[order.status]?.includes(next)) {
    return res.status(409).json({ error: `Cannot move an order from "${order.status}" to "${next}".` });
  }
  if (actor === 'customer' && !(next === 'cancelled' && ['pending', 'accepted'].includes(order.status))) {
    return res.status(403).json({ error: 'Customers can only cancel pending or accepted orders.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('update orders set status = $1 where id = $2', [next, order.id]);

    if (['cancelled', 'declined'].includes(next) && !['cancelled', 'declined', 'completed'].includes(order.status)) {
      for (const item of order.items) {
        if (!item.plant_id) continue;
        const { rows: pRows } = await client.query(
          'select quantity from plants where id = $1 for update',
          [item.plant_id]
        );
        if (!pRows[0]) continue;
        const newQty = pRows[0].quantity + item.quantity;
        await client.query(
          'update plants set quantity = $1, availability = $2 where id = $3',
          [newQty, availabilityForQty(newQty), item.plant_id]
        );
      }
      await client.query(
        `update orders set payment_status = case when payment_status = 'paid' then 'refunded' else payment_status end
         where id = $1`,
        [order.id]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.json(orderToJson(await loadOrderWithItems(order.id)));
}));

// -------------------------------------------------------------------------
// POST /api/orders/:id/pay — settle a pending payment.
// Safe test mode until a real gateway is configured (see PAYMENTS note above).
// -------------------------------------------------------------------------
router.post('/:id/pay', requireAuth, ah(async (req, res) => {
  const order = await loadOrderWithItems(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.customer_id !== req.user.sub) {
    return res.status(403).json({ error: 'Only the customer can pay for this order.' });
  }
  if (order.payment_status === 'paid') return res.json(orderToJson(order));
  if (order.payment_status !== 'pending') {
    return res.status(409).json({ error: `Payment is ${order.payment_status}; cannot be paid now.` });
  }
  if (['cancelled', 'declined'].includes(order.status)) {
    return res.status(409).json({ error: 'This order is no longer active.' });
  }

  const paymentsLive = process.env.PAYMENTS_LIVE === 'true';
  const reference = paymentsLive
    ? `live_${randomBytes(8).toString('hex')}` // replaced by real gateway reference when integrated
    : `test_${randomBytes(8).toString('hex')}`;

  await pool.query(
    `update orders set payment_status = 'paid', payment_method = coalesce(payment_method, 'upi'), payment_reference = $1
     where id = $2`,
    [reference, order.id]
  );
  res.json(orderToJson(await loadOrderWithItems(order.id)));
}));

export default router;
