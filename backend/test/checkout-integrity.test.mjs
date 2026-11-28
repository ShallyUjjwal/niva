// Checkout & payment integrity tests — inventory, server-side money,
// idempotency, cancellation and payment-state honesty.
//
// Every assertion that matters is checked twice: once against the HTTP
// response and once against the Postgres row (or the reverse), so a passing
// API message can never hide a bad write.
//
// Run: node backend/test/checkout-integrity.test.mjs  (backend on :4000)
import 'dotenv/config';
import pg from 'pg';

import { assertIsolation } from './isolation-guard.mjs';
// Batch E: both targets must be explicit — no fallback to :4000 or `niva`.
assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const stamp = Date.now();
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});
const json = (r) => r.json();

const db = new pg.Client({
  // Batch E: fail closed — the isolation guard above already proved this is
  // the disposable niva_test_* URL.
  connectionString: process.env.DATABASE_URL,
});
await db.connect();

// ---------------------------------------------------------------- setup
console.log('== Setup ==');
const signup = async (tag) => {
  const r = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: `checkout.${tag}.${stamp}@example.com`, password: 'password123', fullName: `Checkout ${tag}` }),
  });
  return json(r);
};
const a = await signup('a');
const b = await signup('b');
ok('customer A signup', !!a.token);
ok('customer B signup', !!b.token);

// Batch E: require a slug that resolves to exactly ONE row. Several vendors
// may legitimately sell the same product under one slug, and the API's
// slug lookup is ambiguous in that case (see Batch E bug report) — this
// suite asserts price/stock accounting, so it must pick an unambiguous row.
const inStock = (await db.query(
  `select p.id, p.slug, p.name, p.price, p.quantity
     from plants p join vendors v on v.id = p.vendor_id
    where p.quantity >= 5 and v.verification_status = 'approved'
      and (select count(*) from plants p2 where p2.slug = p.slug) = 1
    order by p.quantity desc limit 1`
)).rows[0];
ok('found an approved in-stock plant', !!inStock, JSON.stringify(inStock));
const stockBefore = inStock.quantity;
// Delivery orders now require a REAL society row (verified supported-area
// check) — resolve it from the locations API instead of hard-coding a UUID.
const SOCIETY_ID = (await json(await req('/api/locations/societies?q=ATS%20Village')))[0]?.id || null;
ok('resolved a real delivery society', !!SOCIETY_ID);

const oos = (await db.query(
  `select id, name, quantity from plants where quantity = 0 or availability = 'out_of_stock' limit 1`
)).rows[0];

// COD checkout used by most assertions. 1 × price, so the fee rules are
// predictable (₹99 under ₹1,499; no discount under ₹2,500).
const place = (token, overrides = {}) => req('/api/orders', {
  method: 'POST',
  token,
  body: JSON.stringify({
    items: [{ plantId: inStock.slug, quantity: 1 }],
    deliveryType: 'delivery',
    deliveryAddress: { name: 'Checkout Tester', line1: '12 Test Lane', city: 'Noida', pincode: '201301', phone: '9812345670' },
    deliverySocietyId: SOCIETY_ID,
    paymentMethod: 'cod',
    clientReference: `it-${stamp}`,
    ...overrides,
  }),
});

// ------------------------------------------------- 1. server-side pricing
console.log('== Server-side pricing (client totals are ignored) ==');
const quote = await json(await req('/api/orders/quote', {
  method: 'POST', token: a.token,
  body: JSON.stringify({
    items: [{ plantId: inStock.slug, quantity: 1, price: 1, unitPrice: 1, subtotal: 1 }],
    subtotal: 1, totalAmount: 1, deliveryFee: 0, discountAmount: 9999,
  }),
}));
const expectedSubtotal = Number(inStock.price);
const expectedFee = expectedSubtotal >= 1499 ? 0 : 99;
ok('quote subtotal comes from the catalog', quote.subtotal === expectedSubtotal, JSON.stringify(quote));
ok('quote delivery fee follows the ₹1,499 rule', quote.deliveryFee === expectedFee, JSON.stringify(quote));
ok('quote total is server-computed', quote.totalAmount === expectedSubtotal + expectedFee - quote.discountAmount, JSON.stringify(quote));

const tampered = await place(a.token, {
  subtotal: 1, totalAmount: 1, deliveryFee: 0, discountAmount: 9999,
  items: [{ plantId: inStock.slug, quantity: 1, price: 1, unitPrice: 1, subtotal: 1 }],
});
const tamperedBody = await json(tampered);
const order = tamperedBody.orders?.[0];
ok('tampered checkout still returns 201', tampered.status === 201, JSON.stringify(tamperedBody).slice(0, 160));
ok('stored subtotal is the catalog price', order?.subtotal === expectedSubtotal, `got ${order?.subtotal}`);
ok('stored total ignores the client total', order?.totalAmount === expectedSubtotal + expectedFee, `got ${order?.totalAmount}`);
ok('stored item price is the catalog price', order?.items?.[0]?.unitPrice === expectedSubtotal, JSON.stringify(order?.items?.[0]));

// ------------------------------------------------------- 2. persistence
console.log('== Persistence of order, items, address, method, status ==');
const dbOrder = (await db.query(
  `select o.*, v.slug as vendor_slug from orders o join vendors v on v.id = o.vendor_id where o.id = $1`,
  [order.id]
)).rows[0];
ok('order row exists with the same id', !!dbOrder && dbOrder.id === order.id);
ok('customer_id is the caller', dbOrder?.customer_id === a.user.id, dbOrder?.customer_id);
ok('status is pending', dbOrder?.status === 'pending', dbOrder?.status);
ok('payment method persisted as cod', dbOrder?.payment_method === 'cod', dbOrder?.payment_method);
ok('COD payment stays pending (nothing charged)', dbOrder?.payment_status === 'pending', dbOrder?.payment_status);
ok('delivery address persisted', /12 Test Lane/.test(dbOrder?.delivery_address || ''), dbOrder?.delivery_address);
ok('client reference persisted', dbOrder?.client_reference === `it-${stamp}`, dbOrder?.client_reference);
const itemRows = (await db.query('select plant_name_snapshot, unit_price, quantity from order_items where order_id = $1', [order.id])).rows;
ok('one order item with the snapshot price + qty', itemRows.length === 1 && Number(itemRows[0].unit_price) === expectedSubtotal && itemRows[0].quantity === 1, JSON.stringify(itemRows));
const events = (await db.query('select status from order_events where order_id = $1', [order.id])).rows;
ok('first fulfilment event recorded', events.length === 1 && events[0].status === 'pending', JSON.stringify(events));

// ------------------------------------------------ 3. stock enforcement
console.log('== Availability and quantity limits ==');
if (oos) {
  const before = (await db.query('select count(*)::int n from orders where customer_id = $1', [a.user.id])).rows[0].n;
  const r = await place(a.token, { items: [{ plantId: oos.id, quantity: 1 }], clientReference: `oos-${stamp}` });
  const body = await json(r);
  const after = (await db.query('select count(*)::int n from orders where customer_id = $1', [a.user.id])).rows[0].n;
  ok('out-of-stock product is refused (409)', r.status === 409, `${r.status} ${JSON.stringify(body)}`);
  ok('refusal creates no order row', before === after, `${before} → ${after}`);
} else {
  ok('out-of-stock product is refused (409)', false, 'no out-of-stock plant in this database to test with');
}

// Re-read the stock immediately before the refusal: earlier assertions in
// this file legitimately decrement it, so comparing with the setup value
// would blame the app for the test's own writes.
const stockBeforeOvershoot = (await db.query('select quantity from plants where id = $1', [inStock.id])).rows[0].quantity;
const tooMany = await place(a.token, {
  // 99 is the per-line input cap (validated) and above the real stock, so this
  // exercises the stock refusal rather than the input-validation refusal.
  items: [{ plantId: inStock.slug, quantity: 99 }],
  clientReference: `over-${stamp}`,
});
const tooManyBody = await json(tooMany);
const stockAfterOvershoot = (await db.query('select quantity from plants where id = $1', [inStock.id])).rows[0].quantity;
ok('quantity above stock is refused (409)', tooMany.status === 409, `${tooMany.status} ${JSON.stringify(tooManyBody)}`);
ok('overshoot error names the real stock', /left of/.test(tooManyBody.error || ''), tooManyBody.error);
ok('refused order did not change stock', stockAfterOvershoot === stockBeforeOvershoot, `${stockBeforeOvershoot} → ${stockAfterOvershoot}`);

// ------------------------------- 3b. simultaneous purchase of scarce stock
// The failure mode this catches is overselling: N units in stock, N+1 buyers
// firing at the same instant. Row locking plus the availability check must
// let exactly N through and refuse the rest, never leaving stock negative and
// never selling a unit twice.
console.log('== Concurrent purchases of scarce stock ==');
const scarce = (await db.query(
  `select p.id, p.slug, p.quantity
     from plants p join vendors v on v.id = p.vendor_id
    where v.verification_status = 'approved'
      and p.quantity between 3 and 12
      and p.id <> $1
      and (select count(*) from plants p2 where p2.slug = p.slug) = 1
    order by p.quantity asc limit 1`, [inStock.id])).rows[0];
ok('found a scarce plant with a unique slug', !!scarce, JSON.stringify(scarce));
if (scarce) {
  const units = scarce.quantity;
  const raceRefs = Array.from({ length: units + 1 }, (_, i) => `race-${stamp}-${i}`);
  const attempts = await Promise.all(raceRefs.map((clientReference) =>
    req('/api/orders', {
      method: 'POST',
      token: b.token,
      body: JSON.stringify({
        items: [{ plantId: scarce.slug, quantity: 1 }],
        deliveryType: 'delivery',
        deliveryAddress: { name: 'Race Tester', line1: '12 Test Lane', city: 'Noida', pincode: '201301', phone: '9812345671' },
        deliverySocietyId: SOCIETY_ID,
        paymentMethod: 'cod',
        clientReference,
      }),
    })));
  const codes = attempts.map(r => r.status);
  const winners = codes.filter(c => c === 201).length;
  const refused = codes.filter(c => c === 409).length;
  const raceRows = (await db.query(
    `select id, status from orders where customer_id = $1 and client_reference = any($2::text[])`,
    [b.user.id, raceRefs],
  )).rows;
  const afterRace = (await db.query('select quantity, availability from plants where id = $1', [scarce.id])).rows[0];
  ok(`only ${units} of ${units + 1} simultaneous buyers get an order`, winners === units, `winners=${winners} codes=${codes.join(',')}`);
  ok('the losing buyer gets a 409, not an oversold order', refused === 1 && raceRows.length === units, `refused=${refused} rows=${raceRows.length}`);
  ok('stock lands exactly on zero', afterRace.quantity === 0, `${units} → ${afterRace.quantity}`);
  ok('sold-out stock flips availability to out_of_stock', afterRace.availability === 'out_of_stock', afterRace.availability);
  ok('stock never went negative', afterRace.quantity >= 0, `${afterRace.quantity}`);

  // Restore inventory through the real cancellation path so a rerun starts
  // from the same numbers (and so the restock side of cancellation is proven).
  const cancels = await Promise.all(raceRows.map(o =>
    req(`/api/orders/${o.id}/status`, { method: 'PATCH', token: b.token, body: JSON.stringify({ status: 'cancelled' }) })));
  const afterRaceCancel = (await db.query('select quantity, availability from plants where id = $1', [scarce.id])).rows[0];
  ok('cancelling the race orders restores every unit', afterRaceCancel.quantity === units, `${afterRace.quantity} → ${afterRaceCancel.quantity}`);
  // "Sellable" is the app's own availability mapping, not one specific band:
  // the scarce fixture sits in the 3–5 unit low_stock range, so a full restock
  // legitimately lands on low_stock (still purchasable), never out_of_stock.
  const expectedAvailability = afterRaceCancel.quantity <= 0 ? 'out_of_stock'
    : afterRaceCancel.quantity <= 5 ? 'low_stock' : 'in_stock';
  ok('restocked plant is sellable again',
    afterRaceCancel.availability === expectedAvailability,
    `${afterRaceCancel.availability} (qty ${afterRaceCancel.quantity}, want ${expectedAvailability})`);
  ok('every race order was cancellable (200)', cancels.every(r => r.status === 200), cancels.map(r => r.status).join(','));
}

// ------------------------------------------------------- 4. idempotency
console.log('== Duplicate submissions ==');
const ref = `dup-${stamp}`;
const first = await place(a.token, { clientReference: ref });
const firstBody = await json(first);
const second = await place(a.token, { clientReference: ref });
const secondBody = await json(second);
ok('first submission 201', first.status === 201);
ok('repeat submission replays instead of duplicating', second.status === 200 && secondBody.orders?.[0]?.id === firstBody.orders?.[0]?.id, `${second.status}`);
const rowsForRef = (await db.query('select count(*)::int n from orders where customer_id = $1 and client_reference = $2', [a.user.id, ref])).rows[0].n;
ok('exactly one order row for that reference', rowsForRef === 1, `rows=${rowsForRef}`);

const concRef = `conc-${stamp}`;
const [c1, c2] = await Promise.all([
  place(a.token, { clientReference: concRef, items: [{ plantId: inStock.slug, quantity: 1 }] }),
  place(a.token, { clientReference: concRef, items: [{ plantId: inStock.slug, quantity: 1 }] }),
]);
const [c1b, c2b] = [await c1.json(), await c2.json()];
const concRows = (await db.query('select count(*)::int n from orders where customer_id = $1 and client_reference = $2', [a.user.id, concRef])).rows[0].n;
const concIds = new Set([c1b.orders?.[0]?.id, c2b.orders?.[0]?.id].filter(Boolean));
const dupOrderId = firstBody.orders?.[0]?.id;
const concOrderId = [...concIds][0];
ok('concurrent double-submit creates one order row', concRows === 1, `rows=${concRows}`);
ok('both concurrent responses are success (201 + 201, or 201 + replay)', c1.ok && c2.ok, `${c1.status}/${c2.status}`);
ok('both concurrent responses point at the same order', concIds.size === 1, JSON.stringify([...concIds]));

// ------------------------------------------------------ 5. payments
console.log('== Payment state (no gateway configured) ==');
const upi = await place(a.token, { paymentMethod: 'upi', clientReference: `upi-${stamp}` });
const upiBody = await json(upi);
const upiOrder = upiBody.orders?.[0];
const upiRow = (await db.query('select payment_status, payment_reference, payment_method from orders where id = $1', [upiOrder.id])).rows[0];
ok('UPI checkout accepted in test mode', upi.status === 201, `${upi.status}`);
ok('test-mode payment is NOT marked paid', upiRow.payment_status === 'test', upiRow.payment_status);
ok('test reference is clearly marked test_', /^test_/.test(upiRow.payment_reference || ''), upiRow.payment_reference);
ok('payment method persisted as upi', upiRow.payment_method === 'upi', upiRow.payment_method);
const paidCount = (await db.query("select count(*)::int n from orders where id = $1 and payment_status = 'paid'", [upiOrder.id])).rows[0].n;
ok('test payment is never counted as paid revenue', paidCount === 0);

const refBeforeLegacyCall = upiRow.payment_reference;
const pay1 = await req(`/api/orders/${upiOrder.id}/pay`, { method: 'POST', token: a.token });
const pay1Body = await json(pay1);
const pay2 = await req(`/api/orders/${upiOrder.id}/pay`, { method: 'POST', token: a.token });
const pay2Body = await json(pay2);
const legacyState = (await db.query('select payment_status, payment_method, payment_reference from orders where id = $1', [upiOrder.id])).rows[0];
ok('legacy payment endpoint is retired with an explicit error', pay1.status === 410 && pay2.status === 410
  && /retired/i.test(pay1Body.error || '') && /retired/i.test(pay2Body.error || ''), `${pay1.status}/${pay2.status}`);
ok('legacy endpoint does not mutate the existing test order or reference', legacyState.payment_status === 'test'
  && legacyState.payment_method === 'upi' && legacyState.payment_reference === refBeforeLegacyCall);

// ------------------------------------------------------ 6. cancellation
console.log('== Cancellation ==');
const beforeCancel = (await db.query('select quantity from plants where id = $1', [inStock.id])).rows[0].quantity;
const cancel = await req(`/api/orders/${order.id}/status`, { method: 'PATCH', token: a.token, body: JSON.stringify({ status: 'cancelled' }) });
const cancelBody = await json(cancel);
const afterCancelStock = (await db.query('select quantity from plants where id = $1', [inStock.id])).rows[0].quantity;
ok('customer cancels own pending order (200)', cancel.status === 200, `${cancel.status} ${JSON.stringify(cancelBody).slice(0, 120)}`);
ok('order status is cancelled', cancelBody.status === 'cancelled', cancelBody.status);
ok('stock is restored by the cancelled quantity', afterCancelStock === beforeCancel + 1, `${beforeCancel} → ${afterCancelStock}`);
const cancelEvents = (await db.query('select status from order_events where order_id = $1 order by occurred_at, id', [order.id])).rows.map(r => r.status);
ok('cancellation appended to history', cancelEvents.join(',') === 'pending,cancelled', cancelEvents.join(','));
ok('COD order payment stays pending after cancel', cancelBody.paymentStatus === 'pending', cancelBody.paymentStatus);

const cancelUpi = await req(`/api/orders/${upiOrder.id}/status`, { method: 'PATCH', token: a.token, body: JSON.stringify({ status: 'cancelled' }) });
const cancelUpiBody = await json(cancelUpi);
ok('cancelling a test-mode order succeeds', cancelUpi.status === 200, `${cancelUpi.status}`);
ok('test-mode cancellation is not labelled refunded', cancelUpiBody.paymentStatus === 'test', cancelUpiBody.paymentStatus);

// Payment after cancellation must preserve the existing lifecycle refusal.
const payCancelled = await req(`/api/orders/${order.id}/pay`, { method: 'POST', token: a.token });
ok('payment on a cancelled order is refused (409)', payCancelled.status === 409, `got ${payCancelled.status}`);

// ------------------------------------------------------ 7. ownership
console.log('== Order access control ==');
const foreign = await req(`/api/orders/${order.id}`, { token: b.token });
ok('another customer cannot read the order (403)', foreign.status === 403, `got ${foreign.status}`);
const anon = await req(`/api/orders/${order.id}`);
ok('signed-out visitor cannot read the order (401)', anon.status === 401, `got ${anon.status}`);
const foreignCancel = await req(`/api/orders/${upiOrder.id}/status`, { method: 'PATCH', token: b.token, body: JSON.stringify({ status: 'cancelled' }) });
ok('another customer cannot change the order (403)', foreignCancel.status === 403, `got ${foreignCancel.status}`);

// ------------------------------------------------ 9. leave stock as found
// Every order this suite created is cancelled, so a repeat run starts from
// the same inventory (the same hygiene orders-api/tracking-api needed).
console.log('== Cleanup (cancel remaining test orders) ==');
for (const [label, id] of [['duplicate-submission order', dupOrderId], ['concurrent-submission order', concOrderId]]) {
  if (!id) { ok(`${label} cancelled`, false, 'no order id'); continue; }
  const r = await req(`/api/orders/${id}/status`, { method: 'PATCH', token: a.token, body: JSON.stringify({ status: 'cancelled' }) });
  ok(`${label} cancelled (stock restored)`, r.status === 200, `got ${r.status}`);
}

// ------------------------------------------------------ 8. stock sanity
console.log('== Final stock consistency ==');
const mismatch = (await db.query(
  `select count(*)::int n from plants
    where (quantity <= 0 and availability <> 'out_of_stock')
       or (quantity between 1 and 5 and availability = 'out_of_stock')
       or (quantity > 5 and availability <> 'in_stock')`
)).rows[0].n;
ok('no plant has quantity/availability drift', mismatch === 0, `mismatched=${mismatch}`);
const negative = (await db.query('select count(*)::int n from plants where quantity < 0')).rows[0].n;
ok('no negative stock', negative === 0, `negative=${negative}`);

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
await db.end();
process.exit(failed ? 1 : 0);
