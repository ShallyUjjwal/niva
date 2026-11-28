// Locations API test — Phase 3 of the launch audit (honest location data).
//
// Verifies the endpoints behind the rebuilt location selector:
//   A. /api/locations/societies returns REAL database rows (UUID ids,
//      names, cities, coordinates) and filters by society OR city name.
//   B. /api/locations/cities returns the seeded cities with counts.
//   C. /api/locations/nearest resolves a real coordinate to the nearest
//      listed society with a computed distance; invalid coordinates are
//      rejected (400) and an empty region returns an honest 404 so the UI
//      falls back to manual selection instead of inventing a location.
//   D. The customer LocationModal never simulates detection: no
//      setTimeout-based GPS, no fabricated coordinates, and geolocation is
//      only requested from an explicit click handler.
//
// Run: node backend/test/locations-api.test.mjs   (main backend on :4000)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { assertIsolation } from './isolation-guard.mjs';
// Batch E: no fallback to the development API on :4000.
assertIsolation({ api: true });
const BASE = process.env.API_BASE;
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};
const get = (p) => fetch(`${BASE}${p}`).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ==================================================================== A
console.log('== Real societies search ==');
const all = await get('/api/locations/societies');
ok('societies endpoint returns 200', all.status === 200, `got ${all.status}`);
ok('returns an array of rows', Array.isArray(all.body), JSON.stringify(all.body).slice(0, 120));
const rows = Array.isArray(all.body) ? all.body : [];
ok('seeded societies present (6)', rows.length === 6, `got ${rows.length}`);
ok('rows carry real UUID ids', rows.every((r) => UUID_RE.test(r.id)));
ok('rows carry name + city + coordinates', rows.every((r) =>
  r.name && r.city && Number.isFinite(r.latitude) && Number.isFinite(r.longitude)));

const ats = await get('/api/locations/societies?q=ats');
ok('search filters by society name', ats.body?.length === 1 && /ATS Village/i.test(ats.body[0].name),
  JSON.stringify(ats.body).slice(0, 120));
const byCity = await get('/api/locations/societies?q=Gurugram');
ok('search also matches city name', byCity.body?.length >= 1 && byCity.body.every((r) => /gurugram/i.test(r.city)),
  JSON.stringify(byCity.body).slice(0, 160));
const noMatch = await get('/api/locations/societies?q=zzz-no-such-place');
ok('no-match returns an honest empty list', noMatch.status === 200 && noMatch.body?.length === 0,
  JSON.stringify(noMatch.body).slice(0, 120));

// ==================================================================== B
console.log('== Cities ==');
const cities = await get('/api/locations/cities');
ok('cities endpoint returns 200', cities.status === 200, `got ${cities.status}`);
ok('seeded cities present (6)', cities.body?.length === 6, `got ${cities.body?.length}`);
ok('city rows carry society counts', Array.isArray(cities.body) &&
  cities.body.every((c) => c.name && Number.isInteger(c.societyCount)));

// ==================================================================== C
console.log('== Nearest society to a real coordinate ==');
const near = await get('/api/locations/nearest?lat=28.5355&lng=77.3910');
ok('nearest returns 200 for a covered point', near.status === 200, `got ${near.status} ${JSON.stringify(near.body)}`);
ok('resolves to a listed society with distance', !!near.body?.name &&
  Number.isFinite(near.body?.distanceKm) && near.body.distanceKm >= 0,
  JSON.stringify(near.body));
ok('ATS Village is the nearest to its own coordinates', /ATS Village/i.test(near.body?.name || ''),
  near.body?.name);
ok('distance to the exact point rounds to ~0 km', Number(near.body?.distanceKm) <= 1,
  String(near.body?.distanceKm));

const far = await get('/api/locations/nearest?lat=-33.8688&lng=151.2093'); // Sydney
ok('uncovered region returns honest 404', far.status === 404, `got ${far.status}`);
ok('404 explains the fallback', typeof far.body?.error === 'string' && /search/i.test(far.body.error),
  JSON.stringify(far.body));

const bad = await get('/api/locations/nearest?lat=999&lng=abc');
ok('invalid coordinates rejected with 400', bad.status === 400, `got ${bad.status}`);

// ==================================================================== D
console.log('== LocationModal source contract (no simulated detection) ==');
const modalSrc = readFileSync(path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), '../../frontend/src/components/common/LocationModal.jsx',
), 'utf8');
ok('no setTimeout-based GPS simulation', !/setTimeout\(\s*\(\)\s*=>\s*\{[^}]*getCurrentPosition|setTimeout\([^)]*detect/i.test(modalSrc));
ok('no fabricated coordinate strings in the modal', !/° N,|Satellite Lock|NavIC/i.test(modalSrc));
ok('no floor / floor-orientation claims', !/floor orientation|apartment floor/i.test(modalSrc.replace(/no claim that GPS can identify a floor[^\n]*/i, '')));
ok('geolocation requested only from the explicit click handler',
  modalSrc.includes('handleUseCurrentLocation') &&
  modalSrc.split('navigator.geolocation.getCurrentPosition').length - 1 === 1 &&
  /onClick=\{handleUseCurrentLocation\}/.test(modalSrc));
ok('permission denial falls back to manual search',
  /GEO_MESSAGES\[err\?\.code\]/.test(modalSrc) && /search for your society instead/i.test(modalSrc));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
