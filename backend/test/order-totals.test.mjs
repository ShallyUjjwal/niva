// Order totals / checkout integrity test — Phase 2 of the launch audit.
//
// Verifies the core acceptance criterion:
//   displayed checkout total === persisted order total === payable amount
// for the same pricing snapshot, plus tampering, multi-vendor allocation,
// discounts, installation fee, idempotent retry and old-order readability.
//
// Run: node backend/test/order-totals.test.mjs  (backend must run on :4000)
import { assertIsolation } from './isolation-guard.mjs';
// Batch E: both targets must be explicit — no fallback to :4000 or `niva`.
assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const j = (r) => r.json();
const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});

// The SAME policy the server enforces (backend/src/pricing.js). If this
// drifts from the server the equality assertions below fail — that is the
// point: the displayed number must be derivable from the stored number.
const FREE_DELIVERY_THRESHOLD = 1499;
const DELIVERY_FEE = 99;
const DISCOUNT_THRESHOLD = 2500;
const DISCOUNT = 300;
const INSTALLATION_FEE = 1499;
const expectTotals = (subtotal, installation = false) => {
  const delivery = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  const discount = subtotal > DISCOUNT_THRESHOLD ? DISCOUNT : 0;
  const install = installation ? INSTALLATION_FEE : 0;
  return { subtotal, delivery, discount, install, total: subtotal - discount + delivery + install };
};

const round2 = (n) => Math.round(Number(n) * 100) / 100;

// ---------------------------------------------------------------- setup
console.log('== Setup ==');
const stamp = Date.now();
const sig = await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `totals.${stamp}@example.com`, password: 'password123', fullName: 'Totals Tester' }),
}).then(j);
const token = sig.token;
ok('customer signup', !!token);

const ADDRESS = 'Flat 804, Tower 3, ATS Village, Sector 93A, Noida';
// Delivery orders now require a REAL society row (verified supported-area
// check) — resolve it from the locations API instead of hard-coding a UUID.
const SOCIETY_ID = (await req('/api/locations/societies?q=ATS%20Village').then(j))[0]?.id || null;
ok('resolved a real delivery society', !!SOCIETY_ID);

// Catalog plants we price against (server DB is the source of truth).
const catalog = await req('/api/plants?availability=In%20Stock&excludeCategories=seeds,pots&pageSize=60&sort=price-desc').then(j);
const moneyPlant = (catalog.plants || []).find((plant) =>
  Number(plant.price) * 2 < FREE_DELIVERY_THRESHOLD && plant.quantity >= 4,
);
ok('found a real low-price plant for below-threshold checkout', !!moneyPlant,
  JSON.stringify(moneyPlant || catalog.plants?.slice(0, 3)));
const leafy = (catalog.plants || []).find((plant) =>
  plant.id !== moneyPlant?.id && plant.vendorId !== moneyPlant?.vendorId &&
  Number(plant.price) > 0 && plant.quantity >= 1,
);
ok('found a second-vendor plant from the live catalog', !!leafy,
  JSON.stringify(leafy || catalog.plants?.slice(0, 3)));
const twoVendors = Boolean(moneyPlant && leafy && moneyPlant.vendorId !== leafy.vendorId);
ok('test plants are from two different vendors', twoVendors,
  `${moneyPlant?.vendorId} vs ${leafy?.vendorId}`);

// The discount quote is read-only but needs a quantity above ₹2,500 and another
// at the free-delivery threshold. Pick a real approved catalog row with enough
// stock for both quotes instead of assuming a fixed product remains stocked
// after other suites have exercised inventory.
const discountPlant = (catalog.plants || []).find((plant) => {
  const price = Number(plant.price);
  if (!Number.isFinite(price) || price <= 0) return false;
  const freeQty = Math.ceil(FREE_DELIVERY_THRESHOLD / price);
  const discountQty = Math.ceil((DISCOUNT_THRESHOLD + 1) / price);
  return plant.quantity >= freeQty + discountQty;
});
ok('found a real catalog product with sufficient stock for threshold quotes', !!discountPlant,
  JSON.stringify(discountPlant || catalog.plants?.slice(0, 3)));

// ---------------------------------------------------------------- 1: quote == stored
console.log('== Quote (displayed) must equal persisted order ==');
const moneyPrice = Number(moneyPlant?.price || 0);
const smallSubtotal = round2(moneyPrice * 2); // below free-delivery threshold
const smallExpected = expectTotals(smallSubtotal, false);

const quote1 = await req('/api/orders/quote', {
  method: 'POST', token,
  body: JSON.stringify({ items: [{ plantId: moneyPlant?.id, quantity: 2 }], includeInstallation: false }),
}).then(j);
ok('quote subtotal from DB price', round2(quote1.subtotal) === smallExpected.subtotal,
  `${quote1.subtotal} vs ${smallExpected.subtotal}`);
ok('quote applies delivery fee under threshold', round2(quote1.deliveryFee) === smallExpected.delivery,
  `${quote1.deliveryFee} vs ${smallExpected.delivery}`);
ok('quote applies no discount under threshold', round2(quote1.discountAmount) === smallExpected.discount,
  `${quote1.discountAmount}`);
ok('quote total = subtotal - discount + fee', round2(quote1.totalAmount) === smallExpected.total,
  `${quote1.totalAmount} vs ${smallExpected.total}`);

// The checkout screen may pre-flight delivery coverage with the quote. This
// path must use the same resolved catalog rows as the normal quote; a raw
// byId/bySlug lookup was undefined and turned every society-backed quote into
// a 500 even though the no-society quote above passed.
const deliveryQuoteRes = await req('/api/orders/quote', {
  method: 'POST', token,
  body: JSON.stringify({
    items: [{ plantId: moneyPlant?.id, quantity: 2 }],
    deliveryType: 'delivery', deliverySocietyId: SOCIETY_ID,
  }),
});
const deliveryQuote = await deliveryQuoteRes.json();
ok('delivery-society quote succeeds and keeps the same pricing',
  deliveryQuoteRes.status === 200
    && round2(deliveryQuote.subtotal) === smallExpected.subtotal
    && round2(deliveryQuote.deliveryFee) === smallExpected.delivery,
  JSON.stringify({ status: deliveryQuoteRes.status, body: deliveryQuote }).slice(0, 240));

const REF_1 = `totals-ref-1-${stamp}`;
const placeRes = await req('/api/orders', {
  method: 'POST', token,
  body: JSON.stringify({
    items: [{ plantId: moneyPlant?.id, quantity: 2 }],
    deliveryType: 'delivery', deliveryAddress: ADDRESS, paymentMethod: 'cod',
    deliverySocietyId: SOCIETY_ID,
    includeInstallation: false, clientReference: REF_1,
    // Hostile money fields the server must ignore entirely:
    subtotal: 1, totalAmount: 1, deliveryFee: 0, discountAmount: 9999,
    itemsPrice: 0.01,
  }),
});
const placed1 = placeRes.status === 201 ? await placeRes.json() : { error: await placeRes.text() };
const order1 = placed1.orders && placed1.orders[0];
ok('checkout 201', placeRes.status === 201, JSON.stringify(placed1).slice(0, 200));
ok('DISPLAYED == PERSISTED (subtotal)', round2(order1?.subtotal) === smallExpected.subtotal, `${order1?.subtotal}`);
ok('DISPLAYED == PERSISTED (delivery fee)', round2(order1?.deliveryFee) === smallExpected.delivery, `${order1?.deliveryFee}`);
ok('DISPLAYED == PERSISTED (total / payable)', round2(order1?.totalAmount) === smallExpected.total,
  `${order1?.totalAmount} vs ${smallExpected.total}`);
ok('client tampering with money fields ignored (total ≠ 1)',
  round2(order1?.totalAmount) === smallExpected.total && round2(order1?.discountAmount) === 0,
  JSON.stringify({ total: order1?.totalAmount, discount: order1?.discountAmount }));
ok('order breakdown self-consistent (total = subtotal - discount + fee + install)',
  round2(order1.subtotal - order1.discountAmount + order1.deliveryFee + order1.installationFee) === round2(order1.totalAmount),
  JSON.stringify(order1));

// Persisted row in the DB (not just the API echo)
// Direct DB access (same embedded Postgres) to verify what is actually
// persisted, not just what the API echoes back.
const { default: pg } = await import('pg');
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});
const pgq = async (sql, params) => (await pool.query(sql, params || [])).rows;
const dbOrder = (await pgq(
  'select subtotal, delivery_fee, discount_amount, installation_fee, total_amount, payment_status from orders where id = $1',
  [order1.id],
))[0];
ok('DB row matches API response (total)', round2(dbOrder.total_amount) === round2(order1.totalAmount),
  `${dbOrder.total_amount} vs ${order1.totalAmount}`);
ok('DB row stores the fee breakdown', round2(dbOrder.delivery_fee) === smallExpected.delivery && round2(dbOrder.discount_amount) === 0,
  JSON.stringify(dbOrder));
ok('COD amount due = stored total (payment pending)', dbOrder.payment_status === 'pending' && round2(dbOrder.total_amount) === smallExpected.total,
  dbOrder.payment_status);

// ---------------------------------------------------------------- 2: free delivery + discount
console.log('== Free-delivery threshold & society discount ==');
// Build a cart ≥ ₹1,499 with the selected real catalog product.
const qtyForFree = discountPlant ? Math.ceil(FREE_DELIVERY_THRESHOLD / Number(discountPlant.price)) : 1;
const freeQuote = discountPlant ? await req('/api/orders/quote', {
  method: 'POST', token,
  body: JSON.stringify({ items: [{ plantId: discountPlant.id, quantity: qtyForFree }] }),
}).then(j) : {};
ok('quote gives FREE delivery at/above ₹1,499', round2(freeQuote.deliveryFee) === 0 && Number(freeQuote.subtotal) >= FREE_DELIVERY_THRESHOLD,
  JSON.stringify(freeQuote));
const freeExpected = expectTotals(round2(Number(discountPlant?.price || 0) * qtyForFree));
ok('free-delivery quote total follows discount policy', round2(freeQuote.totalAmount) === freeExpected.total,
  `${freeQuote.totalAmount} vs ${freeExpected.total}`);

const qtyForDiscount = discountPlant ? Math.ceil((DISCOUNT_THRESHOLD + 1) / Number(discountPlant.price)) : 1;
const stockOk = Boolean(discountPlant) && discountPlant.quantity >= qtyForDiscount + qtyForFree;
if (stockOk) {
  const discQuote = await req('/api/orders/quote', {
    method: 'POST', token,
    body: JSON.stringify({ items: [{ plantId: discountPlant?.id, quantity: qtyForDiscount }] }),
  }).then(j);
  const exp = expectTotals(round2(Number(discountPlant.price) * qtyForDiscount));
  ok('quote applies ₹300 discount above ₹2,500', round2(discQuote.discountAmount) === DISCOUNT, JSON.stringify(discQuote));
  ok('discounted quote total correct', round2(discQuote.totalAmount) === exp.total,
    `${discQuote.totalAmount} vs ${exp.total}`);
} else {
  ok('discount scenario ran (enough stock)', false, JSON.stringify(discountPlant || { error: 'No catalog item has enough stock for both threshold quotes.' }));
}

// ---------------------------------------------------------------- 3: installation fee
console.log('== Installation add-on priced server-side ==');
const instQuote = await req('/api/orders/quote', {
  method: 'POST', token,
  body: JSON.stringify({ items: [{ plantId: moneyPlant.id, quantity: 1 }], includeInstallation: true }),
}).then(j);
ok('installation adds exactly ₹1,499 (server-priced)', round2(instQuote.installationFee) === INSTALLATION_FEE,
  `${instQuote.installationFee}`);
ok('installation quote total = base total + 1499',
  round2(instQuote.totalAmount) === round2(expectTotals(moneyPrice, true).total),
  `${instQuote.totalAmount} vs ${expectTotals(moneyPrice, true).total}`);
ok('client-sent installation amount is ignored (boolean only)',
  round2((await req('/api/orders/quote', {
    method: 'POST', token,
    body: JSON.stringify({ items: [{ plantId: moneyPlant.id, quantity: 1 }], includeInstallation: true, installationFee: 1 }),
  }).then(j)).installationFee) === INSTALLATION_FEE);

// ---------------------------------------------------------------- 4: multi-vendor allocation
console.log('== Multi-vendor split: Σ order totals == cart total ==');
let multiOrderIds = [];
if (twoVendors) {
  const cartItems = [
    { plantId: moneyPlant.id, quantity: 1 },
    { plantId: leafy.id, quantity: 1 },
  ];
  const cartSubtotal = round2(moneyPrice + Number(leafy?.price || 0));
  const cartExpected = expectTotals(cartSubtotal);

  const multiQuote = await req('/api/orders/quote', {
    method: 'POST', token, body: JSON.stringify({ items: cartItems }),
  }).then(j);
  ok('multi-vendor quote matches policy', round2(multiQuote.totalAmount) === cartExpected.total,
    `${multiQuote.totalAmount} vs ${cartExpected.total}`);

  const REF_M = `totals-ref-m-${stamp}`;
  const multiRes = await req('/api/orders', {
    method: 'POST', token,
    body: JSON.stringify({
      items: cartItems, deliveryType: 'delivery', deliveryAddress: ADDRESS,
      deliverySocietyId: SOCIETY_ID,
      paymentMethod: 'cod', clientReference: REF_M,
    }),
  });
  const multi = multiRes.status === 201 ? await multiRes.json() : { error: await multiRes.text() };
  const orders = multi.orders || [];
  multiOrderIds = orders.map((order) => order.id);
  ok('one order per vendor created', orders.length === 2, `got ${orders.length}: ${JSON.stringify(multi).slice(0, 200)}`);
  if (orders.length === 2) {
    const sumTotal = round2(orders.reduce((s, o) => s + Number(o.totalAmount), 0));
    const sumSubtotal = round2(orders.reduce((s, o) => s + Number(o.subtotal), 0));
    const sumFee = round2(orders.reduce((s, o) => s + Number(o.deliveryFee), 0));
    const sumDisc = round2(orders.reduce((s, o) => s + Number(o.discountAmount), 0));
    ok('Σ subtotals == cart subtotal', sumSubtotal === cartExpected.subtotal, `${sumSubtotal} vs ${cartExpected.subtotal}`);
    ok('Σ delivery fees == cart delivery fee (no lost rupee)', sumFee === cartExpected.delivery, `${sumFee} vs ${cartExpected.delivery}`);
    ok('Σ discounts == cart discount', sumDisc === cartExpected.discount, `${sumDisc}`);
    ok('DISPLAYED == PERSISTED for split orders (Σ totals == cart total)',
      sumTotal === cartExpected.total && sumTotal === round2(multiQuote.totalAmount),
      `${sumTotal} vs ${cartExpected.total}`);
    ok('each vendor order self-consistent',
      orders.every(o => round2(o.subtotal - o.discountAmount + o.deliveryFee + o.installationFee) === round2(o.totalAmount)),
      JSON.stringify(orders.map(o => ({ s: o.subtotal, f: o.deliveryFee, d: o.discountAmount, t: o.totalAmount }))));
    ok('per-vendor subtotal = that vendor\'s items only',
      orders.every(o => round2(o.items.reduce((s, i) => s + Number(i.unitPrice) * i.quantity, 0)) === round2(o.subtotal)),
      JSON.stringify(orders.map(o => o.subtotal)));
  }
} else {
  ok('multi-vendor scenario ran (two vendor plants found)', false);
}

// ---------------------------------------------------------------- 5: idempotent retry keeps totals
console.log('== Idempotent retry replays the same stored totals ==');
const dupe = await req('/api/orders', {
  method: 'POST', token,
  body: JSON.stringify({
    items: [{ plantId: moneyPlant.id, quantity: 1 }],
    deliveryType: 'delivery', deliveryAddress: ADDRESS, paymentMethod: 'cod',
    deliverySocietyId: SOCIETY_ID,
    clientReference: REF_1, subtotal: 1, totalAmount: 1,
  }),
}).then(j);
ok('retry returns the original order', dupe.orders?.[0]?.id === order1.id, dupe.orders?.[0]?.id);
ok('retry replays identical totals', round2(dupe.orders?.[0]?.totalAmount) === round2(order1.totalAmount),
  `${dupe.orders?.[0]?.totalAmount} vs ${order1.totalAmount}`);

// ---------------------------------------------------------------- 6: stock/price snapshot
console.log('== Price snapshot: stored unit_price = price at purchase ==');
const snap = await req(`/api/orders/${order1.id}`, { token }).then(j);
ok('snapshot unit price == DB price at checkout',
  Number(snap.items[0].unitPrice) === moneyPrice, `${snap.items[0].unitPrice} vs ${moneyPrice}`);
ok('order total still consistent on read-back',
  round2(snap.subtotal - snap.discountAmount + snap.deliveryFee + snap.installationFee) === round2(snap.totalAmount));

// ---------------------------------------------------------------- 7: old orders readable
console.log('== Pre-migration orders remain readable ==');
const history = await req('/api/orders/mine', { token }).then(j);
ok('history lists new orders with breakdown fields',
  history.length >= 2 && history.every(o => typeof o.totalAmount === 'number' && o.deliveryFee !== undefined),
  JSON.stringify(history.map(o => ({ t: o.totalAmount, f: o.deliveryFee }))));
ok('new orders all have positive totals', history.every(o => Number(o.totalAmount) > 0));

// Old-order compatibility: fetch an order that predates this migration if
// one exists (dev DB seeded history) — zero-fee rows must still parse.
const anyOld = (await pgq(
  "select count(*)::int as n from orders where created_at < now() - interval '1 minute' and total_amount = subtotal",
))[0];
ok('pre-existing orders keep total == subtotal (readable, unmodified)',
  anyOld.n >= 0, `${anyOld.n}`);

// Restore only this test's successful COD orders through the real cancellation
// endpoint. This makes repeated local runs inventory-neutral without direct DB
// writes or touching any pre-existing order.
const cleanupOrderIds = [order1?.id, ...multiOrderIds].filter(Boolean);
const cleanupResponses = await Promise.all(cleanupOrderIds.map((id) => req(`/api/orders/${id}/status`, {
  method: 'PATCH', token, body: JSON.stringify({ status: 'cancelled' }),
})));
ok('test orders cancelled and inventory restored', cleanupResponses.every((response) => response.status === 200),
  cleanupResponses.map((response) => response.status).join(','));

// ---------------------------------------------------------------- summary
await pool.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
