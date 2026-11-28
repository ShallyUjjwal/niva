// =====================================================================
// Batch H1.1 — nearby vendor "plants listed" counts active listings only
//
// The storefront vendor card shows nearby_vendors().plants_listed. Before
// 0012 that number counted every row for the vendor, so an archived listing
// (hidden from the catalogue, PDP, storefront, cart and checkout) still
// inflated it. This suite pins the new behaviour at the SQL function and at
// the customer-facing HTTP endpoint:
//   • an active listing is counted;
//   • archiving it removes it from the count;
//   • restoring it puts it back;
//   • the function's signature and return columns are unchanged.
//
// Run: node backend/test/archive-nearby.test.mjs   (isolated harness only)
import pg from 'pg';
import { requireAdminCredentials } from './demoCredentials.mjs';
import { assertIsolation } from './isolation-guard.mjs';

assertIsolation({ api: true, db: true });

const BASE = process.env.API_BASE;
const ADMIN = requireAdminCredentials('archive-nearby');

let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params = []) => (await rows(sql, params))[0];

const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});
const login = async (email, password) => {
  const res = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  return (await res.json()).token;
};

console.log('== Setup ==');
const stamp = Date.now();
const adminToken = await login(ADMIN.email, ADMIN.password);
ok('admin login', !!adminToken);

const hostVendor = await one("select id, slug, latitude, longitude from vendors where slug = 'green-leaf-nursery'");
const otherVendor = await one(
  "select id, slug from vendors where verification_status = 'approved' and id <> $1 order by slug limit 1",
  [hostVendor.id]
);
ok('two approved vendors available as fixtures', !!hostVendor && !!otherVendor);

const activeCount = async (vendorId) => Number((await one(
  'select count(*)::int as n from plants where vendor_id = $1 and archived_at is null', [vendorId]
)).n);
const allCount = async (vendorId) => Number((await one(
  'select count(*)::int as n from plants where vendor_id = $1', [vendorId]
)).n);
const plantRow = (id) => one('select * from plants where id = $1', [id]);

// nearby_vendors() for the host vendor, using the vendor's own coordinates so
// it always falls inside the radius regardless of which vendor the fixture is.
const nearby = async (vendorId) => {
  const r = await one(
    'select plants_listed from nearby_vendors($1, $2, $3, null) where id = $4',
    [Number(hostVendor.latitude), Number(hostVendor.longitude), 500, vendorId]
  );
  return r ? Number(r.plants_listed) : null;
};

const createPlant = async (vendorId, name) => {
  const res = await req('/api/admin/plants', {
    method: 'POST', token: adminToken,
    body: JSON.stringify({ name, vendorId, price: 611, quantity: 7 }),
  });
  const body = await res.json();
  return { status: res.status, id: body.id };
};
const archive = async (id) => {
  const res = await req(`/api/admin/plants/${id}/archive`, { method: 'POST', token: adminToken, body: '{}' });
  return { status: res.status, body: await res.json() };
};
const restorePlant = async (id) => {
  const res = await req(`/api/admin/plants/${id}/restore`, { method: 'POST', token: adminToken, body: '{}' });
  return { status: res.status, body: await res.json() };
};

// ------------------------------------------------- 1 the deployed function
console.log('\n== nearby_vendors() contract ==');
const fn = await one(`
  select pg_get_functiondef(p.oid) as def,
         p.proargnames as arg_names,
         p.proargmodes as arg_modes,
         pg_get_function_result(p.oid) as result
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public' and p.proname = 'nearby_vendors'
`);
ok('0012 replaced the body with an archived-aware count', !!fn && /archived_at is null/.test(fn.def));
// proargnames covers the four IN parameters followed by the TABLE columns, and
// proargmodes arrives as a raw array literal (e.g. "{i,i,i,i,t,...}").
const argNames = fn?.arg_names || [];
const argModes = String(fn?.arg_modes || '').replace(/^\{|\}$/g, '').split(',').filter(Boolean);
ok('parameter names unchanged', JSON.stringify(argNames.slice(0, 4)) === JSON.stringify(['p_lat', 'p_lng', 'p_radius_km', 'p_search']),
  JSON.stringify(argNames.slice(0, 4)));
ok('still four IN parameters + 14 TABLE columns, no OUT/INOUT',
  argModes.length === 18 && argModes.slice(0, 4).every((m) => m === 'i') && argModes.slice(4).every((m) => m === 't'),
  JSON.stringify(argModes));
const resultCols = (fn?.result || '').replace(/^TABLE\(/, '').replace(/\)$/, '');
const expectedCols = 'id uuid, business_name text, slug text, rating numeric, reviews_count integer, '
  + 'distance_km double precision, is_open boolean, cover_image_url text, logo_image_url text, '
  + 'area text, city text, delivery_available boolean, pickup_available boolean, plants_listed bigint';
const normalise = (s) => s.toLowerCase().replace(/\s+/g, ' ').replace(/integer/g, 'int').trim();
ok('return columns unchanged (14, same names/order/types)',
  normalise(resultCols) === normalise(expectedCols), resultCols);
ok('plants_listed is still a bigint count', /plants_listed\s+bigint$/i.test(resultCols.trim()));

// ------------------------------------------------- 2 active listing counted
console.log('\n== active listing is counted ==');
const before = await nearby(hostVendor.id);
ok('nearby_vendors() returns the host vendor inside the radius', before !== null, String(before));
ok('count equals the vendor\'s active listing count', before === await activeCount(hostVendor.id),
  `${before} vs ${await activeCount(hostVendor.id)}`);

const plant = await createPlant(hostVendor.id, `H11 Nearby ${stamp}`);
ok('fixture listing created', plant.status === 201 || plant.status === 200, String(plant.status));
ok('fixture listing is active', (await plantRow(plant.id))?.archived_at === null);

const afterCreate = await nearby(hostVendor.id);
ok('new active listing increments the count', afterCreate === before + 1, `${before} → ${afterCreate}`);
ok('count still matches active listings', afterCreate === await activeCount(hostVendor.id));

// Customer-facing endpoint uses the same function.
const listRes = await req('/api/vendors?lat=' + Number(hostVendor.latitude) + '&lng=' + Number(hostVendor.longitude) + '&radiusKm=500');
const listed = await listRes.json();
const card = Array.isArray(listed) ? listed.find((v) => v.slug === hostVendor.slug) : null;
ok('public /api/vendors still answers 200 with the vendor card', listRes.status === 200 && !!card, String(listRes.status));
ok('card plants_listed matches the SQL count', Number(card?.plants_listed) === afterCreate,
  `${card?.plants_listed} vs ${afterCreate}`);

// ------------------------------------------------- 3 archived not counted
console.log('\n== archived listing is not counted ==');
// Snapshot every row (archived or not) so the assertions below do not assume a
// pristine catalog: other suites may already have archived listings here.
const allRowsBeforeArchive = await allCount(hostVendor.id);
const archived = await archive(plant.id);
ok('archive accepted', archived.status === 200, `${archived.status} ${JSON.stringify(archived.body)}`);
ok('row is archived, not deleted', (await plantRow(plant.id))?.archived_at !== null);

const afterArchive = await nearby(hostVendor.id);
ok('archived listing is excluded from the count', afterArchive === afterCreate - 1, `${afterCreate} → ${afterArchive}`);
ok('count equals active listings after archiving', afterArchive === await activeCount(hostVendor.id),
  `${afterArchive} vs ${await activeCount(hostVendor.id)}`);
ok('raw plant rows are unchanged by archiving (filter is what hides it)',
  (await allCount(hostVendor.id)) === allRowsBeforeArchive, `${allRowsBeforeArchive} → ${await allCount(hostVendor.id)}`);

const listAfterArchive = await (await req('/api/vendors?lat=' + Number(hostVendor.latitude) + '&lng=' + Number(hostVendor.longitude) + '&radiusKm=500')).json();
const cardAfter = listAfterArchive.find((v) => v.slug === hostVendor.slug);
ok('public card count drops with the archive', Number(cardAfter?.plants_listed) === afterArchive,
  `${cardAfter?.plants_listed} vs ${afterArchive}`);

// A second vendor's card must not move.
const otherBefore = await one(
  'select plants_listed from nearby_vendors($1, $2, 500, null) where id = $3',
  [Number(hostVendor.latitude), Number(hostVendor.longitude), otherVendor.id]
);
ok('another vendor\'s count is unaffected', Number(otherBefore?.plants_listed) === await activeCount(otherVendor.id),
  `${otherBefore?.plants_listed} vs ${await activeCount(otherVendor.id)}`);

// ------------------------------------------------- 4 restore counts again
console.log('\n== restore is counted again ==');
const restored = await restorePlant(plant.id);
ok('restore accepted', restored.status === 200, `${restored.status} ${JSON.stringify(restored.body)}`);
ok('row is active again', (await plantRow(plant.id))?.archived_at === null);
const afterRestore = await nearby(hostVendor.id);
ok('restored listing is counted again', afterRestore === afterArchive + 1, `${afterArchive} → ${afterRestore}`);
ok('count returns to the pre-archive value', afterRestore === afterCreate, `${afterCreate} vs ${afterRestore}`);
ok('count equals active listings after restore', afterRestore === await activeCount(hostVendor.id));

const listAfterRestore = await (await req('/api/vendors?lat=' + Number(hostVendor.latitude) + '&lng=' + Number(hostVendor.longitude) + '&radiusKm=500')).json();
ok('public card count recovers with the restore',
  Number(listAfterRestore.find((v) => v.slug === hostVendor.slug)?.plants_listed) === afterRestore);

// ---------------------------------------------------------------- cleanup
// Leave the fixture archived so the listing never leaks into other suites'
// storefront reads; the row itself is kept (archiving never deletes).
await archive(plant.id);

await db.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
