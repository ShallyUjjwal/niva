// =====================================================================
// Batch H1 — plant archiving safety (suite A)
//
// Proves that removing a listing is archival, not deletion:
//   • the row, its images, reviews, carts, wishlists and order links survive;
//   • the listing disappears from every customer read path and cannot be
//     quoted, carted or ordered;
//   • a listing with open orders is refused unless an admin explicitly forces
//     it with a reason, and no order is ever touched by archiving;
//   • restore returns the same listing with its original price and stock;
//   • the vendor path archives too, but can never force.
//
// Run: node backend/test/admin-safety.test.mjs   (isolated harness only)
import pg from 'pg';
import { requireAdminCredentials, requireDemoPassword } from './demoCredentials.mjs';
import { assertIsolation } from './isolation-guard.mjs';

assertIsolation({ api: true, db: true });

const BASE = process.env.API_BASE;
const ADMIN = requireAdminCredentials('admin-safety');
const DEMO_PASSWORD = requireDemoPassword('admin-safety');

let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const n = async (sql, params = []) => Number((await one(sql, params))?.n ?? 0);

const j = (r) => r.json();
const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});

const login = async (email, password) => {
  const res = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  const body = await j(res);
  return body.token;
};
const signup = async (tag) => {
  const res = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: `h1.${tag}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`, password: 'password123', fullName: `H1 ${tag}` }),
  });
  return { status: res.status, ...(await j(res)) };
};

// ---------------------------------------------------------------- setup
console.log('== Setup ==');
const stamp = Date.now();
const adminToken = await login(ADMIN.email, ADMIN.password);
ok('admin login', !!adminToken);
const vendorToken = await login('greenleaf@niva.com', DEMO_PASSWORD);
ok('demo vendor login', !!vendorToken);
const customer = await signup('customer');
const customerToken = customer.token;
const customerId = customer.user?.id;
ok('customer signup with id', !!customerToken && !!customerId);

const adminMe = await req('/api/auth/me', { token: adminToken }).then(j);
const adminId = adminMe.id;

const vendorList = await req('/api/admin/vendors?status=approved', { token: adminToken }).then(j);
const hostVendor = vendorList.find((v) => v.slug === 'green-leaf-nursery');
const otherVendor = vendorList.find((v) => v.slug !== 'green-leaf-nursery');
ok('two approved vendors available as fixtures', !!hostVendor && !!otherVendor, JSON.stringify(vendorList.map((v) => v.slug)));

const uniqueName = (tag) => `H1 ${tag} ${stamp} ${Math.random().toString(36).slice(2, 6)}`;

const createPlant = async (vendorId, name, extra = {}) => {
  const res = await req('/api/admin/plants', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({ name, vendorId, price: 777, quantity: 9, ...extra }),
  });
  const body = await j(res);
  return { status: res.status, id: body.id };
};

const plantRow = (id) => one('select * from plants where id = $1', [id]);

const archive = async (id, body = {}, token = adminToken) => {
  const res = await req(`/api/admin/plants/${id}/archive`, { method: 'POST', token, body: JSON.stringify(body) });
  return { status: res.status, body: await j(res) };
};
const restorePlant = async (id, token = adminToken) => {
  const res = await req(`/api/admin/plants/${id}/restore`, { method: 'POST', token, body: '{}' });
  return { status: res.status, body: await j(res) };
};

const placeOrder = async (plantId, quantity = 1, token = customerToken) => {
  const res = await req('/api/orders', {
    method: 'POST', token,
    body: JSON.stringify({ items: [{ plantId, quantity }], deliveryType: 'pickup', paymentMethod: 'cod' }),
  });
  const body = await j(res);
  return { status: res.status, order: body.orders?.[0], body };
};
const setStatus = async (orderId, status, token = adminToken) => {
  const res = await req(`/api/orders/${orderId}/status`, { method: 'PATCH', token, body: JSON.stringify({ status }) });
  return { status: res.status, body: await j(res) };
};
const complete = async (orderId) => {
  for (const s of ['accepted', 'preparing', 'ready', 'completed']) {
    const r = await setStatus(orderId, s);
    if (r.status !== 200) return r;
  }
  return { status: 200 };
};
const catalogSearch = async (name) => req(`/api/plants?search=${encodeURIComponent(name)}&pageSize=60`).then(j);

// ------------------------------------------- 1 archiving preserves the row
console.log('== Archive preserves the listing and its dependents ==');
const nameA = uniqueName('Keep');
const plantA = await createPlant(hostVendor.id, nameA, { image: 'https://example.com/h1-keep.jpg' });
ok('admin creates a listing', plantA.status === 201 && !!plantA.id, `status=${plantA.status}`);

const seededReview = await one(
  `insert into reviews (customer_id, vendor_id, plant_id, rating, comment)
   values ($1,$2,$3,5,'H1 fixture review') returning id`,
  [customerId, hostVendor.id, plantA.id],
);
ok('fixture review inserted', !!seededReview?.id);

const cartAdd = await req('/api/account/cart/items', { method: 'POST', token: customerToken, body: JSON.stringify({ plantId: plantA.id, quantity: 1 }) });
ok('customer adds the listing to the cart', cartAdd.status === 201, `status=${cartAdd.status}`);
const wish = await req(`/api/account/wishlist/${plantA.id}`, { method: 'POST', token: customerToken, body: '{}' }).then(j);
ok('customer saves the listing', wish.wishlisted === true);

// A completed order gives history to preserve (and leaves no open order).
const orderA = await placeOrder(plantA.id, 2);
ok('order placed for the listing', orderA.status === 201 && !!orderA.order?.id, `status=${orderA.status}`);
const completeA = await complete(orderA.order.id);
ok('order completed before archiving', completeA.status === 200, `status=${completeA.status}`);

const beforeCounts = {
  reviews: await n('select count(*)::int n from reviews where plant_id = $1', [plantA.id]),
  images: await n('select count(*)::int n from plant_images where plant_id = $1', [plantA.id]),
  orders: await n('select count(*)::int n from order_items where plant_id = $1', [plantA.id]),
};
const beforeRow = await plantRow(plantA.id);

const archivedA = await archive(plantA.id, { reason: 'discontinued by nursery' });
ok('archive returns 200 with action=archived', archivedA.status === 200 && archivedA.body.action === 'archived', JSON.stringify(archivedA.body));
ok('archive is not forced by default', archivedA.body.forced === false);
ok('archive reports what still points at the listing',
  ['cartItems', 'wishlistItems', 'reviews', 'orderItems', 'images'].every((k) => typeof archivedA.body.affected?.[k] === 'number'),
  JSON.stringify(archivedA.body.affected));

const afterRow = await plantRow(plantA.id);
ok('the plant row still exists', !!afterRow);
ok('archived_at is stamped', !!afterRow?.archived_at);
ok('archived_by records the admin', afterRow?.archived_by === adminId);
ok('archive reason is stored for ops', afterRow?.archive_reason === 'discontinued by nursery');
ok('price is unchanged by archiving', Number(afterRow?.price) === Number(beforeRow.price));
ok('quantity is unchanged by archiving', afterRow?.quantity === beforeRow.quantity);
ok('availability is unchanged by archiving', afterRow?.availability === beforeRow.availability);

const afterCounts = {
  reviews: await n('select count(*)::int n from reviews where plant_id = $1', [plantA.id]),
  images: await n('select count(*)::int n from plant_images where plant_id = $1', [plantA.id]),
  orders: await n('select count(*)::int n from order_items where plant_id = $1', [plantA.id]),
};
ok('reviews survive archiving', afterCounts.reviews === beforeCounts.reviews && afterCounts.reviews >= 1, JSON.stringify(afterCounts));
ok('images survive archiving', afterCounts.images === beforeCounts.images && afterCounts.images >= 1, JSON.stringify(afterCounts));
ok('order items keep their plant reference', afterCounts.orders === beforeCounts.orders && afterCounts.orders >= 1, JSON.stringify(afterCounts));

// ------------------------------------------- 2 order history stays complete
console.log('== Order history keeps name, price and image ==');
const historyRes = await req(`/api/orders/${orderA.order.id}`, { token: customerToken });
const history = await j(historyRes);
const historyItem = history.items?.[0];
ok('order history is still readable', historyRes.status === 200, `status=${historyRes.status}`);
ok('history keeps the product name snapshot', historyItem?.plantName === nameA, String(historyItem?.plantName));
ok('history keeps the original unit price', Number(historyItem?.unitPrice) === 777, String(historyItem?.unitPrice));
ok('history keeps the product image', historyItem?.image === 'https://example.com/h1-keep.jpg', String(historyItem?.image));

// ------------------------------------------------- 3 customer read paths
console.log('== Archived listings leave every customer read path ==');
const searchAfter = await catalogSearch(nameA);
ok('catalog search no longer returns it', searchAfter.total === 0 && searchAfter.plants.length === 0, `total=${searchAfter.total}`);

const pdpAfter = await req(`/api/plants/${plantA.id}`);
const pdpAfterBody = await j(pdpAfter);
ok('PDP by uuid answers 410 LISTING_ARCHIVED', pdpAfter.status === 410 && pdpAfterBody.code === 'LISTING_ARCHIVED', `status=${pdpAfter.status}`);
const pdpSlug = await req(`/api/plants/${beforeRow.slug}`);
ok('PDP by slug answers 410', pdpSlug.status === 410, `status=${pdpSlug.status}`);

const storefront = await req(`/api/vendors/${hostVendor.slug}/plants`).then(j);
ok('vendor storefront excludes it', !storefront.some((p) => p.id === plantA.id));

const quote = await req('/api/orders/quote', {
  method: 'POST', token: customerToken,
  body: JSON.stringify({ items: [{ plantId: plantA.id, quantity: 1 }] }),
});
ok('quote refuses an archived listing', [404, 409].includes(quote.status), `status=${quote.status}`);

const ordersBeforeReject = await n('select count(*)::int n from orders where customer_id = $1', [customerId]);
const rejectedOrder = await placeOrder(plantA.id, 1);
const ordersAfterReject = await n('select count(*)::int n from orders where customer_id = $1', [customerId]);
ok('checkout refuses an archived listing', [404, 409].includes(rejectedOrder.status), `status=${rejectedOrder.status}`);
ok('a refused checkout creates no order', ordersAfterReject === ordersBeforeReject, `${ordersBeforeReject} → ${ordersAfterReject}`);
ok('a refused checkout changes no stock', (await plantRow(plantA.id)).quantity === beforeRow.quantity, `qty=${(await plantRow(plantA.id)).quantity} want=${beforeRow.quantity}`);

// ---------------------------------------- 4 cart/wishlist hide but can clear
console.log('== Cart and wishlist hide archived rows but still allow removal ==');
const nameK = uniqueName('Hidden');
const plantK = await createPlant(hostVendor.id, nameK, { quantity: 20 });
const addK = await req('/api/account/cart/items', { method: 'POST', token: customerToken, body: JSON.stringify({ plantId: plantK.id, quantity: 2 }) });
ok('fixture listing added to cart', addK.status === 201, `status=${addK.status}`);
await req(`/api/account/wishlist/${plantK.id}`, { method: 'POST', token: customerToken, body: '{}' });
const archiveK = await archive(plantK.id);
ok('fixture listing archived', archiveK.status === 200, `status=${archiveK.status}`);
ok('archive reported the affected cart/wishlist rows', archiveK.body.affected?.cartItems >= 1 && archiveK.body.affected?.wishlistItems >= 1, JSON.stringify(archiveK.body.affected));

const cart = await req('/api/account/cart', { token: customerToken }).then(j);
ok('cart read hides the archived listing', !cart.some((r) => r.id === plantK.id));
const wishlist = await req('/api/account/wishlist', { token: customerToken }).then(j);
ok('wishlist read hides the archived listing', !wishlist.some((r) => r.id === plantK.id));
const wishIds = await req('/api/account/wishlist/ids', { token: customerToken }).then(j);
ok('wishlist id list hides the archived listing', !wishIds.includes(plantK.id));
const cartDelete = await req(`/api/account/cart/items/${plantK.id}`, { method: 'DELETE', token: customerToken });
ok('a stale cart row can still be removed', cartDelete.status === 200, `status=${cartDelete.status}`);
const unwish = await req(`/api/account/wishlist/${plantK.id}`, { method: 'POST', token: customerToken, body: '{}' }).then(j);
ok('a stale wishlist row can still be removed', unwish.wishlisted === false, JSON.stringify(unwish));
const addArchived = await req('/api/account/cart/items', { method: 'POST', token: customerToken, body: JSON.stringify({ plantId: plantK.id, quantity: 1 }) });
ok('an archived listing cannot be added to the cart', addArchived.status === 409, `status=${addArchived.status}`);
const wishArchived = await req(`/api/account/wishlist/${plantK.id}`, { method: 'POST', token: customerToken, body: '{}' });
ok('an archived listing cannot be newly wishlisted', wishArchived.status === 409, `status=${wishArchived.status}`);

// --------------------------------------------------- 5 category inventory
console.log('== Category counts and other-nursery lookup ==');
const cats = await req('/api/categories').then(j);
const cat = cats.find((c) => c.slug === 'indoor-plants');
const countFor = (slug) => (cats.find((c) => c.slug === slug)?.plant_count ?? 0);
const nameJ = uniqueName('Category');
const plantJ = await createPlant(hostVendor.id, nameJ, { categoryId: cat?.id });
const catsWith = await req('/api/categories').then(j);
ok('category count includes the new listing', (catsWith.find((c) => c.slug === 'indoor-plants')?.plant_count ?? -1) === countFor('indoor-plants') + 1);
await archive(plantJ.id);
const catsAfter = await req('/api/categories').then(j);
ok('category count excludes the archived listing', (catsAfter.find((c) => c.slug === 'indoor-plants')?.plant_count ?? -1) === countFor('indoor-plants'));

const twinName = uniqueName('Twin');
const twinA = await createPlant(hostVendor.id, twinName, { price: 640 });
const twinB = await createPlant(otherVendor.id, twinName, { price: 655 });
const twinPdp = await req(`/api/plants/${twinA.id}`).then(j);
ok('other-nursery lookup lists the second nursery', (twinPdp.otherVendors || []).some((v) => v.plant_id === twinB.id), JSON.stringify(twinPdp.otherVendors));
await archive(twinB.id);
const twinPdp2 = await req(`/api/plants/${twinA.id}`).then(j);
ok('other-nursery lookup excludes the archived sibling', !(twinPdp2.otherVendors || []).some((v) => v.plant_id === twinB.id), JSON.stringify(twinPdp2.otherVendors));

// --------------------------------------------------------------- 6 restore
console.log('== Restore returns the same listing ==');
const restoredA = await restorePlant(plantA.id);
ok('restore returns 200 action=restored', restoredA.status === 200 && restoredA.body.action === 'restored', JSON.stringify(restoredA.body));
ok('restore reports the preserved price', Number(restoredA.body.price) === 777, String(restoredA.body.price));
const restoredRow = await plantRow(plantA.id);
ok('restored listing is active again', restoredRow.archived_at === null);
ok('restored listing keeps its stock', restoredRow.quantity === beforeRow.quantity, `qty=${restoredRow.quantity} want=${beforeRow.quantity}`);
ok('restored listing keeps its archive reason cleared', restoredRow.archive_reason === null);
const searchRestored = await catalogSearch(nameA);
ok('restored listing is browsable again', searchRestored.total === 1 && searchRestored.plants[0].id === plantA.id, `total=${searchRestored.total}`);
const pdpRestored = await req(`/api/plants/${plantA.id}`);
ok('restored PDP answers 200', pdpRestored.status === 200, `status=${pdpRestored.status}`);
ok('restored reviews are still counted', (await plantRow(plantA.id)).reviews_count >= 1);

// ------------------------------------------------------------ 7 idempotency
console.log('== Repeated archive/restore is predictable ==');
const archiveK2 = await archive(plantK.id);
ok('archiving twice is idempotent', archiveK2.status === 200 && archiveK2.body.alreadyArchived === true, JSON.stringify(archiveK2.body));
const restoreA2 = await restorePlant(plantA.id);
ok('restoring an active listing is idempotent', restoreA2.status === 200 && restoreA2.body.alreadyActive === true, JSON.stringify(restoreA2.body));

// -------------------------------------------------------- 8 open-order guard
console.log('== Open orders block archiving unless forced ==');
const nameB = uniqueName('OpenOrder');
const plantB = await createPlant(hostVendor.id, nameB, { quantity: 10 });
const orderB = await placeOrder(plantB.id, 1);
ok('fixture order is pending', orderB.status === 201 && orderB.order.status === 'pending');

const blockedB = await archive(plantB.id);
ok('archive with an open order answers 409', blockedB.status === 409, `status=${blockedB.status}`);
ok('blocked archive names the code', blockedB.body.code === 'PLANT_HAS_OPEN_ORDERS', JSON.stringify(blockedB.body));
ok('blocked archive lists the order id', blockedB.body.openOrders?.[0]?.id === orderB.order.id, JSON.stringify(blockedB.body.openOrders));
ok('blocked archive exposes only safe order fields',
  Object.keys(blockedB.body.openOrders?.[0] || {}).sort().join(',') === 'createdAt,id,status');
ok('blocked archive changes nothing', (await plantRow(plantB.id)).archived_at === null);

const forceNoReason = await archive(plantB.id, { force: true });
ok('forced archive without a reason is rejected', forceNoReason.status === 400, `status=${forceNoReason.status}`);
const tooLongReason = await archive(plantB.id, { force: true, reason: 'x'.repeat(400) });
ok('an over-long archive reason is rejected', tooLongReason.status === 400, `status=${tooLongReason.status}`);

const forcedB = await archive(plantB.id, { force: true, reason: 'vendor closed; refunding separately' });
ok('forced archive with a reason succeeds', forcedB.status === 200 && forcedB.body.forced === true, JSON.stringify(forcedB.body));
ok('forced archive keeps the order pending', (await one('select status from orders where id = $1', [orderB.order.id])).status === 'pending');
const forcedAudit = await one(
  "select detail from admin_audit where action = 'plant.archive' and entity_id = $1 and detail->>'forced' = 'true'",
  [plantB.id],
);
ok('the override is recorded with its open-order count', forcedAudit?.detail?.openOrders === 1, JSON.stringify(forcedAudit?.detail));
ok('the override reason is recorded', /vendor closed/.test(forcedAudit?.detail?.reason || ''), JSON.stringify(forcedAudit?.detail));

const completeB = await complete(orderB.order.id);
ok('an order on an archived listing can still be fulfilled', completeB.status === 200, `status=${completeB.status}`);
ok('archived listing stays unbuyable after fulfilment', (await req(`/api/plants/${plantB.id}`)).status === 410);

// --------------------------------------------- 9 terminal orders do not block
console.log('== Completed orders do not block archiving ==');
const plantC = await createPlant(hostVendor.id, uniqueName('Terminal'), { quantity: 8 });
const orderC = await placeOrder(plantC.id, 1);
await complete(orderC.order.id);
const archivedC = await archive(plantC.id);
ok('archive succeeds once every order is terminal', archivedC.status === 200 && archivedC.body.action === 'archived', JSON.stringify(archivedC.body));

// ------------------------------------------ 10 restock works after archiving
console.log('== Cancellation/restock still works for an archived listing ==');
const nameD = uniqueName('Restock');
const plantD = await createPlant(hostVendor.id, nameD, { quantity: 10 });
const orderD = await placeOrder(plantD.id, 3);
ok('fixture order placed', orderD.status === 201);
ok('stock was decremented by checkout', (await plantRow(plantD.id)).quantity === 7);
const archivedD = await archive(plantD.id, { force: true, reason: 'being delisted' });
ok('forced archive for the restock fixture', archivedD.status === 200, JSON.stringify(archivedD.body));
const cancelledD = await setStatus(orderD.order.id, 'cancelled');
ok('admin can cancel the order after archiving', cancelledD.status === 200, `status=${cancelledD.status}`);
const restockedD = await plantRow(plantD.id);
ok('cancellation restocks the archived listing', restockedD.quantity === 10, `qty=${restockedD.quantity}`);
ok('restock does not un-archive the listing', !!restockedD.archived_at);
ok('the restocked listing stays hidden from the catalog', (await catalogSearch(nameD)).total === 0);

// ----------------------------------------------------- 11 vendor-side archive
console.log('== Vendor archive: same guard, never forced ==');
const vendorCreate = await req('/api/my-plants', {
  method: 'POST', token: vendorToken,
  body: JSON.stringify({ name: uniqueName('Vendor'), price: 555, quantity: 6 }),
});
const vendorPlant = await j(vendorCreate);
ok('vendor creates its own listing', vendorCreate.status === 201 && !!vendorPlant.id, `status=${vendorCreate.status}`);
const orderE = await placeOrder(vendorPlant.id, 2);
ok('customer orders the vendor listing', orderE.status === 201);

const vendorBlocked = await req(`/api/my-plants/${vendorPlant.id}`, { method: 'DELETE', token: vendorToken });
const vendorBlockedBody = await j(vendorBlocked);
ok('vendor archive with an open order answers 409', vendorBlocked.status === 409, `status=${vendorBlocked.status}`);
ok('vendor archive offers no force override', vendorBlockedBody.canForce === false && vendorBlockedBody.code === 'PLANT_HAS_OPEN_ORDERS', JSON.stringify(vendorBlockedBody));

const cancelE = await req(`/api/orders/${orderE.order.id}/status`, { method: 'PATCH', token: customerToken, body: JSON.stringify({ status: 'cancelled' }) });
ok('customer cancels the fixture order', cancelE.status === 200, `status=${cancelE.status}`);
const vendorArchived = await req(`/api/my-plants/${vendorPlant.id}`, { method: 'DELETE', token: vendorToken });
ok('vendor archive succeeds once no order is open', vendorArchived.status === 200, `status=${vendorArchived.status}`);
const vendorRow = await plantRow(vendorPlant.id);
ok('vendor archive keeps the row', !!vendorRow && !!vendorRow.archived_at);
ok('vendor archive records the vendor as actor', vendorRow.archived_by && vendorRow.archived_by !== adminId);
const myPlants = await req('/api/my-plants', { token: vendorToken }).then(j);
ok('vendor management view still shows it with an archived flag', myPlants.some((p) => p.id === vendorPlant.id && !!p.archivedAt));
ok('vendor restore is not offered', (await req(`/api/admin/plants/${vendorPlant.id}/restore`, { method: 'POST', token: vendorToken, body: '{}' })).status === 403);

// ---------------------------------------------------------------- 12 concurrency
console.log('== Concurrent archive requests ==');
const nameF = uniqueName('Race');
const plantF = await createPlant(hostVendor.id, nameF, { quantity: 4 });
const [race1, race2] = await Promise.all([archive(plantF.id), archive(plantF.id)]);
ok('both concurrent archive calls answer 200', race1.status === 200 && race2.status === 200, `${race1.status}/${race2.status}`);
ok('exactly one call performed the state change',
  [race1.body.alreadyArchived === true, race2.body.alreadyArchived === true].filter(Boolean).length === 1,
  JSON.stringify([race1.body, race2.body]));
const raceRows = await db.query(
  `select detail from admin_audit
    where action = 'plant.archive' and entity_id = $1 and outcome = 'success'`,
  [plantF.id],
);
ok('both calls are audited', raceRows.rowCount === 2, `rows=${raceRows.rowCount}`);
ok('exactly one audit row records the real state change',
  raceRows.rows.filter((r) => r.detail?.alreadyArchived !== true).length === 1);
ok('the listing is archived exactly once', (await plantRow(plantF.id)).archived_at !== null);

// ------------------------------------------------------------ 13 authorization
console.log('== Authorization boundaries ==');
const plantG = await createPlant(hostVendor.id, uniqueName('Authz'), { quantity: 5 });
ok('customer cannot archive', (await archive(plantG.id, {}, customerToken)).status === 403);
ok('vendor cannot archive through the admin route', (await archive(plantG.id, {}, vendorToken)).status === 403);
ok('anonymous cannot archive', (await req(`/api/admin/plants/${plantG.id}/archive`, { method: 'POST', body: '{}' })).status === 401);
ok('customer cannot restore', (await restorePlant(plantG.id, customerToken)).status === 403);
ok('vendor cannot restore', (await restorePlant(plantG.id, vendorToken)).status === 403);

// ------------------------------------------------------ 14 validation + listing
console.log('== Validation and the admin listing ==');
ok('archive rejects a non-uuid id with 400', (await archive('not-a-uuid')).status === 400);
ok('restore rejects a non-uuid id with 400', (await restorePlant('not-a-uuid')).status === 400);
ok('DELETE alias rejects a non-uuid id with 400', (await req('/api/admin/plants/not-a-uuid', { method: 'DELETE', token: adminToken })).status === 400);
ok('archive reports 404 for an unknown uuid', (await archive('00000000-0000-4000-8000-000000000000')).status === 404);

const deleteAliasPlant = await createPlant(hostVendor.id, uniqueName('Alias'), { quantity: 3 });
const deleteAlias = await req(`/api/admin/plants/${deleteAliasPlant.id}`, { method: 'DELETE', token: adminToken });
const deleteAliasBody = await j(deleteAlias);
ok('DELETE is an archive alias', deleteAlias.status === 200 && deleteAliasBody.action === 'archived', JSON.stringify(deleteAliasBody));
ok('DELETE alias keeps the row', !!(await plantRow(deleteAliasPlant.id)));

const archivedList = await req('/api/admin/plants?status=archived', { token: adminToken }).then(j);
ok('admin listing filters to archived', archivedList.some((p) => p.id === plantG.id) === false && archivedList.every((p) => !!p.archivedAt));
const activeList = await req('/api/admin/plants?status=active', { token: adminToken }).then(j);
ok('admin listing filters to active', activeList.some((p) => p.id === plantG.id) && activeList.every((p) => !p.archivedAt));
const allList = await req('/api/admin/plants?status=all', { token: adminToken }).then(j);
ok('admin listing can show everything', allList.some((p) => p.id === plantG.id) && allList.some((p) => !!p.archivedAt));
ok('an unknown status filter is rejected', (await req('/api/admin/plants?status=bogus', { token: adminToken })).status === 400);
ok('admin stats counts active and archived separately',
  typeof (await req('/api/admin/stats', { token: adminToken }).then(j)).archivedPlants === 'number');

// ----------------------------------------------------- cleanup (keep catalog tidy)
console.log('== Cleanup ==');
for (const id of [plantK.id, plantB.id, plantD.id, plantF.id, plantB.id, deleteAliasPlant.id]) {
  await restorePlant(id);
}
const vendorRestored = await restorePlant(vendorPlant.id);
ok('admin can restore a vendor-archived listing', vendorRestored.status === 200 && vendorRestored.body.action === 'restored');

console.log(`\n${passed} passed, ${failed} failed`);
await db.end();
process.exit(failed ? 1 : 0);
