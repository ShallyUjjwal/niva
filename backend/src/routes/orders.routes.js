import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { pool } from '../db.js';
import { ah, requireAuth, requireRole } from '../middleware/auth.js';
import { orderLimiter } from '../middleware/rateLimit.js';
import { computeTotals, allocatePaise, rupeesToPaise, paiseToRupees } from '../pricing.js';
import {
  buildIdentifierIndex, resolveIdentifier, ambiguousIdentifierError,
} from '../catalog/listingIdentity.js';
import { availabilityForQty } from '../catalog/availability.js';
// The order lifecycle (allowed transitions + open-order statuses derived from
// them) lives in one module so the plant-archive guard cannot drift from the
// transitions actually enforced here.
import { ALLOWED_TRANSITIONS, CUSTOMER_CANCELLABLE } from '../orders/lifecycle.js';
import { auditFailure, auditSuccess } from '../services/adminAudit.js';
import { recordOrderFinancials, markOrderPaid, voidUnpaidOrderFinancials } from '../services/finance.js';
import { isPaymentDemoModeEnabled, paymentsConfigured } from '../services/payments/index.js';

const router = Router();

const DELIVERY_TYPES = ['pickup', 'delivery'];
const PAYMENT_METHODS = ['cod', 'upi', 'card', 'netbanking'];

// Cart items may carry either a canonical plant UUID or a seeded catalog
// slug (e.g. 'monstera-deliciosa', 'seed-sweet-basil') — same convention as
// GET /api/plants/:id. Both resolve to real rows before anything is written.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_LINE_QTY = 99;
const MAX_TOTAL_QTY = 999;

// Normalise order input. Two properties matter for integrity:
//   • duplicate lines for the same plant are merged, so `qty 6 + qty 6` can
//     never pass a stock check of 10 separately and oversell the listing; and
//   • quantities must be whole numbers in range — `0.5`, `-1` or `"abc"`
//     used to become 0/NaN rows or silently disappear.
function parseOrderItems(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: 'Your order is empty.' };
  }
  if (raw.length > 50) return { error: 'Too many items in one order.' };

  const byIdent = new Map();
  for (const entry of raw) {
    if (!entry || (typeof entry.plantId !== 'string' && typeof entry.plantId !== 'number')) {
      return { error: 'Each order item needs a plantId.' };
    }
    const ident = String(entry.plantId).trim();
    if (!ident || ident.length > 120) return { error: 'Invalid plant identifier.' };
    const qty = Number(entry.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_LINE_QTY) {
      return { error: `Each quantity must be a whole number between 1 and ${MAX_LINE_QTY}.` };
    }
    byIdent.set(ident, (byIdent.get(ident) || 0) + qty);
  }

  const items = [...byIdent.entries()].map(([plantId, quantity]) => ({ plantId, quantity }));
  const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
  if (totalQty > MAX_TOTAL_QTY) return { error: 'Too many items in one order.' };
  return { items };
}

// A delivery order is only valid for a REAL society row. Returns the society
// (with its city) or an error payload — never a silent fallback to a guessed
// city, which is how orders to unserved locations used to be accepted.
async function loadDeliverySociety(client, deliveryType, deliverySocietyId) {
  if (deliveryType !== 'delivery') return { society: null, error: null };
  if (typeof deliverySocietyId !== 'string' || !UUID_RE.test(deliverySocietyId)) {
    return { society: null, error: { status: 400, message: 'Select your society from the location list before ordering.' } };
  }
  const { rows } = await client.query(
    `select s.id, s.name, c.name as city
       from societies s join cities c on c.id = s.city_id
      where s.id = $1`,
    [deliverySocietyId],
  );
  if (!rows[0]) {
    return { society: null, error: { status: 400, message: 'That delivery society no longer exists. Pick your location again.' } };
  }
  return { society: rows[0], error: null };
}

// Vendor delivery coverage is the vendor's real city and delivery flag — the
// same data the storefront shows. A vendor that does not deliver, or has no
// city in the order's society city, cannot fulfil a delivery order.
function vendorDeliveryError(vendor, society) {
  if (!vendor.delivery_available) {
    return { status: 409, message: `${vendor.business_name} does not offer delivery. Choose pickup or another vendor.` };
  }
  const vendorCity = String(vendor.vendor_city || '').trim().toLowerCase();
  const societyCity = String(society?.city || '').trim().toLowerCase();
  if (!vendorCity || !societyCity || vendorCity !== societyCity) {
    return {
      status: 409,
      message: `${vendor.business_name} does not deliver to ${society?.name || 'this area'} yet. Choose pickup or join the waitlist for your area.`,
    };
  }
  return null;
}

// Human-readable notes for recorded fulfilment events.
const EVENT_NOTES = {
  pending: 'Order placed',
  accepted: 'Order confirmed by nursery',
  preparing: 'Packing in progress',
  ready: 'Packed and ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Order cancelled',
  declined: 'Order declined by nursery',
};

// ALLOWED_TRANSITIONS / CUSTOMER_CANCELLABLE are imported from
// ../orders/lifecycle.js (single definition, also used by the archive guard).

// Availability recompute after stock changes — the rule lives in
// catalog/availability.js (see the batch F consistency audit).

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
  const events = await pool.query(
    'select status, note, occurred_at from order_events where order_id = $1 order by occurred_at, id',
    [orderId]
  );
  return { ...rows[0], items: items.rows, events: events.rows };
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
    deliveryFee: Number(o.delivery_fee || 0),
    discountAmount: Number(o.discount_amount || 0),
    installationFee: Number(o.installation_fee || 0),
    totalAmount: Number(o.total_amount),
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    paymentReference: o.payment_reference,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    deliverySlot: o.delivery_slot || null,
    clientReference: o.client_reference || null,
    // The server's transition map, so the tracking view derives its available
    // actions from the same rules that are enforced on every write (a customer
    // may only cancel from pending/accepted — see PATCH /:id/status).
    allowedNext: ALLOWED_TRANSITIONS[o.status] || [],
    // Server-computed customer eligibility — the tracking page and My Orders
    // render their cancel button from this, never from a locally-guessed rule.
    customerCanCancel:
      CUSTOMER_CANCELLABLE.includes(o.status) &&
      (ALLOWED_TRANSITIONS[o.status] || []).includes('cancelled'),
    events: (o.events || []).map(e => ({
      status: e.status,
      note: e.note,
      occurredAt: e.occurred_at,
    })),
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
//         deliverySocietyId?, paymentMethod, includeInstallation? }
//
// MONEY RULE: every amount (subtotal, delivery fee, discount, install fee,
// total) is computed here from LOCKED database prices. Nothing the browser
// sends about money is read — the only money-adjacent input accepted is the
// includeInstallation boolean, and even that is priced server-side.
// -------------------------------------------------------------------------
router.post('/', requireAuth, orderLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const parsed = parseOrderItems(b.items);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const items = parsed.items;

  // Idempotency: a repeated submission of the same checkout (double-click,
  // retry after a timeout) carries the same clientReference. If those orders
  // already exist for this customer we replay them instead of creating
  // duplicates.
  const clientReference =
    typeof b.clientReference === 'string' && b.clientReference.trim() && b.clientReference.length <= 64
      ? b.clientReference.trim()
      : null;
  if (clientReference) {
    const { rows: existing } = await pool.query(
      'select id from orders where customer_id = $1 and client_reference = $2 order by created_at',
      [req.user.sub, clientReference]
    );
    if (existing.length) {
      const replay = [];
      for (const r of existing) replay.push(orderToJson(await loadOrderWithItems(r.id)));
      return res.json({ orders: replay });
    }
  }

  if (b.deliveryType !== undefined && !DELIVERY_TYPES.includes(b.deliveryType)) {
    return res.status(400).json({ error: 'deliveryType must be pickup or delivery.' });
  }
  if (b.paymentMethod !== undefined && !PAYMENT_METHODS.includes(b.paymentMethod)) {
    return res.status(400).json({ error: 'Unsupported payment method.' });
  }
  const deliveryType = DELIVERY_TYPES.includes(b.deliveryType) ? b.deliveryType : 'delivery';
  const paymentMethod = PAYMENT_METHODS.includes(b.paymentMethod) ? b.paymentMethod : 'cod';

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
  if (deliveryAddress.length > 500) {
    return res.status(400).json({ error: 'Delivery address is too long (max 500 characters).' });
  }
  const deliverySlot = typeof b.deliverySlot === 'string' ? b.deliverySlot.trim().slice(0, 80) : null;

  // PAYMENTS: `paid` is only ever written by a signature-verified provider
  // webhook or an explicit server-to-server verification. Checkout itself can
  // create a pending attempt, but never marks it successful.
  //
  //   • PAYMENTS_LIVE=false (default): online methods are recorded as `test`
  //     with a `test_` reference. Nothing is charged and this is never revenue.
  //   • PAYMENTS_LIVE=true requires a configured provider; without one the
  //     request is refused with 503 rather than inventing a live reference.
  //   • COD is independent of provider configuration and stays `pending`.
  const paymentsLive = Boolean(process.env.PAYMENTS_LIVE === 'true');
  const demoPayments = isPaymentDemoModeEnabled();
  if (paymentsLive && paymentMethod !== 'cod' && !paymentsConfigured()) {
    return res.status(503).json({
      error: 'Online payments are not configured on this deployment. Please choose cash on delivery.',
    });
  }
  // Legacy no-gateway checkout remains an immediately labeled `test` order.
  // In explicit mock-demo mode, leave non-COD orders pending so the isolated
  // /payment/demo endpoint can record a test-only outcome separately.
  const simulatedPayment = paymentMethod !== 'cod' && !paymentsLive && !demoPayments;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Resolve every requested identifier (UUID or catalog slug) and lock the
    // rows up-front (stable ordering avoids deadlocks).
    const rawIds = [...new Set(items.map(i => String(i.plantId)))];
    const uuids = rawIds.filter(v => UUID_RE.test(v));
    const slugs = rawIds.filter(v => !UUID_RE.test(v));
    const { rows: locked } = await client.query(
      `select p.id, p.name, p.price, p.quantity, p.availability, p.vendor_id, p.slug,
              v.slug as vendor_slug, v.business_name, v.verification_status, v.user_id as vendor_user_id,
              v.delivery_available, v.city as vendor_city, v.commission_rate
       from plants p join vendors v on v.id = p.vendor_id
       where (p.id = any($1::uuid[]) or p.slug = any($2::text[]))
         and p.archived_at is null
       order by p.id for update`,
      [uuids, slugs]
    );

    // Real delivery destination (must be an existing society row) — validated
    // inside the transaction so it cannot be swapped between check and write.
    const { society: deliverySociety, error: societyError } = await loadDeliverySociety(
      client, deliveryType, b.deliverySocietyId,
    );
    if (societyError) {
      await client.query('ROLLBACK');
      return res.status(societyError.status).json({ error: societyError.message });
    }

    // Identity resolution is explicit (see catalog/listingIdentity.js): a UUID
    // is one listing; a slug is accepted only when exactly one listing uses
    // it. An ambiguous slug is REFUSED with its candidates — the previous
    // last-row-wins Map silently charged whichever nursery came last, so the
    // order could be attributed to a vendor the customer never chose.
    const index = buildIdentifierIndex(locked);
    const resolved = new Map();
    for (const item of items) {
      const ident = String(item.plantId);
      if (!resolved.has(ident)) resolved.set(ident, resolveIdentifier(index, ident));
    }
    for (const [ident, hit] of resolved) {
      if (hit.ambiguous) {
        await client.query('ROLLBACK');
        return res.status(409).json(ambiguousIdentifierError(ident, hit.ambiguous));
      }
    }
    const resolve = (ident) => resolved.get(String(ident))?.row || null;
    for (const item of items) {
      const ident = String(item.plantId);
      const p = resolve(ident);
      if (!p) {
        throw Object.assign(new Error(`One of the items in your cart ("${ident}") is no longer available.`), { status: 404 });
      }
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
      const p = resolve(String(item.plantId));
      if (!byVendor.has(p.vendor_id)) byVendor.set(p.vendor_id, { vendor: p, items: [] });
      byVendor.get(p.vendor_id).items.push({ plant: p, qty: Math.floor(item.quantity) });
    }

    // Cart-level money from DB prices only (see MONEY RULE above), then
    // allocated across the per-vendor orders with exact integer-paise shares
    // so Σ(order totals) === the cart total the checkout displayed.
    const groups = [...byVendor.entries()].map(([vendorId, group]) => ({
      vendorId,
      group,
      subtotalPaise: group.items.reduce((s, gi) => s + rupeesToPaise(gi.plant.price) * gi.qty, 0),
    }));

    // Every vendor in a delivery order must actually deliver to this society.
    // The check uses the vendor's stored city + delivery flag, not the free-text
    // address the client sent.
    if (deliveryType === 'delivery') {
      for (const { group } of groups) {
        const deliveryError = vendorDeliveryError(group.vendor, deliverySociety);
        if (deliveryError) {
          await client.query('ROLLBACK');
          return res.status(deliveryError.status).json({ error: deliveryError.message });
        }
      }
    }

    const cartSubtotalPaise = groups.reduce((s, g) => s + g.subtotalPaise, 0);
    const totals = computeTotals({
      subtotalPaise: cartSubtotalPaise,
      includeInstallation: b.includeInstallation === true,
    });
    const weights = groups.map(g => g.subtotalPaise);
    const feeShares = allocatePaise(totals.deliveryFeePaise, weights);
    const discountShares = allocatePaise(totals.discountPaise, weights);
    const installShares = allocatePaise(totals.installationPaise, weights);

    const created = [];
    for (let g = 0; g < groups.length; g++) {
      const { vendorId, group, subtotalPaise } = groups[g];
      const subtotal = paiseToRupees(subtotalPaise);
      const deliveryFee = paiseToRupees(feeShares[g]);
      const discountAmount = paiseToRupees(discountShares[g]);
      const installationFee = paiseToRupees(installShares[g]);
      const totalAmount = paiseToRupees(
        Math.max(0, subtotalPaise - discountShares[g] + feeShares[g] + installShares[g]),
      );
      const { rows: orderRows } = await client.query(
        `insert into orders (customer_id, vendor_id, status, delivery_type, delivery_address,
                             delivery_society_id, subtotal, delivery_fee, discount_amount, installation_fee,
                             total_amount, payment_status, payment_method, payment_reference,
                             delivery_slot, client_reference)
         values ($1,$2,'pending',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
        [
          req.user.sub, vendorId, deliveryType,
          deliveryType === 'delivery' ? deliveryAddress : null,
          deliveryType === 'delivery' ? deliverySociety.id : null,
          subtotal,
          deliveryFee,
          discountAmount,
          installationFee,
          totalAmount,
          simulatedPayment ? 'test' : 'pending',
          paymentMethod,
          simulatedPayment ? `test_${randomBytes(8).toString('hex')}` : null,
          deliverySlot,
          clientReference,
        ]
      );
      const orderId = orderRows[0].id;

      // Record the real first fulfilment event in the same transaction.
      await client.query(
        `insert into order_events (order_id, status, note) values ($1, 'pending', $2)`,
        [orderId, EVENT_NOTES.pending]
      );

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

      // Commission base is merchandise after discount. Delivery and
      // installation fees are NIVA/ops charges, not vendor merchandise. The
      // vendor's configured rate is locked in this same transaction, so a
      // later rate change cannot rewrite an order's economics.
      const commissionBase = Math.max(0, Number(subtotal) - Number(discountAmount));
      const financialPayoutStatus = simulatedPayment ? 'void' : 'pending';
      await recordOrderFinancials(client, {
        orderId,
        vendorId,
        customerId: req.user.sub,
        orderTotal: totalAmount,
        commissionBase,
        commissionRate: group.vendor.commission_rate,
        paymentStatus: simulatedPayment ? 'test' : 'pending',
        payoutStatus: financialPayoutStatus,
        ledgerStatus: simulatedPayment ? 'void' : 'pending',
      });

      const full = await loadOrderWithItemsOn(client, orderId);
      created.push(orderToJson(full));
    }

    // Remove purchased items from the customer's persisted cart (resolved
    // UUIDs — cart_items.plant_id is a uuid column).
    const resolvedIds = locked.map(r => r.id);
    await client.query(
      `delete from cart_items where cart_id = (select id from carts where customer_id = $1)
       and plant_id = any($2::uuid[])`,
      [req.user.sub, resolvedIds]
    );

    await client.query('COMMIT');
    res.status(201).json({ orders: created });
  } catch (err) {
    await client.query('ROLLBACK');
    // Concurrent retry of the same checkout: both requests passed the
    // idempotency pre-check, then the unique index
    // (customer_id, client_reference, vendor_id) rejected one of the inserts.
    // The loser must return the orders the winner created instead of a 409.
    if (err.code === '23505' && clientReference) {
      const { rows: existing } = await pool.query(
        'select id from orders where customer_id = $1 and client_reference = $2 order by created_at',
        [req.user.sub, clientReference]
      );
      if (existing.length) {
        const replay = [];
        for (const r of existing) replay.push(orderToJson(await loadOrderWithItems(r.id)));
        return res.json({ orders: replay });
      }
    }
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
  const events = await client.query(
    'select status, note, occurred_at from order_events where order_id = $1 order by occurred_at, id',
    [orderId]
  );
  return { ...rows[0], items: items.rows, events: events.rows };
}

// -------------------------------------------------------------------------
// POST /api/orders/quote — dry-run pricing for the checkout screen. Same
// rules and same code path as POST / (minus locks/writes), so the number
// the customer sees before paying is the number that will be persisted.
// Never accepts money amounts from the client.
// -------------------------------------------------------------------------
router.post('/quote', requireAuth, ah(async (req, res) => {
  const b = req.body || {};
  const parsed = parseOrderItems(b.items);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const items = parsed.items;

  const rawIds = [...new Set(items.map(i => String(i.plantId)))];
  const uuids = rawIds.filter(v => UUID_RE.test(v));
  const slugs = rawIds.filter(v => !UUID_RE.test(v));
  const { rows: priced } = await pool.query(
    `select p.id, p.slug, p.price, p.quantity, p.availability, p.name, p.vendor_id,
            v.verification_status, v.delivery_available, v.city as vendor_city, v.business_name
     from plants p join vendors v on v.id = p.vendor_id
     where (p.id = any($1::uuid[]) or p.slug = any($2::text[]))
       and p.archived_at is null`,
    [uuids, slugs]
  );
  // Same identity rule as order creation: no silent pick for an ambiguous slug.
  const index = buildIdentifierIndex(priced);

  let subtotalPaise = 0;
  for (const item of items) {
    const ident = String(item.plantId);
    const hit = resolveIdentifier(index, ident);
    if (hit.ambiguous) {
      return res.status(409).json(ambiguousIdentifierError(ident, hit.ambiguous));
    }
    const p = hit.row;
    if (!p) {
      return res.status(404).json({ error: `One of the items in your cart ("${ident}") is no longer available.` });
    }
    if (p.verification_status !== 'approved') {
      return res.status(409).json({ error: `"${p.name}" is not currently available for sale.` });
    }
    if (p.availability === 'out_of_stock' || p.quantity < item.quantity) {
      return res.status(409).json({ error: `Only ${p.quantity} left of "${p.name}".` });
    }
    subtotalPaise += rupeesToPaise(p.price) * item.quantity;
  }

  // Optional delivery pre-flight for the checkout screen: when the client
  // supplies a society, the quote fails with the same real coverage rules the
  // order endpoint enforces. Omitting it keeps the endpoint a pure price quote.
  if (b.deliveryType === 'delivery' && b.deliverySocietyId !== undefined) {
    const { society, error } = await loadDeliverySociety(pool, 'delivery', b.deliverySocietyId);
    if (error) return res.status(error.status).json({ error: error.message });
    const seenVendors = new Set();
    for (const item of items) {
      const p = resolveIdentifier(index, String(item.plantId)).row;
      if (!p || seenVendors.has(p.vendor_id)) continue;
      seenVendors.add(p.vendor_id);
      const deliveryError = vendorDeliveryError(p, society);
      if (deliveryError) return res.status(deliveryError.status).json({ error: deliveryError.message });
    }
  }

  const totals = computeTotals({
    subtotalPaise,
    includeInstallation: b.includeInstallation === true,
  });
  res.json({
    subtotal: paiseToRupees(totals.subtotalPaise),
    discountAmount: paiseToRupees(totals.discountPaise),
    deliveryFee: paiseToRupees(totals.deliveryFeePaise),
    installationFee: paiseToRupees(totals.installationPaise),
    totalAmount: paiseToRupees(totals.totalPaise),
  });
}));

// -------------------------------------------------------------------------
// GET /api/orders/mine — the customer's own order history (newest first).
// Optional ?limit=&offset= for load-more pagination.
// -------------------------------------------------------------------------
router.get('/mine', requireAuth, ah(async (req, res) => {
  const parsedLimit = parseInt(req.query.limit, 10);
  const parsedOffset = parseInt(req.query.offset, 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 100;
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0;

  const { rows } = await pool.query(
    `select o.id from orders o where o.customer_id = $1
     order by o.created_at desc, o.id desc
     limit $2 offset $3`,
    [req.user.sub, limit, offset]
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
  if (typeof next !== 'string' || !next) {
    return res.status(400).json({ error: 'status is required.' });
  }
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

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock the order and re-read its status here rather than trusting the
    // snapshot loaded above. Two simultaneous requests (a double-clicked
    // "Cancel", or vendor + customer at the same moment) would otherwise both
    // pass the transition check and each append an event — and a double
    // cancellation would restock the same plants twice.
    const { rows: lockRows } = await client.query(
      'select status from orders where id = $1 for update',
      [order.id]
    );
    if (!lockRows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found.' });
    }
    const current = lockRows[0].status;

    if (!ALLOWED_TRANSITIONS[current]?.includes(next)) {
      await client.query('ROLLBACK');
      // An admin-driven move is an audited admin action like any other; the
      // rejected attempt is recorded as a failure (best-effort, after rollback).
      if (actor === 'admin') {
        await auditFailure({
          req, action: 'order.status.change', entityType: 'order', entityId: order.id,
          httpStatus: 409, errorCode: 'CONFLICT', detail: { from: current, to: next },
        });
      }
      return res.status(409).json({ error: `Cannot move an order from "${current}" to "${next}".` });
    }
    if (actor === 'customer' && !(next === 'cancelled' && CUSTOMER_CANCELLABLE.includes(current))) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Customers can only cancel pending or accepted orders.' });
    }

    // Guard the write itself as well: the row cannot have moved underneath the
    // lock, but an explicit predicate keeps the invariant if this code is ever
    // reordered around other writers.
    const { rows: moved } = await client.query(
      'update orders set status = $1 where id = $2 and status = $3 returning id',
      [next, order.id, current]
    );
    if (!moved[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This order changed while you were updating it. Refresh and try again.' });
    }

    // Real fulfilment event — the customer-facing timeline reads these rows.
    await client.query(
      'insert into order_events (order_id, status, note) values ($1, $2, $3)',
      [order.id, next, EVENT_NOTES[next] || null]
    );

    let restocked = false;
    if (['cancelled', 'declined'].includes(next) && !['cancelled', 'declined', 'completed'].includes(current)) {
      restocked = true;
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
      // Cancellation does not pretend money was returned. If the order was
      // unpaid, its pending ledger rows are voided. A paid order waits for a
      // real provider refund, which updates payment/refund state separately.
      await voidUnpaidOrderFinancials(client, { orderId: order.id, action: 'order.cancelled' });
    }

    // COD has no provider webhook: completing delivery is the point at which
    // its money becomes collectible and the vendor payable becomes available.
    if (next === 'completed') {
      const { rows: payRows } = await client.query(
        'select payment_status, payment_method from orders where id = $1',
        [order.id],
      );
      if (payRows[0]?.payment_method === 'cod' && payRows[0]?.payment_status === 'pending') {
        await markOrderPaid(client, {
          orderId: order.id,
          action: 'order.cod.collected',
          actorId: req.user.sub,
        });
      }
    }

    // Admin order mutations are recorded on the persistent trail; the vendor
    // and customer paths keep their existing order_events history only.
    if (actor === 'admin') {
      await auditSuccess(client, {
        req, action: 'order.status.change', entityType: 'order', entityId: order.id,
        before: { status: current }, after: { status: next },
        detail: { restocked }, httpStatus: 200,
      });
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
// POST /api/orders/:id/pay — retired legacy simulation endpoint.
//
// It previously wrote a test reference directly and even changed COD to UPI,
// bypassing the explicit mock-provider path and leaving finance state behind.
// Keep authentication, order lookup, and ownership checks, then fail without
// mutation. New demo attempts must use /:id/payment/demo.
// -------------------------------------------------------------------------
router.post('/:id/pay', requireAuth, ah(async (req, res) => {
  const order = await loadOrderWithItems(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.customer_id !== req.user.sub) {
    return res.status(403).json({ error: 'Only the customer can pay for this order.' });
  }
  if (['cancelled', 'declined'].includes(order.status)) {
    return res.status(409).json({ error: 'This order is no longer active.' });
  }
  return res.status(410).json({
    error: 'This legacy payment endpoint is retired. Use /api/orders/:id/payment for provider checkout or /api/orders/:id/payment/demo for simulated outcomes.',
  });
}));

export default router;
