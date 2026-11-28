// Availability consistency (Batch F §3).
//
// Three layers say the same thing and must never drift:
//   1. the database enum `availability_status` (in_stock/low_stock/out_of_stock)
//   2. backend/src/catalog/availability.js — the one band rule + label map
//   3. frontend/src/lib/availability.js — what the cards/PDP/vendor screens show
//
// The audit also covers the admin write path: it used to map the UI label
// through a table keyed by enum values, so "Out of Stock" was silently stored
// as `in_stock`. That regression is asserted here.
//
// Run: node backend/test/availability-mapping.test.mjs   (isolated harness only)
import pg from 'pg';
import {
  AVAILABILITY_TO_DB, AVAILABILITY_FROM_DB, AVAILABILITY_DB_VALUES,
  availabilityForQty, toDbAvailability, toApiAvailability, LOW_STOCK_MAX,
} from '../src/catalog/availability.js';
import {
  AVAILABILITY as UI, AVAILABILITY_LABELS, availabilityForQty as uiAvailabilityForQty,
  isSoldOut, isLowStock,
} from '../../frontend/src/lib/availability.js';

import { assertIsolation } from './isolation-guard.mjs';
import { requireAdminCredentials } from './demoCredentials.mjs';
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

// ------------------------------------------------------------ 1. the enum
console.log('== Enum ↔ label mapping ==');
ok('the enum has exactly three values', AVAILABILITY_DB_VALUES.length === 3, AVAILABILITY_DB_VALUES.join(','));
ok('the three DB values are the schema values',
  ['in_stock', 'low_stock', 'out_of_stock'].every((v) => AVAILABILITY_DB_VALUES.includes(v)),
  AVAILABILITY_DB_VALUES.join(','));
ok('every label maps to a DB value', Object.keys(AVAILABILITY_TO_DB).length === 3);
ok('every DB value maps to a label', Object.keys(AVAILABILITY_FROM_DB).length === 3);
for (const [label, db] of Object.entries(AVAILABILITY_TO_DB)) {
  ok(`round-trip ${label} → ${db} → ${label}`, AVAILABILITY_FROM_DB[db] === label,
    `${label} → ${db} → ${AVAILABILITY_FROM_DB[db]}`);
}
ok('an unknown DB value is not reported as a real band',
  toApiAvailability('archived') === AVAILABILITY_FROM_DB.in_stock, toApiAvailability('archived'));

// --------------------------------------------------------- 2. the bands
console.log(`== Unit bands (0 → out, 1..${LOW_STOCK_MAX} → low, above → in) ==`);
for (const [qty, want] of [[0, 'out_of_stock'], [1, 'low_stock'], [LOW_STOCK_MAX, 'low_stock'], [LOW_STOCK_MAX + 1, 'in_stock'], [80, 'in_stock']]) {
  ok(`${qty} units → ${want}`, availabilityForQty(qty) === want, availabilityForQty(qty));
}
ok('a negative quantity is out of stock, not in stock', availabilityForQty(-3) === 'out_of_stock');
ok('a non-numeric quantity is out of stock', availabilityForQty('abc') === 'out_of_stock');
ok('the client label is accepted where the enum is expected',
  toDbAvailability('Out of Stock', 40) === 'out_of_stock', toDbAvailability('Out of Stock', 40));
ok('a raw enum value is accepted too',
  toDbAvailability('low_stock', 40) === 'low_stock', toDbAvailability('low_stock', 40));
ok('an unrecognised label falls back to the stock level, never to in_stock',
  toDbAvailability('Sold Out Soon', 0) === 'out_of_stock', toDbAvailability('Sold Out Soon', 0));

// ------------------------------------------------ 3. frontend parity
console.log('== Frontend labels/thresholds match the backend ==');
ok('the UI speaks the same three labels',
  JSON.stringify(AVAILABILITY_LABELS.slice().sort()) === JSON.stringify(Object.keys(AVAILABILITY_TO_DB).sort()),
  AVAILABILITY_LABELS.join(','));
ok('the UI has the same low-stock ceiling', UI.LOW_STOCK === AVAILABILITY_FROM_DB.low_stock && LOW_STOCK_MAX === 5);
for (const qty of [0, 1, 5, 6, 80]) {
  ok(`UI band for ${qty} units matches the API label`,
    uiAvailabilityForQty(qty) === toApiAvailability(availabilityForQty(qty)),
    `${uiAvailabilityForQty(qty)} vs ${toApiAvailability(availabilityForQty(qty))}`);
}
ok('a zero-quantity listing is sold out in the UI even if flagged in stock',
  isSoldOut({ availability: 'In Stock', quantity: 0 }) === true);
ok('a low-stock listing is buyable but flagged',
  isSoldOut({ availability: 'Low Stock', quantity: 3 }) === false && isLowStock({ availability: 'Low Stock', quantity: 3 }) === true);
ok('an out-of-stock listing is sold out even with stock on the row',
  isSoldOut({ availability: 'Out of Stock', quantity: 9 }) === true);

// -------------------------------------------- 4. the admin write path
console.log('== Admin/vendor writes store the enum that matches the label ==');
const ADMIN = requireAdminCredentials('availability-mapping');
const adminToken = (await j(await req('/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email: ADMIN.email, password: ADMIN.password }),
}))).token;
ok('admin login', !!adminToken);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
// A fixture listing this suite may write to: created here, removed at the end.
const vendor = (await db.query(
  `select id, slug from vendors where verification_status = 'approved' order by slug limit 1`)).rows[0];
ok('an approved vendor to own the fixture listing', !!vendor?.id);

const slug = `availability-fixture-${Date.now().toString(36)}`;
const plantId = (await db.query(
  `insert into plants (vendor_id, name, slug, price, quantity, availability, rating, reviews_count, attributes)
   values ($1,$2,$3,111,10,'in_stock',4.2,1,'{}') returning id`,
  [vendor.id, 'Availability Fixture', slug])).rows[0].id;
ok('fixture listing created', !!plantId);

const patch = async (body) => req(`/api/admin/plants/${plantId}`, {
  method: 'PATCH', token: adminToken, body: JSON.stringify(body),
});
const read = async () => (await db.query('select quantity, availability from plants where id = $1', [plantId])).rows[0];

for (const [qty, wantDb, wantLabel] of [[0, 'out_of_stock', 'Out of Stock'], [3, 'low_stock', 'Low Stock'], [40, 'in_stock', 'In Stock']]) {
  const res = await patch({ quantity: qty });
  const row = await read();
  const api = await j(await req(`/api/plants/${plantId}`));
  ok(`admin quantity ${qty} stores ${wantDb}`, res.status === 200 && row.availability === wantDb,
    `${res.status} ${row.availability}`);
  ok(`admin quantity ${qty} is shown as "${wantLabel}"`, api.availability === wantLabel, api.availability);
}

// The regression that motivated this audit: an explicit label must win over
// the quantity, and must not be silently rewritten to in_stock.
const explicit = await patch({ availability: 'Out of Stock' });
const explicitRow = await read();
ok('explicit "Out of Stock" is stored as out_of_stock (regression)',
  explicit.status === 200 && explicitRow.availability === 'out_of_stock',
  `${explicit.status} ${explicitRow.availability}`);
const explicitApi = await j(await req(`/api/plants/${plantId}`));
ok('the listing then reports "Out of Stock"', explicitApi.availability === 'Out of Stock', explicitApi.availability);

const backInStock = await patch({ availability: 'In Stock', quantity: 12 });
ok('explicit "In Stock" is stored as in_stock',
  backInStock.status === 200 && (await read()).availability === 'in_stock', (await read()).availability);

// Public filter uses the same labels.
const filtered = await j(await req('/api/plants?availability=Out%20of%20Stock&pageSize=60'));
ok('the availability filter accepts the label and matches the enum',
  Array.isArray(filtered.plants) && filtered.plants.every((p) => p.availability === 'Out of Stock'),
  `${filtered.plants?.length} rows`);

// -------------------------------------------- 5. seeded data is consistent
console.log('== Seeded rows agree with the band rule ==');
const drift = (await db.query(`
  select count(*)::int n from plants
   where availability <> 'out_of_stock'
     and (quantity <= 0 or (quantity <= 5 and availability <> 'low_stock')
          or (quantity > 5 and availability <> 'in_stock'))`)).rows[0].n;
ok('no listing advertises a band that contradicts its stock', drift === 0, `drifted rows=${drift}`);
const soldWithStock = (await db.query(
  `select count(*)::int n from plants where availability = 'out_of_stock' and quantity > 0`)).rows[0].n;
ok('nothing is marked out of stock while still holding stock', soldWithStock === 0, `rows=${soldWithStock}`);

// ------------------------------------------------------------- cleanup
await db.query('delete from plants where id = $1', [plantId]);
const left = (await db.query('select count(*)::int n from plants where id = $1', [plantId])).rows[0].n;
ok('fixture listing removed', left === 0);
await db.end();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
