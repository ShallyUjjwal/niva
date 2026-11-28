// Guest / auth-boundary API test — §3 of the guest-checkout task.
// A guest must not create or read authenticated data by calling the API
// directly, while browsing endpoints stay open without a token.
// Run: node backend/test/guest-api.test.mjs  (backend must be running on :4000)
import { assertIsolation } from './isolation-guard.mjs';
// Batch E: no fallback to the development API on :4000.
assertIsolation({ api: true });
const BASE = process.env.API_BASE;
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: {
    'Content-Type': 'application/json',
    ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
  },
  method: opts.method || 'GET',
  body: opts.body,
});

const PLANT_SLUG = 'money-plant-golden';

console.log('== Public browse stays open (no login wall) ==');
const plants = await req('/api/plants');
ok('GET /api/plants works for guests', plants.status === 200, `got ${plants.status}`);
const detail = await req(`/api/plants/${PLANT_SLUG}`);
ok('GET /api/plants/:slug works for guests', detail.status === 200, `got ${detail.status}`);
const plantId = (await detail.json()).id;
const vendors = await req('/api/vendors');
ok('GET /api/vendors works for guests', vendors.status === 200, `got ${vendors.status}`);

console.log('== Order creation is rejected without a token ==');
const stockBefore = (await (await req(`/api/plants/${PLANT_SLUG}`)).json()).quantity;
const orderBody = JSON.stringify({
  items: [{ plantId, quantity: 1 }],
  deliveryType: 'delivery',
  deliveryAddress: 'Guest attempt, Should Fail St 1, Noida',
  paymentMethod: 'cod',
});
const noToken = await req('/api/orders', { method: 'POST', body: orderBody });
ok('POST /api/orders → 401 for guests', noToken.status === 401, `got ${noToken.status}`);
const bogusToken = await req('/api/orders', { method: 'POST', body: orderBody, token: 'not-a-real-jwt' });
ok('POST /api/orders → 401 for forged token', bogusToken.status === 401, `got ${bogusToken.status}`);
const stockAfter = (await (await req(`/api/plants/${PLANT_SLUG}`)).json()).quantity;
ok('rejected guest order did not touch stock', stockAfter === stockBefore, `${stockBefore} → ${stockAfter}`);

console.log('== Private account/order reads are rejected ==');
for (const [name, path] of [
  ['GET /api/orders/mine', '/api/orders/mine'],
  ['GET /api/account/cart', '/api/account/cart'],
  ['GET /api/account/wishlist/ids', '/api/account/wishlist/ids'],
  ['GET /api/account/addresses', '/api/account/addresses'],
]) {
  const r = await req(path);
  ok(`${name} → 401 for guests`, r.status === 401, `got ${r.status}`);
}
const writeCart = await req('/api/account/cart/items', {
  method: 'POST', body: JSON.stringify({ plantId, quantity: 1 }),
});
ok('POST /api/account/cart/items → 401 for guests', writeCart.status === 401, `got ${writeCart.status}`);
const ghost = await req('/api/orders/00000000-0000-0000-0000-000000000000');
ok('GET /api/orders/:id → 401 for guests (no ID probing)', ghost.status === 401, `got ${ghost.status}`);
const statusPatch = await req('/api/orders/00000000-0000-0000-0000-000000000000/status', {
  method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }),
});
ok('PATCH /api/orders/:id/status → 401 for guests', statusPatch.status === 401, `got ${statusPatch.status}`);

console.log('== Error responses do not leak data ==');
const leakBody = await noToken.json().catch(() => ({}));
ok('401 body carries no order data', !JSON.stringify(leakBody).includes('ATS') && !JSON.stringify(leakBody).customerId, JSON.stringify(leakBody));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
