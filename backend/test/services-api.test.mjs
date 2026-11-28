// Vendor Services API smoke test — exercises every §15 business rule.
// Run: node backend/test/services-api.test.mjs  (backend must be running on :4000)
import { requireDemoPassword } from './demoCredentials.mjs';

import { assertIsolation } from './isolation-guard.mjs';
// Batch E: no fallback to the development API on :4000.
assertIsolation({ api: true });
const BASE = process.env.API_BASE;
// Seeded demo vendor login — read from the environment, never defaulted
// (see demoCredentials.mjs for why).
const DEMO_PASSWORD = requireDemoPassword('services-api');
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

// Tomorrow in IST-ish local date
const tomorrow = () => {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
};

console.log('== Setup: tokens ==');
const vendorLogin = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'greenleaf@niva.com', password: DEMO_PASSWORD }) }).then(j);
const vendorToken = vendorLogin.token;
ok('vendor login', !!vendorToken);

// fresh customer each run
const stamp = Date.now();
const custSignup = await req('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: `svc.${stamp}@example.com`, password: 'password123', fullName: 'Smoke Tester' }) }).then(j);
const custToken = custSignup.token;
ok('customer signup', !!custToken);

console.log('== Vendor service CRUD ==');
const cat = await req('/api/services/catalog').then(j);
ok('catalog has 10 services', cat.length === 10);

// Batch E: snapshot the demo vendor's service rows before this suite writes,
// so they can be put back exactly as found at the end (prices, active flags,
// and any row this run introduces).
const fixtureBefore = new Map(
  ((await req('/api/services/my', { token: vendorToken }).then(j)).services || [])
    .map((s) => [s.serviceKey, { id: s.id, price: s.price, priceType: s.priceType, isActive: s.isActive }]),
);

// upsert pest control for green leaf (idempotent via on-conflict)
const up = await req('/api/services/my', {
  method: 'POST', token: vendorToken,
  body: JSON.stringify({ serviceKey: 'pest_control', price: 449, priceType: 'starting', durationLabel: '45 min', description: 'Organic pest treatment for indoor and balcony plants.' }),
}).then(j);
ok('vendor enables/updates service', !!up.id && up.price === 449, JSON.stringify(up).slice(0, 120));

const myList = await req('/api/services/my', { token: vendorToken }).then(j);
ok('my services list has pest_control', myList.services.some((s) => s.serviceKey === 'pest_control'));
ok('my areas seeded (4)', myList.areas.length === 4, `got ${myList.areas.length}`);

// public visibility
const pub = await req('/api/services/vendor/green-leaf-nursery').then(j);
ok('public vendor services include pest_control', pub.some((s) => s.serviceKey === 'pest_control'));
const pest = pub.find((s) => s.serviceKey === 'pest_control');

// public marketplace aggregate — what the customer Services/Explore pages render.
// Must be a priced list from approved vendors only, each carrying its areas.
const aggregate = await req('/api/services');
ok('GET /api/services is public', aggregate.status === 200);
const aggRows = await aggregate.json();
ok('aggregate returns a non-empty list', Array.isArray(aggRows) && aggRows.length > 0, `got ${aggRows?.length}`);
ok('aggregate rows carry price + vendor name',
  Array.isArray(aggRows) && aggRows.every((s) => typeof s.price === 'number' && s.vendorName),
  JSON.stringify(aggRows[0] || {}).slice(0, 160));
ok('aggregate rows carry service areas (array)',
  Array.isArray(aggRows) && aggRows.every((s) => Array.isArray(s.areas)),
  JSON.stringify(aggRows[0]?.areas || []));
ok('aggregate includes the approved vendor pest_control',
  Array.isArray(aggRows) && aggRows.some((s) => s.serviceKey === 'pest_control' && s.vendorSlug === 'green-leaf-nursery'));

// unauthorized guard
const noAuth = await req('/api/services/my');
ok('my services requires auth', noAuth.status === 401);
const custGuard = await req('/api/services/my', { token: custToken });
ok('my services rejects customer', custGuard.status === 403);

console.log('== Booking rules ==');
// 1. unknown service
const badSvc = await req('/api/services/bookings', { method: 'POST', token: custToken, body: JSON.stringify({ serviceId: '00000000-0000-0000-0000-000000000000', scheduledDate: tomorrow(), scheduledSlot: '10:00 AM', addressText: 'x' }) });
ok('unknown service → 404', badSvc.status === 404);

// 2. bad slot
const badSlot = await req('/api/services/bookings', { method: 'POST', token: custToken, body: JSON.stringify({ serviceId: pest.id, scheduledDate: tomorrow(), scheduledSlot: '25:00 PM', addressText: 'x' }) });
ok('invalid slot → 400', badSlot.status === 400);

// 3. past date
const past = await req('/api/services/bookings', { method: 'POST', token: custToken, body: JSON.stringify({ serviceId: pest.id, scheduledDate: '2020-01-01', scheduledSlot: '10:00 AM', addressText: 'x' }) });
ok('past date → 400', past.status === 400);

// 4. outside service area
const badArea = await req('/api/services/bookings', { method: 'POST', token: custToken, body: JSON.stringify({ serviceId: pest.id, scheduledDate: tomorrow(), scheduledSlot: '10:00 AM', addressText: 'Home', areaLabel: 'Sector 999' }) });
ok('outside service area → 409', badArea.status === 409, await badArea.text());

// 5. happy path — dynamically find a free date+slot so re-runs never collide
//    with earlier runs' bookings (the per-day cap fills dates over time).
const SLOTS = ['09:00 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM'];
const book = (date, slot) => req('/api/services/bookings', {
  method: 'POST', token: custToken,
  body: JSON.stringify({ serviceId: pest.id, scheduledDate: date, scheduledSlot: slot, addressText: 'Tower 6, ATS Village', areaLabel: 'Sector 50', notes: 'Two plants have yellow leaves.' }),
});

let booking = null; let usedDate = null; let usedSlot = null;
outer:
for (let offset = 1; offset <= 14; offset++) {
  const date = new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  for (const slot of SLOTS) {
    const attempt = await book(date, slot);
    if (attempt.status === 201) {
      booking = await attempt.json(); usedDate = date; usedSlot = slot;
      break outer;
    }
    const body = await attempt.text();
    if (body.includes('fully booked')) break; // date exhausted → next date
    // 409 slot-clash → try the next slot on this date
  }
}
ok('valid booking → 201', !!booking && booking.status === 'requested', JSON.stringify(booking).slice(0, 160));
ok('server-side price (449, no travel fee in Sector 50)', booking?.basePrice === 449 && booking?.totalPrice === 449, JSON.stringify({ base: booking?.basePrice, total: booking?.totalPrice }));
ok('status starts requested', booking?.status === 'requested');

// 6. double booking same slot
const dup = await book(usedDate, usedSlot);
ok('double booking same slot → 409', dup.status === 409);

// different slot, same date OK (roll to next date if this one filled up)
let b2 = null;
outer2:
for (let offset = 1; offset <= 14; offset++) {
  const date = new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  for (const slot of SLOTS) {
    if (date === usedDate && slot === usedSlot) continue;
    const attempt = await book(date, slot);
    if (attempt.status === 201) { b2 = await attempt.json(); break outer2; }
    const body = await attempt.text();
    if (body.includes('fully booked')) break;
  }
}
ok('different slot same day → 201', !!b2, JSON.stringify(b2).slice(0, 120));

console.log('== Vendor lifecycle ==');
// Scope to THIS run's bookings (older test runs leave theirs behind).
const mineIds = new Set((await req('/api/services/mine', { token: custToken }).then(j)).map((b) => b.id));
const vBookings = (await req('/api/services/my/bookings', { token: vendorToken }).then(j))
  .filter((x) => mineIds.has(x.id));
ok('vendor sees the 2 new bookings', vBookings.length === 2, `got ${vBookings.length}`);

const bid = booking.id;
const invalidJump = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'completed', report: { ok: 1 } }) });
ok('requested → completed is rejected (409)', invalidJump.status === 409, await invalidJump.text());

const accept = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }) }).then(j);
ok('requested → accepted', accept.status === 'accepted');
const sched = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'scheduled' }) }).then(j);
ok('accepted → scheduled', sched.status === 'scheduled');
const otw = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'on_the_way' }) }).then(j);
ok('scheduled → on_the_way', otw.status === 'on_the_way');
const prog = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'in_progress' }) }).then(j);
ok('on_the_way → in_progress', prog.status === 'in_progress');

// completion without report fails
const noReport = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'completed' }) });
ok('complete without report → 400', noReport.status === 400);

// with report
const done = await req(`/api/services/my/bookings/${bid}/status`, {
  method: 'PATCH', token: vendorToken,
  body: JSON.stringify({
    status: 'completed',
    report: {
      status: 'healthy', plantsTreated: 7,
      workPerformed: ['Pruned 3 plants', 'Soil aerated', 'Applied organic pest treatment'],
      recommendedFollowUp: 'Next visit in 30 days', beforePhoto: null, afterPhoto: null,
    },
  }),
}).then(j);
ok('in_progress → completed with report', done.status === 'completed' && !!done.report);
ok('extra charges default 0', done.extraCharges === 0);

// completed is frozen
const after = await req(`/api/services/my/bookings/${bid}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'cancelled' }) });
ok('completed booking is frozen (409)', after.status === 409);

console.log('== Customer side ==');
const mine = await req('/api/services/mine', { token: custToken }).then(j);
ok('customer sees own bookings', mine.length === 2);

// review before completion (b2 is still 'requested')
const b2id = (mine.find((x) => x.status === 'requested') || {}).id;
const earlyReview = await req(`/api/services/bookings/${b2id}/review`, { method: 'POST', token: custToken, body: JSON.stringify({ overallRating: 5 }) });
ok('review before completion → 409', earlyReview.status === 409);

// review the completed one
const review = await req(`/api/services/bookings/${bid}/review`, {
  method: 'POST', token: custToken,
  body: JSON.stringify({ overallRating: 5, qualityRating: 5, professionalismRating: 5, punctualityRating: 4, comment: 'Very helpful and explained exactly how to care for my plants.' }),
});
ok('review completed booking → 201', review.status === 201, await review.text());

const dupReview = await req(`/api/services/bookings/${bid}/review`, { method: 'POST', token: custToken, body: JSON.stringify({ overallRating: 4 }) });
ok('double review → 409', dupReview.status === 409);

// aggregate updated (relative — reviews accumulate across runs)
const pestAfter = await req('/api/services/vendor/green-leaf-nursery').then(j);
const pestAfterRow = pestAfter.find((s) => s.serviceKey === 'pest_control');
ok('service reviews_count updated', pestAfterRow.reviewsCount >= 1, `got ${pestAfterRow.reviewsCount}`);

// service reviews public endpoint
const svcs = await req('/api/services/vendor/green-leaf-nursery/reviews').then(j);
ok('public service reviews list', svcs.length >= 1 && svcs[0].overallRating === 5, `got ${svcs.length}`);

// report fetch
const report = await req(`/api/services/bookings/${bid}/report`, { token: custToken }).then(j);
ok('customer fetches report', report.report.plantsTreated === 7);

// cancel flow: b2 still requested → cancellable
const cancel = await req(`/api/services/bookings/${b2id}/cancel`, { method: 'PATCH', token: custToken });
ok('customer cancels requested booking', cancel.status === 200);

// ------------------------------------------------- fixture restore (Batch E)
console.log('== Restore vendor service fixture ==');
try {
  const now = await req('/api/services/my', { token: vendorToken }).then(j);
  for (const s of now.services || []) {
    const prev = fixtureBefore.get(s.serviceKey);
    if (!prev) {
      // A row this run introduced — deactivate it (DELETE is a soft delete).
      await req(`/api/services/my/${s.id}`, { method: 'DELETE', token: vendorToken });
    } else if (prev.price !== s.price || prev.priceType !== s.priceType || prev.isActive !== s.isActive) {
      await req(`/api/services/my/${s.id}`, {
        method: 'PATCH', token: vendorToken,
        body: JSON.stringify({ price: prev.price, priceType: prev.priceType, isActive: prev.isActive }),
      });
    }
  }
  const after = await req('/api/services/my', { token: vendorToken }).then(j);
  const key = (s) => `${s.serviceKey}:${s.price}:${s.priceType}:${s.isActive}`;
  const restored = (after.services || [])
    .filter((s) => fixtureBefore.has(s.serviceKey))
    .map(key).sort().join('|');
  const expected = [...fixtureBefore.entries()]
    .map(([k, v]) => `${k}:${v.price}:${v.priceType}:${v.isActive}`).sort().join('|');
  // GET /my returns inactive rows too, so rows this run introduced are only
  // acceptable while they are deactivated (DELETE is a soft delete).
  const introduced = (after.services || []).filter((s) => !fixtureBefore.has(s.serviceKey));
  ok('pre-existing service rows restored exactly', restored === expected,
    `before=[${expected}] after=[${restored}]`);
  ok('services introduced by this run are deactivated',
    introduced.every((s) => s.isActive === false),
    JSON.stringify(introduced.map(key)));
} catch (err) {
  console.log(`  · restore skipped: ${err.message}`);
  failed++;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
