// Waitlist + coverage API test.
//
// Covers the capture that replaces the "we don't serve your area" dead end:
//   A. GET /api/services/coverage returns the areas vendors actually serve
//      (derived from service_areas) and its totals agree with the public
//      service catalog — coverage can never advertise more than exists.
//   B. POST /api/waitlist accepts a real signup, normalises the phone, and
//      derives the sector from a served-area label when the society name
//      contains one.
//   C. A repeat signup for the same (phone, society) is RECOGNISED
//      (alreadyOnList, same row) rather than duplicated — and the unique
//      index is case-insensitive on the society.
//   D. queuePosition is the real count of earlier waiting signups for that
//      society (no invented "you're #1,000").
//   E. Invalid input is rejected with 400 (name, phone, society, email).
//   F. Source contracts: the route is rate-limited, the public client call
//      never sends/clears a session token, and the UI posts through it.
//
// Run: node backend/test/waitlist-api.test.mjs   (backend on :4000)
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
const post = (p, body) => fetch(`${BASE}${p}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stamp = Date.now();
const here = path.dirname(fileURLToPath(import.meta.url));

// ==================================================================== A
console.log('== Coverage (what we can actually serve) ==');
const cov = await get('/api/services/coverage');
ok('coverage returns 200', cov.status === 200, `got ${cov.status}`);
ok('coverage lists areas', Array.isArray(cov.body?.areas) && cov.body.areas.length > 0,
  JSON.stringify(cov.body).slice(0, 160));
ok('every area carries label + vendor/service counts', (cov.body?.areas || []).every((a) =>
  typeof a.label === 'string' && a.label && a.vendors >= 1 && a.services >= 1));
ok('the four seeded Noida sectors are served',
  ['Sector 49', 'Sector 50', 'Sector 51', 'Sector 93'].every((s) =>
    (cov.body?.areas || []).some((a) => a.label === s)),
  JSON.stringify((cov.body?.areas || []).map((a) => a.label)));
ok('coverage cities include the vendors\' city',
  Array.isArray(cov.body?.cities) && cov.body.cities.includes('Noida'),
  JSON.stringify(cov.body?.cities));

// Honesty invariant: the advertised service count must equal the real catalog.
const catalog = await get('/api/services');
ok('serviceCount matches the public catalog exactly',
  cov.body?.serviceCount === (catalog.body || []).length,
  `coverage=${cov.body?.serviceCount} catalog=${(catalog.body || []).length}`);

// ==================================================================== B
console.log('== A real signup ==');
const societyA = `Test Greens Phase 2 Sector 137 ${stamp}`;
const phoneA = `98${String(stamp).slice(-8)}`;
const signup = await post('/api/waitlist', {
  name: 'Waitlist Tester A',
  phone: `+91 ${phoneA.slice(0, 5)} ${phoneA.slice(5)}`,
  email: 'tester.a@example.com',
  society: societyA,
  city: 'Noida',
  source: 'services_view',
});
ok('valid signup returns 201', signup.status === 201, `got ${signup.status} ${JSON.stringify(signup.body)}`);
ok('signup is recorded with a real row id', UUID_RE.test(signup.body?.id || ''), JSON.stringify(signup.body));
ok('a first signup is NOT already on the list', signup.body?.alreadyOnList === false);
ok('queue position is 1 for the first signup here', signup.body?.queuePosition === 1,
  String(signup.body?.queuePosition));
ok('waitingInArea counts this signup', signup.body?.waitingInArea === 1,
  String(signup.body?.waitingInArea));

// Phone normalisation: the stored number is the bare 10-digit form, so the
// same person typing "+91 98... " and "98..." dedupes to one row.
console.log('== Phone normalisation + dedupe ==');
const dupe = await post('/api/waitlist', {
  name: 'Waitlist Tester A (again)',
  phone: phoneA,                       // same person, no +91 / spaces
  society: societyA.toLowerCase(),     // same society, different case
});
ok('repeat signup answers 200, not 201', dupe.status === 200, `got ${dupe.status}`);
ok('repeat signup is flagged alreadyOnList', dupe.body?.alreadyOnList === true);
ok('repeat signup points at the original row', dupe.body?.id === signup.body?.id,
  `${dupe.body?.id} vs ${signup.body?.id}`);
ok('repeat signup did not inflate the queue', dupe.body?.waitingInArea === 1,
  String(dupe.body?.waitingInArea));

// A different person in the same society is a separate signup and a real #2.
const phoneB = `97${String(stamp).slice(-8)}`;
const second = await post('/api/waitlist', { name: 'Waitlist Tester B', phone: phoneB, society: societyA });
ok('a different phone is a new signup', second.status === 201 && second.body?.id !== signup.body?.id);
ok('the second signup is genuinely #2 in the queue', second.body?.queuePosition === 2,
  String(second.body?.queuePosition));
ok('waitingInArea now counts both', second.body?.waitingInArea === 2,
  String(second.body?.waitingInArea));

// Same phone, different society — a separate row, not a false dedupe.
const otherSociety = await post('/api/waitlist', { name: 'Waitlist Tester A', phone: phoneA, society: `Another Society ${stamp}` });
ok('same phone at a different society is its own signup',
  otherSociety.status === 201 && otherSociety.body?.id !== signup.body?.id);

// ==================================================================== C
console.log('== Sector derivation from a served area label ==');
const inCovered = await post('/api/waitlist', {
  name: 'Covered Area Tester',
  phone: `96${String(stamp).slice(-8)}`,
  society: 'ATS Village, Sector 93A',
});
ok('sector is derived when the society names a served area', inCovered.body?.sector === 'Sector 93',
  JSON.stringify({ society: inCovered.body?.society, sector: inCovered.body?.sector }));
const outside = await post('/api/waitlist', {
  name: 'Uncovered Area Tester',
  phone: `95${String(stamp).slice(-8)}`,
  society: `Somewhere Unserved ${stamp}`,
});
ok('sector stays null outside every served area', outside.body?.sector === null,
  String(outside.body?.sector));

// ==================================================================== D
console.log('== Validation ==');
const cases = [
  ['missing name', { phone: phoneA, society: societyA }],
  ['one-character name', { name: 'A', phone: phoneA, society: societyA }],
  ['over-long name', { name: 'x'.repeat(121), phone: phoneA, society: societyA }],
  ['missing phone', { name: 'Valid Name', society: societyA }],
  ['too-short phone', { name: 'Valid Name', phone: '12345', society: societyA }],
  ['non-mobile phone (starts with 1)', { name: 'Valid Name', phone: '1234567890', society: societyA }],
  ['missing society', { name: 'Valid Name', phone: phoneA }],
  ['blank society', { name: 'Valid Name', phone: phoneA, society: '   ' }],
  ['malformed email', { name: 'Valid Name', phone: phoneA, society: societyA, email: 'not-an-email' }],
];
for (const [label, body] of cases) {
  const res = await post('/api/waitlist', body);
  ok(`rejects ${label} with 400`, res.status === 400, `got ${res.status} ${JSON.stringify(res.body)}`);
}

// ==================================================================== E
console.log('== Source contracts ==');
const routeSrc = readFileSync(path.resolve(here, '../src/routes/waitlist.routes.js'), 'utf8');
ok('public signup route is rate-limited', /router\.post\('\/',\s*waitlistLimiter/.test(routeSrc));
ok('phone is validated to a real Indian mobile shape', /\[\^6-9\]|\[6-9\]\\d\{9\}/.test(routeSrc));
ok('dedupe relies on a unique constraint, not a racy select-then-insert',
  /on conflict do nothing/.test(routeSrc));

const apiSrc = readFileSync(path.resolve(here, '../../frontend/src/lib/api.js'), 'utf8');
ok('the waitlist client call is explicitly unauthenticated',
  /joinWaitlist = \(payload\) => post\('\/api\/waitlist', payload, false\)/.test(apiSrc));

const cardSrc = readFileSync(path.resolve(here, '../../frontend/src/components/common/WaitlistCard.jsx'), 'utf8');
ok('the card renders the server\'s queue position', /result\.queuePosition/.test(cardSrc));
// Scan executable code only — an explanatory comment must not be mistaken
// for a hardcoded number in the UI.
const cardCode = cardSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
ok('the card has no fabricated queue position', !/#\s?\d{1,3}\s+of\s+\d|#1,?000|You're #1\b/i.test(cardCode),
  (cardCode.match(/#\s?\d{1,3}\s+of\s+\d|#1,?000/i) || [''])[0]);

const modalSrc = readFileSync(path.resolve(here, '../../frontend/src/components/common/LocationModal.jsx'), 'utf8');
ok('the location selector reads real coverage', /getServiceCoverage\(\)/.test(modalSrc));
ok('the location selector offers the waitlist', /<WaitlistCard/.test(modalSrc));
const servicesSrc = readFileSync(path.resolve(here, '../../frontend/src/components/services/ServicesView.jsx'), 'utf8');
ok('the services page offers the waitlist', /<WaitlistCard/.test(servicesSrc) && /getServiceCoverage\(\)/.test(servicesSrc));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
