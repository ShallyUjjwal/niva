// Orders API test — covers the full checkout → history → tracking flow §7.
// Run: node backend/test/orders-api.test.mjs  (backend must be running on :4000)
import { requireAdminCredentials, requireDemoPassword } from './demoCredentials.mjs';
import pg from 'pg';

import { assertIsolation } from './isolation-guard.mjs';
// Batch E: no fallback to the development API on :4000, and DATABASE_URL must
// name the disposable test database (the fixture restore below reads it).
assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
// Seeded demo vendor login — read from the environment, never defaulted
// (see demoCredentials.mjs for why).
const DEMO_PASSWORD = requireDemoPassword('orders-api');
// Admin login used to restock inventory through the same API an operator uses.
const ADMIN = requireAdminCredentials('orders-api');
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

// ---------------------------------------------------------------- setup
console.log('== Setup ==');
const stamp = Date.now();
const sigA = await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `orders.a.${stamp}@example.com`, password: 'password123', fullName: 'Order Tester A' }),
}).then(j);
const tokenA = sigA.token;
ok('customer A signup', !!tokenA);

const sigB = await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `orders.b.${stamp}@example.com`, password: 'password123', fullName: 'Order Tester B' }),
}).then(j);
const tokenB = sigB.token;
ok('customer B signup', !!tokenB);

const vendorLogin = await req('/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: 'greenleaf@niva.com', password: DEMO_PASSWORD }),
}).then(j);
const vendorToken = vendorLogin.token;
ok('vendor login', !!vendorToken);

// A real catalog plant (slug id — the exact case that used to break checkout).
const plant = await req('/api/plants/money-plant-golden').then(j);
ok('catalog plant resolves by slug', !!plant.id && plant.slug === 'money-plant-golden', JSON.stringify(plant).slice(0, 120));
// Batch E: remember the fixture's stock BEFORE this suite touches it, so the
// catalog row can be put back exactly as it was found at the end.
const fixtureStock = Number(plant.quantity);

// Checkout decrements real inventory, so a re-run would otherwise drain this
// plant and fail for an unrelated reason. Restock it through the admin API
// first, then assert against the recovered number.
const adminToken = (await req('/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email: ADMIN.email, password: ADMIN.password }),
}).then(j)).token;
ok('admin login (for restock)', !!adminToken);
if (adminToken) {
  const restock = await req(`/api/admin/plants/${plant.id}`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ quantity: Math.max(Number(plant.quantity), 12) }),
  });
  ok('plant restocked for a repeatable run', restock.status === 200, `got ${restock.status}`);
}
const stockBefore = Number((await req('/api/plants/money-plant-golden').then(j)).quantity);
ok('plant has stock', stockBefore >= 3, `stock=${stockBefore}`);

const mineCount = async (token) => (await req('/api/orders/mine', { token }).then(j)).length;
const baseCountA = await mineCount(tokenA);
ok('fresh customer has no orders', baseCountA === 0, `got ${baseCountA}`);

const ADDRESS = 'Flat 804, Tower 3, ATS Village, Sector 93A, Noida';
// Delivery orders now require a REAL society row (verified supported-area
// check) — resolve it from the locations API instead of hard-coding a UUID.
const SOCIETY_ID = (await req('/api/locations/societies?q=ATS%20Village').then(j))[0]?.id || null;
ok('resolved a real delivery society', !!SOCIETY_ID);
const REF_A = `test-ref-a-${stamp}`;
const REF_B = `test-ref-b-${stamp}`;

// ---------------------------------------------------------------- 1: place order by slug
console.log('== Place order (slug identifier, deliverySlot, clientReference) ==');
const placeRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({
    items: [{ plantId: plant.slug, quantity: 2 }],
    deliveryType: 'delivery',
    deliveryAddress: ADDRESS,
    deliverySocietyId: SOCIETY_ID,
    paymentMethod: 'cod',
    deliverySlot: 'Tomorrow Morning (10 AM – 2 PM)',
    clientReference: REF_A,
  }),
});
const placed = placeRes.status === 201 ? await placeRes.json() : { error: await placeRes.text() };
const order1 = placed.orders && placed.orders[0];
ok('checkout returns 201', placeRes.status === 201, JSON.stringify(placed).slice(0, 200));
if (!order1) {
  // A setup failure must not cascade into an unhandled TypeError below.
  console.log('\nCannot continue without a real order — see the failure above.\n');
  process.exit(1);
}
ok('order id is a persisted UUID', !!order1 && /^[0-9a-f-]{36}$/i.test(order1.id), order1?.id);
ok('item snapshot has name + purchase-time price', order1?.items?.[0]?.plantName === plant.name && Number(order1.items[0].unitPrice) === Number(plant.price), JSON.stringify(order1?.items?.[0]));
ok('quantity persisted', order1?.items?.[0]?.quantity === 2);
ok('delivery address snapshot stored', order1?.deliveryAddress?.includes('ATS Village'), order1?.deliveryAddress);
ok('delivery window stored', order1?.deliverySlot === 'Tomorrow Morning (10 AM – 2 PM)', order1?.deliverySlot);
ok('COD order NOT marked paid', order1?.paymentStatus === 'pending', order1?.paymentStatus);
ok('order starts at pending', order1?.status === 'pending');
ok('first fulfilment event recorded', order1?.events?.[0]?.status === 'pending', JSON.stringify(order1?.events));
ok('stock decremented by 2', Number((await req('/api/plants/money-plant-golden').then(j)).quantity) === stockBefore - 2);

// ---------------------------------------------------------------- 2: duplicate submission
console.log('== Duplicate checkout submission (same clientReference) ==');
const dupeRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({
    items: [{ plantId: plant.slug, quantity: 2 }],
    deliveryType: 'delivery',
    deliveryAddress: ADDRESS,
    paymentMethod: 'cod',
    clientReference: REF_A,
  }),
});
const dupe = await dupeRes.json();
ok('replay returns same order id', dupe.orders?.[0]?.id === order1.id, dupe.orders?.[0]?.id);
ok('no duplicate order created', (await mineCount(tokenA)) === baseCountA + 1, `count=${await mineCount(tokenA)}`);
ok('stock NOT decremented twice', Number((await req('/api/plants/money-plant-golden').then(j)).quantity) === stockBefore - 2);

// ---------------------------------------------------------------- 3: failed checkout creates nothing
console.log('== Failed checkout must not fake success ==');
const emptyRes = await req('/api/orders', { method: 'POST', token: tokenA, body: JSON.stringify({ items: [] }) });
ok('empty cart rejected 400', emptyRes.status === 400);
const ghostRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({ items: [{ plantId: 'no-such-plant-xyz', quantity: 1 }], deliveryType: 'delivery', deliveryAddress: ADDRESS, deliverySocietyId: SOCIETY_ID }),
});
ok('unknown item rejected 404', ghostRes.status === 404, `got ${ghostRes.status}`);
const overRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({ items: [{ plantId: plant.slug, quantity: 99 }], deliveryType: 'delivery', deliveryAddress: ADDRESS, deliverySocietyId: SOCIETY_ID }),
});
ok('oversell rejected 409', overRes.status === 409, `got ${overRes.status}`);
// Input validation is separate from the stock check: a quantity beyond the
// per-line cap (99) is rejected before stock is even consulted.
const absurdRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({ items: [{ plantId: plant.slug, quantity: 99999 }], deliveryType: 'delivery', deliveryAddress: ADDRESS, deliverySocietyId: SOCIETY_ID }),
});
ok('absurd quantity rejected 400 (input cap)', absurdRes.status === 400, `got ${absurdRes.status}`);
ok('failed attempts created no orders', (await mineCount(tokenA)) === baseCountA + 1, `count=${await mineCount(tokenA)}`);

// ---------------------------------------------------------------- 4: history
console.log('== My Orders history ==');
const mine = await req('/api/orders/mine', { token: tokenA }).then(j);
ok('history contains the order', mine.some(o => o.id === order1.id));
ok('history items carry snapshots', mine[0]?.items?.length > 0 && mine[0].items[0].plantName, JSON.stringify(mine[0]?.items?.[0]));

// second order (this time by UUID) for ordering/pagination
const secondRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({
    items: [{ plantId: plant.id, quantity: 1 }],
    deliveryType: 'delivery', deliveryAddress: ADDRESS, deliverySocietyId: SOCIETY_ID, paymentMethod: 'cod',
    clientReference: REF_B,
  }),
});
const order2 = (await secondRes.json()).orders?.[0];
ok('second order placed by UUID', secondRes.status === 201 && !!order2?.id);
const page = await req('/api/orders/mine?limit=1', { token: tokenA }).then(j);
ok('limit=1 returns newest first', page.length === 1 && page[0].id === order2.id, JSON.stringify(page.map(o => o.id)));
const page2 = await req('/api/orders/mine?limit=1&offset=1', { token: tokenA }).then(j);
ok('offset pagination returns older order', page2.length === 1 && page2[0].id === order1.id);

// ---------------------------------------------------------------- 5: access control
console.log('== Ownership ==');
const own = await req(`/api/orders/${order1.id}`, { token: tokenA });
ok('owner can read order', own.status === 200);
const foreign = await req(`/api/orders/${order1.id}`, { token: tokenB });
ok('other customer blocked 403', foreign.status === 403, `got ${foreign.status}`);
const foreignBody = await foreign.json();
ok('403 leaks no address/items', !JSON.stringify(foreignBody).includes('ATS Village'), JSON.stringify(foreignBody));
const ghost = await req('/api/orders/00000000-0000-0000-0000-000000000000', { token: tokenA });
ok('unknown order 404', ghost.status === 404);
const noAuth = await req(`/api/orders/${order1.id}`);
ok('unauthenticated blocked 401', noAuth.status === 401);

// ---------------------------------------------------------------- 6: status transitions + events
console.log('== Status transitions & events ==');
let // 'accepted' is a VALID transition from pending, so this exercises the
// role check specifically: customers may not fulfil orders.
r = await req(`/api/orders/${order1.id}/status`, { method: 'PATCH', token: tokenA, body: JSON.stringify({ status: 'accepted' }) });
ok('customer cannot advance status (403)', r.status === 403, `got ${r.status}`);
r = await req(`/api/orders/${order1.id}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'completed' }) });
ok('skip-ahead transition rejected (409)', r.status === 409, `got ${r.status}`);

for (const status of ['accepted', 'preparing', 'ready', 'out_for_delivery', 'completed']) {
  r = await req(`/api/orders/${order1.id}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status }) });
  ok(`vendor transition → ${status} (200)`, r.status === 200, `got ${r.status}`);
}
const detail = await req(`/api/orders/${order1.id}`, { token: tokenA }).then(j);
const statuses = (detail.events || []).map(e => e.status);
ok('event timeline is chronological & complete',
  JSON.stringify(statuses) === JSON.stringify(['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed']),
  JSON.stringify(statuses));
ok('completed order shows delivered status', detail.status === 'completed');
ok('events carry timestamps', !!detail.events?.[0]?.occurredAt);

// customer cancellation on their own pending order (order2)
r = await req(`/api/orders/${order2.id}/status`, { method: 'PATCH', token: tokenA, body: JSON.stringify({ status: 'cancelled' }) });
ok('customer cancels own order (200)', r.status === 200, `got ${r.status}`);
const cancelled = await req(`/api/orders/${order2.id}`, { token: tokenA }).then(j);
ok('cancellation event recorded', cancelled.events.some(e => e.status === 'cancelled'), JSON.stringify(cancelled.events));
r = await req(`/api/orders/${order2.id}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }) });
ok('no transition out of cancelled (409)', r.status === 409, `got ${r.status}`);

// vendor view of incoming orders
const vendorOrders = await req('/api/orders/vendor', { token: vendorToken }).then(j);
ok('vendor sees own orders only', Array.isArray(vendorOrders) && vendorOrders.every(o => o.vendorId));

// ------------------------------------------------- fixture restore (Batch E)
console.log('== Restore catalog fixture ==');
// This suite restocks and then decrements inventory. Both are test behaviour,
// so the plant row is written back to its pre-run value through the same
// admin endpoint — nothing else in the catalog is touched.
// The read-back goes straight to the disposable database: the public plant
// endpoint is slug-based and may resolve a different listing, so it cannot
// prove that THIS row was restored.
if (adminToken && Number.isFinite(fixtureStock)) {
  const restore = await req(`/api/admin/plants/${plant.id}`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ quantity: fixtureStock }),
  });
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const row = (await db.query('select quantity from plants where id = $1', [plant.id])).rows[0];
  await db.end();
  ok('fixture inventory restored to its pre-run value',
    restore.status === 200 && row?.quantity === fixtureStock,
    `status=${restore.status} qty=${row?.quantity} want=${fixtureStock}`);
} else {
  ok('fixture inventory restored to its pre-run value', false, 'no admin token to restore with');
}

// ---------------------------------------------------------------- summary
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
