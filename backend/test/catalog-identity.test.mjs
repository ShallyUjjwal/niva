// Catalog identity — the multi-vendor listing contract (Batch F §1).
//
// One product listing = one `plants` row. A slug is a browse/deep-link alias
// and resolves ONLY when exactly one listing uses it. When two nurseries list
// the same product under one slug the API must refuse and return the
// candidates: the previous behaviour (first-row for GET, last-row-wins for
// checkout) silently priced and attributed the order to a nursery the
// customer never chose.
//
// Fixture: the harness creates `shared-calathea` on two approved vendors
// (distinct price + stock). Nothing else in the catalog is modified; every
// order this file creates is cancelled at the end.
//
// Run: node backend/test/catalog-identity.test.mjs   (isolated harness only)
import pg from 'pg';

import { assertIsolation } from './isolation-guard.mjs';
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

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

const stamp = Date.now();
const signup = async (tag) => j(await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `identity.${tag}.${stamp}@example.com`, password: 'password123', fullName: `Identity ${tag}` }),
}));

// ---------------------------------------------------------------- fixtures
console.log('== Fixtures ==');
const listings = (await db.query(
  `select p.id, p.slug, p.name, p.price::float8 as price, p.quantity, p.vendor_id,
          v.slug as vendor_slug, v.business_name, v.city
     from plants p join vendors v on v.id = p.vendor_id
    where p.slug = $1 order by p.price asc`,
  ['shared-calathea'],
)).rows;
ok('shared slug belongs to two listings', listings.length === 2, `got ${listings.length}`);
ok('the two listings are different nurseries', listings[0]?.vendor_id !== listings[1]?.vendor_id,
  listings.map((l) => l.vendor_slug).join(','));
ok('the two listings carry different prices', listings[0]?.price !== listings[1]?.price,
  listings.map((l) => l.price).join(' / '));

const unique = (await db.query(
  `select p.id, p.slug, p.price::float8 as price, p.quantity, p.vendor_id
     from plants p join vendors v on v.id = p.vendor_id
    where p.slug = 'money-plant-golden' and v.verification_status = 'approved'`,
)).rows;
ok('a unique-slug product exists for the compatibility check', unique.length === 1, `got ${unique.length}`);

const customer = await signup('a');
ok('customer signup', !!customer.token);
const societyId = (await j(await req('/api/locations/societies?q=ATS%20Village')))[0]?.id || null;
ok('resolved a delivery society', !!societyId);

const orderPayload = (plantId, ref) => JSON.stringify({
  items: [{ plantId, quantity: 1 }],
  deliveryType: 'delivery',
  deliveryAddress: 'Flat 12, Tower 2, ATS Village, Sector 93A, Noida',
  deliverySocietyId: societyId,
  paymentMethod: 'cod',
  clientReference: ref,
});

// ------------------------------------------------- 1. browse-time resolution
console.log('== Detail lookup: ambiguous slug is refused, not guessed ==');
const detailRes = await req('/api/plants/shared-calathea');
const detail = await j(detailRes);
ok('ambiguous slug answers 409', detailRes.status === 409, `got ${detailRes.status}`);
ok('the refusal is machine-readable', detail.code === 'AMBIGUOUS_PLANT_SLUG', JSON.stringify(detail).slice(0, 120));
ok('both listings are offered as candidates', Array.isArray(detail.candidates) && detail.candidates.length === 2,
  JSON.stringify(detail.candidates?.map((c) => c.vendorSlug)));
const candIds = new Set((detail.candidates || []).map((c) => c.id));
ok('candidates are the real listing ids', listings.every((l) => candIds.has(l.id)));
ok('candidates carry vendor identity', (detail.candidates || []).every((c) => !!c.vendorSlug && !!c.vendorName));
ok('candidates carry their own price', (detail.candidates || []).every((c) => {
  const row = listings.find((l) => l.id === c.id);
  return row && Number(c.price) === Number(row.price);
}));

// Each listing is still individually addressable — that is the whole point.
for (const listing of listings) {
  const res = await req(`/api/plants/${listing.id}`);
  const body = await j(res);
  ok(`listing ${listing.vendor_slug} resolves by its id`, res.status === 200 && body.id === listing.id,
    `got ${res.status}`);
  ok(`listing ${listing.vendor_slug} reports its own price`,
    Number(body.price) === Number(listing.price), `${body.price} vs ${listing.price}`);
  ok(`listing ${listing.vendor_slug} reports its own vendor`,
    body.vendorSlug === listing.vendor_slug, `${body.vendorSlug} vs ${listing.vendor_slug}`);
}

const uniqueRes = await req(`/api/plants/${unique[0].slug}`);
const uniqueBody = await j(uniqueRes);
ok('a unique slug still resolves exactly as before', uniqueRes.status === 200 && uniqueBody.id === unique[0].id,
  `got ${uniqueRes.status}`);

// ------------------------------------------------------- 2. quote refuses
console.log('== Quote: ambiguous slug is refused ==');
const quoteRes = await req('/api/orders/quote', {
  method: 'POST', token: customer.token,
  body: JSON.stringify({ items: [{ plantId: 'shared-calathea', quantity: 1 }] }),
});
const quote = await j(quoteRes);
ok('quote for an ambiguous slug answers 409', quoteRes.status === 409, `got ${quoteRes.status}`);
ok('quote refusal lists the candidates', Array.isArray(quote.candidates) && quote.candidates.length === 2);
ok('quote returns no prices to guess from', quote.subtotal === undefined && quote.totalAmount === undefined,
  JSON.stringify(quote).slice(0, 120));

// --------------------------------------------------- 3. order refuses
console.log('== Checkout: ambiguous slug is refused, nothing is written ==');
const beforeCount = Number((await db.query('select count(*)::int n from orders')).rows[0].n);
const ambiguousOrder = await req('/api/orders', {
  method: 'POST', token: customer.token, body: orderPayload('shared-calathea', `amb-${stamp}`),
});
const ambiguousBody = await j(ambiguousOrder);
ok('checkout with an ambiguous slug answers 409', ambiguousOrder.status === 409, `got ${ambiguousOrder.status}: ${JSON.stringify(ambiguousBody).slice(0, 120)}`);
ok('checkout refusal lists the candidates', Array.isArray(ambiguousBody.candidates) && ambiguousBody.candidates.length === 2);
const afterCount = Number((await db.query('select count(*)::int n from orders')).rows[0].n);
ok('no order row was created', afterCount === beforeCount, `${beforeCount} → ${afterCount}`, );

// --------------------------------- 4. each listing orders independently
console.log('== Each listing orders from its own nursery, at its own price ==');
const createdOrders = [];
for (const [i, listing] of listings.entries()) {
  const res = await req('/api/orders', {
    method: 'POST', token: customer.token, body: orderPayload(listing.id, `ident-${i}-${stamp}`),
  });
  const body = await j(res);
  const order = body.orders?.[0];
  ok(`order for ${listing.vendor_slug} is created`, res.status === 201 && !!order?.id,
    `got ${res.status} ${JSON.stringify(body).slice(0, 120)}`);
  if (!order) continue;
  createdOrders.push(order.id);

  ok(`${listing.vendor_slug}: order is attributed to that nursery`,
    order.vendorSlug === listing.vendor_slug, `${order.vendorSlug} vs ${listing.vendor_slug}`);
  ok(`${listing.vendor_slug}: persisted item points at that listing`,
    order.items?.[0]?.plantId === listing.id, `${order.items?.[0]?.plantId}`);
  ok(`${listing.vendor_slug}: charged that listing's price`,
    Number(order.items?.[0]?.unitPrice) === Number(listing.price),
    `${order.items?.[0]?.unitPrice} vs ${listing.price}`);

  // The row a vendor actually receives must match too.
  const row = (await db.query(
    `select oi.plant_id, oi.unit_price::float8 as price, o.vendor_id
       from orders o join order_items oi on oi.order_id = o.id
      where o.id = $1`, [order.id],
  )).rows[0];
  ok(`${listing.vendor_slug}: DB item and order agree with the listing`,
    row?.plant_id === listing.id && Number(row.price) === Number(listing.price) && row.vendor_id === listing.vendor_id,
    JSON.stringify(row));
}

// ----------------------------------------------- 5. cart keeps them apart
console.log('== Server cart keeps two listings of one slug apart ==');
const cartAdd = [];
for (const listing of listings) {
  const res = await req('/api/account/cart/items', {
    method: 'POST', token: customer.token,
    body: JSON.stringify({ plantId: listing.id, quantity: 1 }),
  });
  cartAdd.push(res.status);
}
ok('both listings can sit in one cart', cartAdd.every((s) => s === 200 || s === 201), cartAdd.join(','));

const cart = await j(await req('/api/account/cart', { token: customer.token }));
const cartRows = Array.isArray(cart) ? cart : (cart.items || cart.cart || []);
const cartIds = cartRows.map((c) => c.plantId || c.id);
ok('cart lines are distinct listings (not one merged slug)',
  listings.every((l) => cartIds.includes(l.id)) && cartIds.length >= 2,
  JSON.stringify(cartIds));

// Updating one line must not touch the other.
const first = listings[0];
await req(`/api/account/cart/items/${first.id}`, {
  method: 'PATCH', token: customer.token, body: JSON.stringify({ quantity: 3 }),
});
const cartAfter = await j(await req('/api/account/cart', { token: customer.token }));
const cartAfterRows = Array.isArray(cartAfter) ? cartAfter : (cartAfter.items || cartAfter.cart || []);
const qtyOf = (id) => cartAfterRows.find((c) => (c.plantId || c.id) === id)?.quantity;
ok('quantity update is scoped to that listing', qtyOf(first.id) === 3, `got ${qtyOf(first.id)}`);
ok('the other listing keeps its own quantity', qtyOf(listings[1].id) === 1, `got ${qtyOf(listings[1].id)}`);

// An ambiguous slug in the cart API is refused for the same reason.
const cartAmbiguous = await req('/api/account/cart/items', {
  method: 'POST', token: customer.token, body: JSON.stringify({ plantId: 'shared-calathea', quantity: 1 }),
});
ok('cart rejects an ambiguous slug', cartAmbiguous.status === 409, `got ${cartAmbiguous.status}`);

// --------------------------------------------------------------- cleanup
console.log('== Cleanup (cancel this run\'s orders, empty the cart) ==');
for (const id of createdOrders) {
  await req(`/api/orders/${id}/status`, {
    method: 'PATCH', token: customer.token, body: JSON.stringify({ status: 'cancelled' }),
  });
}
for (const c of cartAfterRows) {
  await req(`/api/account/cart/items/${c.plantId || c.id}`, { method: 'DELETE', token: customer.token });
}
const stillOpen = Number((await db.query(
  'select count(*)::int n from orders where client_reference like $1 and status <> $2',
  [`%${stamp}%`, 'cancelled'],
)).rows[0].n);
ok('every order this suite created is cancelled', stillOpen === 0, `open=${stillOpen}`);

await db.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
