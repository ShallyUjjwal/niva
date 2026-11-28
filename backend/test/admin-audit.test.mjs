// =====================================================================
// Batch H1 — persistent admin audit trail (suite B)
//
// Proves that every mutating admin action writes exactly one durable, safe
// audit row in the same transaction, that failures are classified and audited
// after rollback, that the table is append-only at the database level, and
// that the last-active-admin invariant holds.
//
// Run: node backend/test/admin-audit.test.mjs   (isolated harness only)
import pg from 'pg';
import { requireAdminCredentials } from './demoCredentials.mjs';
import { assertIsolation } from './isolation-guard.mjs';

assertIsolation({ api: true, db: true });

const BASE = process.env.API_BASE;
const ADMIN = requireAdminCredentials('admin-audit');

let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const n = async (sql, params = []) => Number((await one(sql, params))?.n ?? 0);

const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});
const login = async (email, password) => {
  const res = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  return (await res.json()).token;
};
const signup = async (tag) => {
  const email = `h1.audit.${tag}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'password123', fullName: `H1 Audit ${tag}` }),
  });
  const body = await res.json();
  return { status: res.status, email, ...body };
};

/** Perform a request and keep its response status, body and X-Request-Id. */
async function call(path, { method = 'GET', token, body } = {}) {
  const res = await req(path, {
    method,
    token,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed, requestId: res.headers.get('x-request-id') };
}

const auditRows = async (requestId) =>
  (await db.query('select * from admin_audit where request_id = $1 order by occurred_at', [requestId])).rows;

/** Assert the shared shape of one success row, then return it. */
const expectSuccess = async (label, result, { action, entityType, entityId }) => {
  const rows = await auditRows(result.requestId);
  const row = rows[0];
  ok(`${label}: exactly one audit row`, rows.length === 1, `rows=${rows.length}`);
  ok(`${label}: outcome success`, row?.outcome === 'success', String(row?.outcome));
  ok(`${label}: action recorded`, row?.action === action, String(row?.action));
  ok(`${label}: entity type recorded`, row?.entity_type === entityType, String(row?.entity_type));
  ok(`${label}: entity id recorded`, entityId == null || row?.entity_id === String(entityId), `${row?.entity_id} want ${entityId}`);
  ok(`${label}: http status matches the response`, row?.http_status === result.status, `${row?.http_status} vs ${result.status}`);
  ok(`${label}: request id matches the response header`, !!result.requestId && row?.request_id === result.requestId);
  ok(`${label}: no error code on success`, row?.error_code === null, String(row?.error_code));
  return row;
};

const expectFailure = async (label, result, { action, code }) => {
  const rows = await auditRows(result.requestId);
  const row = rows[0];
  ok(`${label}: failure is audited once`, rows.length === 1, `rows=${rows.length}`);
  ok(`${label}: outcome failure`, row?.outcome === 'failure', String(row?.outcome));
  ok(`${label}: action recorded`, row?.action === action, String(row?.action));
  ok(`${label}: http status matches the response`, row?.http_status === result.status, `${row?.http_status} vs ${result.status}`);
  ok(`${label}: error class recorded`, row?.error_code === code, `${row?.error_code} want ${code}`);
  ok(`${label}: no success row for the same request`, rows.every((r) => r.outcome !== 'success'));
  ok(`${label}: before/after snapshots are empty on failure`, rows.every((r) => r.before_state === null && r.after_state === null));
  return row;
};

// ---------------------------------------------------------------- setup
console.log('== Setup ==');
const stamp = Date.now();
const adminToken = await login(ADMIN.email, ADMIN.password);
const adminMe = await req('/api/auth/me', { token: adminToken }).then((r) => r.json());
const adminId = adminMe?.id;
ok('admin authenticated', !!adminToken && !!adminId);

const hostVendor = (await req('/api/admin/vendors?status=approved', { token: adminToken }).then((r) => r.json()))
  .find((v) => v.slug === 'green-leaf-nursery');
ok('approved vendor fixture available', !!hostVendor?.id);

const customer1 = await signup('c1');
const customer2 = await signup('c2');
const staff = await signup('staff');
const customerToken = customer1.token;

// ------------------------------------------- 1 every mutation writes one row
console.log('== Each mutating admin endpoint writes exactly one success row ==');

// (1) waitlist status
const signupRow = await one(
  `insert into waitlist_signups (name, phone, society, city)
   values ('H1 Audit', '9999999999', $1, 'Bengaluru') returning id`,
  [`H1 Audit Society ${stamp}`],
);
const r1 = await call(`/api/admin/waitlist/${signupRow.id}`, { method: 'PATCH', token: adminToken, body: { status: 'contacted' } });
ok('waitlist status mutation succeeds', r1.status === 200, String(r1.status));
const a1 = await expectSuccess('waitlist', r1, { action: 'waitlist.status.change', entityType: 'waitlist_signup', entityId: signupRow.id });
ok('waitlist snapshot keeps only the status', JSON.stringify(a1?.before_state) === '{"status":"waiting"}' && JSON.stringify(a1?.after_state) === '{"status":"contacted"}', JSON.stringify([a1?.before_state, a1?.after_state]));

// (2) plant create
const plantName = `H1 Audit Plant ${stamp}`;
const r2 = await call('/api/admin/plants', {
  method: 'POST', token: adminToken,
  body: {
    name: plantName, vendorId: hostVendor.id, price: 499, quantity: 4,
    description: 'SECRET-MARKER-DESCRIPTION', image: 'https://example.com/audit.jpg',
    // Decoys that must never be persisted: a claimed actor, a password, an email.
    adminUserId: '00000000-0000-4000-8000-000000000000',
    actorRole: 'system', password: 'hunter2', email: 'leak@example.com',
  },
});
ok('plant create succeeds', r2.status === 201, String(r2.status));
const plantId = r2.body?.id;
const a2 = await expectSuccess('plant.create', r2, { action: 'plant.create', entityType: 'plant', entityId: plantId });
ok('plant.create actor comes from the authenticated context', a2?.admin_user_id === adminId && a2?.actor_role === 'admin', `${a2?.admin_user_id} ${a2?.actor_role}`);
ok('plant.create snapshot is allowlisted',
  Object.keys(a2?.after_state || {}).sort().join(',') === 'availability,categoryId,name,price,quantity',
  JSON.stringify(a2?.after_state));

const plantCreateRow = await one('select * from admin_audit where request_id = $1', [r2.requestId]);
const plantCreateJson = JSON.stringify(plantCreateRow);
ok('no email/phone/secret/body content is stored',
  !/@|password|hunter2|secret-marker|bearer|token/i.test(plantCreateJson), plantCreateJson.slice(0, 300));

// (3) plant update
const r3 = await call(`/api/admin/plants/${plantId}`, { method: 'PATCH', token: adminToken, body: { price: 549, quantity: 6 } });
ok('plant update succeeds', r3.status === 200, String(r3.status));
const a3 = await expectSuccess('plant.update', r3, { action: 'plant.update', entityType: 'plant', entityId: plantId });
ok('plant.update before price is recorded', Number(a3?.before_state?.price) === 499, JSON.stringify(a3?.before_state));
ok('plant.update after price is recorded', Number(a3?.after_state?.price) === 549, JSON.stringify(a3?.after_state));
ok('plant.update snapshots stay allowlisted',
  Object.keys(a3?.before_state || {}).sort().join(',') === 'availability,categoryId,name,price,quantity'
  && Object.keys(a3?.after_state || {}).sort().join(',') === 'availability,categoryId,name,price,quantity');

// (4) plant archive
const r4 = await call(`/api/admin/plants/${plantId}/archive`, { method: 'POST', token: adminToken, body: { reason: 'audit fixture' } });
ok('plant archive succeeds', r4.status === 200, String(r4.status));
const a4 = await expectSuccess('plant.archive', r4, { action: 'plant.archive', entityType: 'plant', entityId: plantId });
ok('plant.archive records forced=false', a4?.detail?.forced === false, JSON.stringify(a4?.detail));
ok('plant.archive records the safe reason', a4?.detail?.reason === 'audit fixture', JSON.stringify(a4?.detail));

// (5) plant restore
const r5 = await call(`/api/admin/plants/${plantId}/restore`, { method: 'POST', token: adminToken, body: {} });
ok('plant restore succeeds', r5.status === 200, String(r5.status));
await expectSuccess('plant.restore', r5, { action: 'plant.restore', entityType: 'plant', entityId: plantId });

// (6) category create
const catSlug = `h1-audit-cat-${stamp}`;
const r6 = await call('/api/admin/categories', { method: 'POST', token: adminToken, body: { name: 'H1 Audit Cat', slug: catSlug, icon: 'leaf', sortOrder: 3 } });
ok('category create succeeds', r6.status === 201, String(r6.status));
const categoryId = r6.body?.id;
const a6 = await expectSuccess('category.create', r6, { action: 'category.create', entityType: 'category', entityId: categoryId });
ok('category.create snapshot is allowlisted',
  Object.keys(a6?.after_state || {}).sort().join(',') === 'description,icon,name,slug,sortOrder', JSON.stringify(a6?.after_state));

// (7) category update
const r7 = await call(`/api/admin/categories/${categoryId}`, { method: 'PATCH', token: adminToken, body: { name: 'H1 Audit Cat Renamed', icon: 'sprout' } });
ok('category update succeeds', r7.status === 200, String(r7.status));
const a7 = await expectSuccess('category.update', r7, { action: 'category.update', entityType: 'category', entityId: categoryId });
ok('category.update before name recorded', a7?.before_state?.name === 'H1 Audit Cat', JSON.stringify(a7?.before_state));
ok('category.update after name recorded', a7?.after_state?.name === 'H1 Audit Cat Renamed', JSON.stringify(a7?.after_state));

// (8) category delete
const r8 = await call(`/api/admin/categories/${categoryId}`, { method: 'DELETE', token: adminToken });
ok('category delete succeeds', r8.status === 200, String(r8.status));
const a8 = await expectSuccess('category.delete', r8, { action: 'category.delete', entityType: 'category', entityId: categoryId });
ok('category.delete records the detached listing count', typeof a8?.detail?.detachedPlants === 'number', JSON.stringify(a8?.detail));

// (9) vendor status
const vendorSlug = `h1-audit-vendor-${stamp}`;
const vendorUserId = staff.user.id;
await db.query(
  `insert into vendors (user_id, business_name, slug, phone, verification_status)
   values ($1, 'H1 Audit Nursery', $2, '9000000000', 'pending')`,
  [vendorUserId, vendorSlug],
);
const r9 = await call(`/api/admin/vendors/${vendorSlug}/status`, { method: 'PATCH', token: adminToken, body: { status: 'approved' } });
ok('vendor status mutation succeeds', r9.status === 200, String(r9.status));
const a9 = await expectSuccess('vendor.status', r9, { action: 'vendor.status.change', entityType: 'vendor', entityId: vendorSlug });
ok('vendor snapshot keeps only the verification status',
  JSON.stringify(a9?.before_state) === '{"verificationStatus":"pending"}' && JSON.stringify(a9?.after_state) === '{"verificationStatus":"approved"}',
  JSON.stringify([a9?.before_state, a9?.after_state]));

// (10) user role change
const roleTarget = customer2.user.id;
const r10 = await call(`/api/admin/users/${roleTarget}/role`, { method: 'PATCH', token: adminToken, body: { role: 'vendor' } });
ok('user role mutation succeeds', r10.status === 200, String(r10.status));
const a10 = await expectSuccess('user.role', r10, { action: 'user.role.change', entityType: 'user', entityId: roleTarget });
ok('user snapshot keeps only the role',
  JSON.stringify(a10?.before_state) === '{"role":"customer"}' && JSON.stringify(a10?.after_state) === '{"role":"vendor"}',
  JSON.stringify([a10?.before_state, a10?.after_state]));

// (11) community moderation
const postRow = await one(
  `insert into community_posts (user_id, kind, caption) values ($1, 'tip', 'H1 audit fixture') returning id`,
  [customer1.user.id],
);
const r11 = await call(`/api/admin/community/${postRow.id}/moderate`, { method: 'POST', token: adminToken, body: { status: 'hidden' } });
ok('community moderation succeeds', r11.status === 200, String(r11.status));
const a11 = await expectSuccess('community', r11, { action: 'community.post.moderate', entityType: 'community_post', entityId: postRow.id });
ok('community snapshot keeps only the moderation status',
  JSON.stringify(a11?.after_state) === '{"moderationStatus":"hidden"}', JSON.stringify(a11?.after_state));

// (12) admin-driven order status change
const orderCreate = await call('/api/orders', {
  method: 'POST', token: customerToken,
  body: { items: [{ plantId, quantity: 1 }], deliveryType: 'pickup', paymentMethod: 'cod' },
});
ok('fixture order created', orderCreate.status === 201, String(orderCreate.status));
const orderId = orderCreate.body?.orders?.[0]?.id;
const r12 = await call(`/api/orders/${orderId}/status`, { method: 'PATCH', token: adminToken, body: { status: 'accepted' } });
ok('admin order status mutation succeeds', r12.status === 200, String(r12.status));
const a12 = await expectSuccess('order.status', r12, { action: 'order.status.change', entityType: 'order', entityId: orderId });
ok('order snapshot keeps only the status',
  JSON.stringify(a12?.before_state) === '{"status":"pending"}' && JSON.stringify(a12?.after_state) === '{"status":"accepted"}',
  JSON.stringify([a12?.before_state, a12?.after_state]));

// ------------------------------------------------- 2 failure classification
console.log('== Rejections are audited as failures, never as success ==');

const f1 = await call(`/api/admin/users/${roleTarget}/role`, { method: 'PATCH', token: adminToken, body: { role: 'wizard' } });
ok('invalid role is a 400', f1.status === 400, String(f1.status));
await expectFailure('validation failure', f1, { action: 'user.role.change', code: 'VALIDATION' });

const f2 = await call('/api/admin/plants/00000000-0000-4000-8000-000000000000/archive', { method: 'POST', token: adminToken, body: {} });
ok('unknown plant is a 404', f2.status === 404, String(f2.status));
await expectFailure('not-found failure', f2, { action: 'plant.archive', code: 'NOT_FOUND' });

const openPlant = await call('/api/admin/plants', {
  method: 'POST', token: adminToken,
  body: { name: `H1 Audit Open ${stamp}`, vendorId: hostVendor.id, price: 300, quantity: 5 },
});
const openOrder = await call('/api/orders', {
  method: 'POST', token: customerToken,
  body: { items: [{ plantId: openPlant.body.id, quantity: 1 }], deliveryType: 'pickup', paymentMethod: 'cod' },
});
const f3 = await call(`/api/admin/plants/${openPlant.body.id}/archive`, { method: 'POST', token: adminToken, body: {} });
ok('archiving with open orders is a 409', f3.status === 409, String(f3.status));
const f3row = await expectFailure('conflict failure', f3, { action: 'plant.archive', code: 'CONFLICT' });
ok('the conflict audit records the open-order count', f3row?.detail?.openOrders === 1, JSON.stringify(f3row?.detail));
ok('the conflict audit stores no order ids', !JSON.stringify(f3row?.detail || {}).includes(String(openOrder.body?.orders?.[0]?.id)));

const dup = await call('/api/admin/categories', { method: 'POST', token: adminToken, body: { name: 'H1 Audit Dup', slug: `indoor-plants` } });
ok('duplicate category slug is a 409', dup.status === 409, String(dup.status));
await expectFailure('database conflict failure', dup, { action: 'category.create', code: 'CONFLICT' });
ok('the duplicate category was not created', (await n('select count(*)::int n from categories where name = $1', ['H1 Audit Dup'])) === 0);

// ------------------------------------- 3 audit write failure cannot paper over
console.log('== A failing audit write rolls the mutation back ==');
let renamed = false;
try {
  await db.query('alter table admin_audit rename to admin_audit_h1_off');
  renamed = true;
  const masked = await call('/api/admin/plants/00000000-0000-4000-8000-000000000000/archive', { method: 'POST', token: adminToken, body: {} });
  ok('a failed failure-audit keeps the original 404', masked.status === 404, String(masked.status));

  const rollbackSlug = `h1-audit-rollback-${stamp}`;
  const rolled = await call('/api/admin/categories', { method: 'POST', token: adminToken, body: { name: 'H1 Audit Rollback', slug: rollbackSlug } });
  ok('a failed success-audit fails the request', rolled.status === 500, String(rolled.status));
  ok('the un-auditable mutation was rolled back', (await n('select count(*)::int n from categories where slug = $1', [rollbackSlug])) === 0);
} finally {
  if (renamed) await db.query('alter table admin_audit_h1_off rename to admin_audit');
}
ok('the audit table is usable again', (await n('select count(*)::int n from admin_audit')) > 0);

// --------------------------------------------------------- 4 append-only table
console.log('== admin_audit is append-only at the database level ==');
const sample = await one('select id from admin_audit order by occurred_at limit 1');
const immutabilityCode = async (sql, params) => {
  try { await db.query(sql, params); return 'no-error'; } catch (err) { return err.code; }
};
ok('UPDATE is rejected with 23001',
  (await immutabilityCode("update admin_audit set action = 'tampered' where id = $1", [sample.id])) === '23001');
ok('DELETE is rejected with 23001',
  (await immutabilityCode('delete from admin_audit where id = $1', [sample.id])) === '23001');
ok('TRUNCATE is rejected with 23001',
  (await immutabilityCode('truncate admin_audit')) === '23001');
ok('the row survived every attempt', (await n('select count(*)::int n from admin_audit where id = $1', [sample.id])) === 1);
ok('no audit read API is exposed', (await call('/api/admin/audit', { token: adminToken })).status === 404);
ok('no audit detail API is exposed', (await call(`/api/admin/audit/${sample.id}`, { token: adminToken })).status === 404);

// ------------------------------------------------- 5 last-active-admin invariant
console.log('== The final administrator cannot be demoted ==');
const adminIds = async () => (await db.query("select id, email from users where role = 'admin' order by id")).rows;
const extras = (await adminIds()).filter((u) => u.id !== adminId);
for (const extra of extras) {
  await call(`/api/admin/users/${extra.id}/role`, { method: 'PATCH', token: adminToken, body: { role: 'customer' } });
}
ok('exactly one administrator remains for the final-admin test', (await adminIds()).length === 1);

const lastAdmin = await call(`/api/admin/users/${adminId}/role`, { method: 'PATCH', token: adminToken, body: { role: 'customer' } });
ok('the sole admin cannot demote itself', lastAdmin.status === 409, String(lastAdmin.status));
ok('the refusal names LAST_ACTIVE_ADMIN', lastAdmin.body?.code === 'LAST_ACTIVE_ADMIN', JSON.stringify(lastAdmin.body));
const lastAdminAudit = await expectFailure('last-admin refusal', lastAdmin, { action: 'user.role.change', code: 'CONFLICT' });
ok('the refusal audit records the reason class', lastAdminAudit?.detail?.reason === 'LAST_ACTIVE_ADMIN', JSON.stringify(lastAdminAudit?.detail));
ok('the administrator still holds the role', (await one('select role from users where id = $1', [adminId])).role === 'admin');

// Concurrent demotions must not empty the admin set.
const second = await signup('admin2');
const promote = await call(`/api/admin/users/${second.user.id}/role`, { method: 'PATCH', token: adminToken, body: { role: 'admin' } });
ok('a second administrator can be promoted', promote.status === 200, String(promote.status));
const secondToken = await login(second.email, 'password123');
ok('the second administrator can authenticate', !!secondToken);

const [raceA, raceB] = await Promise.all([
  call(`/api/admin/users/${second.user.id}/role`, { method: 'PATCH', token: adminToken, body: { role: 'customer' } }),
  call(`/api/admin/users/${adminId}/role`, { method: 'PATCH', token: secondToken, body: { role: 'customer' } }),
]);
const survived = await adminIds();
ok('concurrent demotions never leave zero administrators', survived.length >= 1, `${survived.length} left`);
ok('concurrent demotions do not both succeed', !(raceA.status === 200 && raceB.status === 200), `${raceA.status}/${raceB.status}`);

// Fixture repair: ensure the suite leaves a working administrator behind.
if (!survived.some((u) => u.id === adminId)) {
  await db.query("update users set role = 'admin' where id = $1", [adminId]);
}
const repairToken = await login(ADMIN.email, ADMIN.password);
ok('the test administrator is restored', !!repairToken);
if ((await one('select role from users where id = $1', [second.user.id])).role === 'admin') {
  await call(`/api/admin/users/${second.user.id}/role`, { method: 'PATCH', token: repairToken, body: { role: 'customer' } });
}
for (const extra of extras) {
  await call(`/api/admin/users/${extra.id}/role`, { method: 'PATCH', token: repairToken, body: { role: 'admin' } });
}
ok('the original administrator set is restored', (await adminIds()).length === extras.length + 1);

console.log(`\n${passed} passed, ${failed} failed`);
await db.end();
process.exit(failed ? 1 : 0);
