// Tracking API test — the customer tracking pages for product orders and
// service bookings.
//
// Verifies, against a running backend:
//   ORDERS   GET /api/orders/:id is owner-only, returns the persisted
//            order_events history, and exposes the server's own transition map
//            (allowedNext) so the UI cannot invent available actions.
//            Transitions are validated server-side, recorded as events, and
//            survive a re-fetch. Cancelling restores stock. No courier number,
//            ETA or payment claim is fabricated.
//   BOOKINGS GET /api/services/bookings/:id is owner-only, returns the
//            persisted vendor_service_booking_events history and allowedNext.
//            A submitted request is never reported as confirmed. Vendor
//            transitions record vendor events; another vendor cannot touch the
//            booking; terminal statuses stay terminal.
//
// Run: node backend/test/tracking-api.test.mjs  (backend must be running on :4000)
import { requireAdminCredentials, requireDemoPassword } from './demoCredentials.mjs';
import pg from 'pg';

import { assertIsolation } from './isolation-guard.mjs';
// Batch E: no fallback to the development API on :4000, and DATABASE_URL must
// name the disposable test database (the fixture restore below reads it).
assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
// Seeded demo vendor login — read from the environment, never defaulted
// (see demoCredentials.mjs for why).
const DEMO_PASSWORD = requireDemoPassword('tracking-api');
// Admin login used to restock inventory through the same API an operator uses.
const ADMIN = requireAdminCredentials('tracking-api');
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

const inDays = (n) => new Date(Date.now() + n * 24 * 3600 * 1000).toISOString().slice(0, 10);

// The slot rules are real (one booking per service/day/slot, plus a per-day
// cap), and re-running this suite would otherwise collide with the bookings a
// previous run left behind. Walk forward to the first genuinely free slot.
const SLOTS = ['09:00 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM'];
const bookFree = async (token, svc, extra = {}) => {
  for (let day = 40; day < 80; day += 1) {
    for (const slot of SLOTS) {
      const res = await req('/api/services/bookings', {
        method: 'POST',
        token,
        body: JSON.stringify({
          serviceId: svc.id,
          scheduledDate: inDays(day),
          scheduledSlot: slot,
          addressText: ADDRESS,
          areaLabel: svc.serviceType === 'home_visit' ? svc.areas?.[0] : undefined,
          ...extra,
        }),
      });
      if (res.status === 201) return { booking: await res.json(), status: 201 };
      if (res.status !== 409) return { booking: null, status: res.status, error: await res.text() };
    }
  }
  return { booking: null, status: 409, error: 'no free slot found in the next 40 days' };
};

// ---------------------------------------------------------------- setup
console.log('== Setup ==');
const stamp = Date.now();
const signup = async (tag) => (await req('/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `track.${tag}.${stamp}@example.com`, password: 'password123', fullName: `Tracker ${tag}` }),
}).then(j)).token;
const login = async (email) => (await req('/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email, password: DEMO_PASSWORD }),
}).then(j)).token;

const tokenA = await signup('a');
const tokenB = await signup('b');
const vendorToken = await login('greenleaf@niva.com');
const otherVendorToken = await login('urbanplants@niva.com');
ok('customer A signup', !!tokenA);
ok('customer B signup', !!tokenB);
ok('owning vendor login', !!vendorToken);
ok('other vendor login', !!otherVendorToken);

// Orders decrement real inventory, so repeated runs of this suite would
// otherwise drain the plant and fail for a reason that has nothing to do with
// tracking. Restock it through the admin API first (the same endpoint an
// operator uses), then assert against the recovered number.
const plant = await req('/api/plants/money-plant-golden').then(j);
// Batch E: capture the fixture's stock before the restock so this suite can
// leave the catalog row exactly as it found it.
const fixtureStock = Number(plant.quantity);
const adminToken = (await req('/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email: ADMIN.email, password: ADMIN.password }),
}).then(j)).token;
ok('admin login (for restock)', !!adminToken);
if (adminToken) {
  const restock = await req(`/api/admin/plants/${plant.id}`, {
    method: 'PATCH', token: adminToken, body: JSON.stringify({ quantity: Math.max(Number(plant.quantity), 10) }),
  });
  ok('plant restocked for a repeatable run', restock.status === 200, `got ${restock.status}`);
}
const stockBefore = Number((await req('/api/plants/money-plant-golden').then(j)).quantity);
ok('catalog plant has stock', stockBefore >= 2, `stock=${stockBefore}`);

const ADDRESS = 'Flat 804, Tower 3, ATS Village, Sector 93A, Noida';
// Delivery orders now require a REAL society row (verified supported-area
// check) — resolve it from the locations API instead of hard-coding a UUID.
const SOCIETY_ID = (await req('/api/locations/societies?q=ATS%20Village').then(j))[0]?.id || null;
ok('resolved a real delivery society', !!SOCIETY_ID);

// =================================================================
// 1. PRODUCT ORDER TRACKING
// =================================================================
console.log('== Order: place and track ==');
const placedRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({
    items: [{ plantId: plant.slug, quantity: 1 }],
    deliveryType: 'delivery',
    deliveryAddress: ADDRESS,
    deliverySocietyId: SOCIETY_ID,
    paymentMethod: 'cod',
    clientReference: `track-ref-${stamp}`,
  }),
});
const placed = await placedRes.json();
const orderId = placed.orders?.[0]?.id;
ok('order placed', placedRes.status === 201 && !!orderId, JSON.stringify(placed).slice(0, 160));
if (!orderId) {
  // Never let a broken setup surface as an unhandled TypeError further down —
  // stop with the real error still visible on screen.
  console.log('\nCannot continue without a real order — see the failure above.\n');
  process.exit(1);
}

const trackRes = await req(`/api/orders/${orderId}`, { token: tokenA });
const tracked = await trackRes.json();
ok('owner can open the tracking endpoint', trackRes.status === 200);
ok('tracking returns the real status', tracked.status === 'pending', tracked.status);
ok('tracking returns persisted history', Array.isArray(tracked.events) && tracked.events.length === 1 && tracked.events[0].status === 'pending', JSON.stringify(tracked.events));
ok('first event carries a real timestamp', !!tracked.events?.[0]?.occurredAt && !Number.isNaN(Date.parse(tracked.events[0].occurredAt)));
ok('allowedNext comes from the server transition map',
  Array.isArray(tracked.allowedNext) && tracked.allowedNext.includes('accepted') && tracked.allowedNext.includes('cancelled'),
  JSON.stringify(tracked.allowedNext));
ok('order money fields are unchanged by tracking',
  Number(tracked.totalAmount) === Number(tracked.subtotal) - Number(tracked.discountAmount) + Number(tracked.deliveryFee) + Number(tracked.installationFee),
  `${tracked.subtotal}/${tracked.deliveryFee}/${tracked.totalAmount}`);
ok('no invented carrier/ETA fields on the payload',
  !('trackingNumber' in tracked) && !('courier' in tracked) && !('estimatedDelivery' in tracked),
  Object.keys(tracked).join(','));

console.log('== Order: ownership ==');
ok('another customer is refused (403)', (await req(`/api/orders/${orderId}`, { token: tokenB })).status === 403);
ok('a signed-out visitor is refused (401)', (await req(`/api/orders/${orderId}`)).status === 401);
ok('an unknown order id is 404', (await req('/api/orders/00000000-0000-0000-0000-000000000000', { token: tokenA })).status === 404);

console.log('== Order: transition validation ==');
// 'accepted' is a legitimate transition for a pending order, so this exercises
// the actor check rather than the transition check.
const customerMove = await req(`/api/orders/${orderId}/status`, {
  method: 'PATCH', token: tokenA, body: JSON.stringify({ status: 'accepted' }),
});
ok('customer cannot perform a vendor transition (403)', customerMove.status === 403, `got ${customerMove.status}`);
ok('the refused transition changed nothing',
  (await req(`/api/orders/${orderId}`, { token: tokenA }).then(j)).status === 'pending');

const invalidMove = await req(`/api/orders/${orderId}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'completed' }),
});
ok('invalid transition is refused (409)', invalidMove.status === 409, `got ${invalidMove.status}`);

const acceptedRes = await req(`/api/orders/${orderId}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }),
});
ok('vendor moves pending → accepted', acceptedRes.status === 200, await acceptedRes.text());

const afterAccept = await req(`/api/orders/${orderId}`, { token: tokenA }).then(j);
ok('accepted order shows two recorded events', afterAccept.events?.length === 2, JSON.stringify(afterAccept.events));
ok('new event is the accepted step with a note',
  afterAccept.events?.[1]?.status === 'accepted' && !!afterAccept.events?.[1]?.note,
  JSON.stringify(afterAccept.events?.[1]));
ok('history is chronological',
  Date.parse(afterAccept.events[0].occurredAt) <= Date.parse(afterAccept.events[1].occurredAt));
ok('allowedNext reflects the new status',
  afterAccept.allowedNext.includes('preparing') && !afterAccept.allowedNext.includes('accepted'),
  JSON.stringify(afterAccept.allowedNext));

console.log('== Order: customer cancel eligibility ==');
// The tracking page used to derive its Cancel button from allowedNext, which is
// the vendor's map and also lists cancelling a packed order — so it offered a
// button the API refuses. The server now computes the customer's own flag.
const raceOrderRes = await req('/api/orders', {
  method: 'POST', token: tokenA,
  body: JSON.stringify({
    items: [{ plantId: plant.slug, quantity: 1 }],
    deliveryType: 'delivery',
    deliveryAddress: ADDRESS,
    deliverySocietyId: SOCIETY_ID,
    paymentMethod: 'cod',
    clientReference: `track-race-${stamp}`,
  }),
});
const raceOrder = (await raceOrderRes.json()).orders?.[0];
ok('second order placed for transition tests', raceOrderRes.status === 201 && !!raceOrder?.id, `${raceOrderRes.status}`);
const racePending = await req(`/api/orders/${raceOrder.id}`, { token: tokenA }).then(j);
ok('a pending order is cancellable by its customer', racePending.customerCanCancel === true);

// Two simultaneous vendor accepts: the row lock must let exactly one through,
// leaving one event for the transition — not two identical history rows.
const [dbl1, dbl2] = await Promise.all([
  req(`/api/orders/${raceOrder.id}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }) }),
  req(`/api/orders/${raceOrder.id}/status`, { method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }) }),
]);
const dblCodes = [dbl1.status, dbl2.status].sort();
const afterDouble = await req(`/api/orders/${raceOrder.id}`, { token: tokenA }).then(j);
ok('concurrent duplicate transitions: exactly one succeeds', dblCodes[0] === 200 && dblCodes[1] === 409, dblCodes.join(','));
ok('concurrent duplicate transitions record one event',
  afterDouble.events?.length === 2 && afterDouble.events.filter((e) => e.status === 'accepted').length === 1,
  JSON.stringify(afterDouble.events?.map((e) => e.status)));
ok('accepted order is still cancellable by its customer', afterDouble.customerCanCancel === true);

// Once packing starts the customer can no longer cancel — and the API must
// agree with the flag the UI renders.
const toPreparing = await req(`/api/orders/${raceOrder.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'preparing' }),
});
ok('vendor starts packing', toPreparing.status === 200, `got ${toPreparing.status}`);
const preparing = await req(`/api/orders/${raceOrder.id}`, { token: tokenA }).then(j);
ok('packing order reports itself as not customer-cancellable', preparing.customerCanCancel === false, String(preparing.customerCanCancel));
const lateCancel = await req(`/api/orders/${raceOrder.id}/status`, {
  method: 'PATCH', token: tokenA, body: JSON.stringify({ status: 'cancelled' }),
});
ok('customer cannot cancel a packing order (403)', lateCancel.status === 403, `got ${lateCancel.status}`);
const stillPreparing = await req(`/api/orders/${raceOrder.id}`, { token: tokenA }).then(j);
ok('the refused cancellation changed nothing', stillPreparing.status === 'preparing' && stillPreparing.events.length === 3,
  `${stillPreparing.status} / ${stillPreparing.events.length}`);

// The vendor can still stop it (phone cancellation) — and that restocks once.
const stockBeforeVendorCancel = Number((await req('/api/plants/money-plant-golden').then(j)).quantity);
const vendorCancel = await req(`/api/orders/${raceOrder.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'cancelled' }),
});
ok('vendor can cancel a packing order', vendorCancel.status === 200, `got ${vendorCancel.status}`);
ok('vendor cancellation restocks exactly one unit',
  Number((await req('/api/plants/money-plant-golden').then(j)).quantity) === stockBeforeVendorCancel + 1,
  `${stockBeforeVendorCancel}`);

console.log('== Order: cancellation and persistence ==');
const cancelRes = await req(`/api/orders/${orderId}/status`, {
  method: 'PATCH', token: tokenA, body: JSON.stringify({ status: 'cancelled' }),
});
ok('customer cancels their accepted order', cancelRes.status === 200, await cancelRes.text());

const afterCancel = await req(`/api/orders/${orderId}`, { token: tokenA }).then(j);
ok('re-fetch shows the persisted cancelled status', afterCancel.status === 'cancelled', afterCancel.status);
ok('cancellation is recorded in history',
  afterCancel.events?.some((e) => e.status === 'cancelled'),
  JSON.stringify(afterCancel.events?.map((e) => e.status)));
ok('terminal order offers no further transitions', Array.isArray(afterCancel.allowedNext) && afterCancel.allowedNext.length === 0,
  JSON.stringify(afterCancel.allowedNext));
ok('cancelling restores stock',
  Number((await req('/api/plants/money-plant-golden').then(j)).quantity) === stockBefore,
  String(stockBefore));
ok('no transition out of cancelled (409)', (await req(`/api/orders/${orderId}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }),
})).status === 409);

// =================================================================
// 2. SERVICE BOOKING TRACKING
// =================================================================
console.log('== Booking: create and track ==');
const vendorServices = await req('/api/services/vendor/green-leaf-nursery').then(j);
const service = vendorServices.find((s) => s.isActive) || vendorServices[0];
ok('owning vendor offers a bookable service', !!service?.id, JSON.stringify(service).slice(0, 120));

const firstBook = await bookFree(tokenA, service, { notes: 'Tracking suite booking' });
const booking = firstBook.booking || {};
ok('service booked', firstBook.status === 201 && !!booking.id, JSON.stringify(firstBook).slice(0, 160));

const bTrackRes = await req(`/api/services/bookings/${booking.id}`, { token: tokenA });
const bTracked = await bTrackRes.json();
ok('owner can open the booking tracking endpoint', bTrackRes.status === 200);
ok('a submitted request is NOT reported as confirmed', bTracked.status === 'requested', bTracked.status);
ok('booking history starts with the request',
  Array.isArray(bTracked.events) && bTracked.events.length === 1 && bTracked.events[0].status === 'requested',
  JSON.stringify(bTracked.events));
ok('the request event is attributed to the customer', bTracked.events?.[0]?.actorRole === 'customer');
ok('booking price is the server-validated total',
  Number(bTracked.totalPrice) === Number(bTracked.basePrice) + Number(bTracked.travelFee),
  `${bTracked.basePrice}+${bTracked.travelFee}=${bTracked.totalPrice}`);
ok('customer-facing booking actions exclude vendor-only steps',
  !bTracked.allowedNext.includes('in_progress') && !bTracked.allowedNext.includes('completed'),
  JSON.stringify(bTracked.allowedNext));
ok('no fabricated gardener/live-tracking fields',
  !('gardener' in bTracked) && !('gardenerPhone' in bTracked) && !('latitude' in bTracked) && !('eta' in bTracked),
  Object.keys(bTracked).join(','));

console.log('== Booking: ownership ==');
ok('another customer is refused (403)', (await req(`/api/services/bookings/${booking.id}`, { token: tokenB })).status === 403);
ok('a signed-out visitor is refused (401)', (await req(`/api/services/bookings/${booking.id}`)).status === 401);
ok('an unknown booking id is 404',
  (await req('/api/services/bookings/00000000-0000-0000-0000-000000000000', { token: tokenA })).status === 404);

console.log('== Booking: vendor transitions ==');
const foreignVendor = await req(`/api/services/my/bookings/${booking.id}/status`, {
  method: 'PATCH', token: otherVendorToken, body: JSON.stringify({ status: 'accepted' }),
});
ok('another vendor cannot update the booking (404)', foreignVendor.status === 404, `got ${foreignVendor.status}`);

const badTransition = await req(`/api/services/my/bookings/${booking.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'in_progress' }),
});
ok('invalid booking transition is refused (409)', badTransition.status === 409, `got ${badTransition.status}`);

const acceptRes = await req(`/api/services/my/bookings/${booking.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }),
});
ok('owning vendor accepts the booking', acceptRes.status === 200, await acceptRes.text());

const afterAcceptBooking = await req(`/api/services/bookings/${booking.id}`, { token: tokenA }).then(j);
ok('customer sees the vendor-confirmed status after refresh', afterAcceptBooking.status === 'accepted', afterAcceptBooking.status);
ok('vendor transition is recorded as a vendor event',
  afterAcceptBooking.events?.some((e) => e.status === 'accepted' && e.actorRole === 'vendor'),
  JSON.stringify(afterAcceptBooking.events));
ok('booking history keeps both real timestamps',
  afterAcceptBooking.events?.length === 2 &&
  Date.parse(afterAcceptBooking.events[0].occurredAt) <= Date.parse(afterAcceptBooking.events[1].occurredAt));

console.log('== Booking: customer cancellation and terminal state ==');
const bCancel = await req(`/api/services/bookings/${booking.id}/cancel`, { method: 'PATCH', token: tokenA });
ok('customer cancels the booking', bCancel.status === 200, await bCancel.text());
const afterCancelBooking = await req(`/api/services/bookings/${booking.id}`, { token: tokenA }).then(j);
ok('cancelled booking reports its real terminal status', afterCancelBooking.status === 'cancelled');
ok('cancellation is attributed to the customer',
  afterCancelBooking.events?.some((e) => e.status === 'cancelled' && e.actorRole === 'customer'));
ok('cancelled booking offers no further transitions',
  Array.isArray(afterCancelBooking.allowedNext) && afterCancelBooking.allowedNext.length === 0,
  JSON.stringify(afterCancelBooking.allowedNext));
ok('vendor cannot revive a cancelled booking (409)', (await req(`/api/services/my/bookings/${booking.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'accepted' }),
})).status === 409);

console.log('== Booking: rejected path ==');
const secondBook = await bookFree(tokenA, service);
const rejectedBooking = secondBook.booking || {};
ok('second booking created for the rejection path', secondBook.status === 201, JSON.stringify(secondBook).slice(0, 120));
const rejectMove = await req(`/api/services/my/bookings/${rejectedBooking.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'rejected' }),
});
ok('vendor rejects the booking', rejectMove.status === 200, await rejectMove.text());
const afterReject = await req(`/api/services/bookings/${rejectedBooking.id}`, { token: tokenA }).then(j);
ok('rejected booking shows its real terminal status', afterReject.status === 'rejected', afterReject.status);
ok('rejection is recorded in history', afterReject.events?.some((e) => e.status === 'rejected'), JSON.stringify(afterReject.events));

console.log('== Booking: completion gate ==');
const thirdBook = await bookFree(tokenA, service);
const third = thirdBook.booking || {};
ok('third booking created for the completion path', thirdBook.status === 201, JSON.stringify(thirdBook).slice(0, 120));
const walk = ['accepted', 'scheduled', 'on_the_way', 'in_progress'];
for (const status of walk) {
  await req(`/api/services/my/bookings/${third.id}/status`, {
    method: 'PATCH', token: vendorToken, body: JSON.stringify({ status }),
  });
}
const completeNoReport = await req(`/api/services/my/bookings/${third.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'completed' }),
});
ok('completion requires the real report (400)', completeNoReport.status === 400, `got ${completeNoReport.status}`);

const completeRes = await req(`/api/services/my/bookings/${third.id}/status`, {
  method: 'PATCH', token: vendorToken,
  body: JSON.stringify({ status: 'completed', report: { plantsTreated: 3, workPerformed: ['Watered', 'Repotted'] } }),
});
ok('completed with a report', completeRes.status === 200, await completeRes.text());
const afterComplete = await req(`/api/services/bookings/${third.id}`, { token: tokenA }).then(j);
ok('completed booking shows the full recorded lifecycle',
  afterComplete.status === 'completed' && afterComplete.events?.length === 6,
  `${afterComplete.status} / ${afterComplete.events?.length} events`);
ok('completed booking is reviewable by its customer',
  (afterComplete.events || []).some((e) => e.status === 'completed') && afterComplete.reviewed === false);

console.log('== Booking: reschedule moves the real appointment ==');
const fourthBook = await bookFree(tokenA, service);
const fourth = fourthBook.booking || {};
ok('fourth booking created for the reschedule path', fourthBook.status === 201, JSON.stringify(fourthBook).slice(0, 120));

const noDate = await req(`/api/services/my/bookings/${fourth.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'rescheduled' }),
});
ok('reschedule without a new date is refused (400)', noDate.status === 400, `got ${noDate.status}`);
const unchanged = await req(`/api/services/bookings/${fourth.id}`, { token: tokenA }).then(j);
ok('refused reschedule left the appointment untouched',
  unchanged.status === 'requested' && unchanged.scheduledDate === fourth.scheduledDate && unchanged.scheduledSlot === fourth.scheduledSlot);

const clashRes = await req(`/api/services/my/bookings/${fourth.id}/status`, {
  method: 'PATCH', token: vendorToken,
  body: JSON.stringify({ status: 'rescheduled', scheduledDate: afterComplete.scheduledDate, scheduledSlot: afterComplete.scheduledSlot }),
});
ok('reschedule into an occupied slot is refused (409)', clashRes.status === 409, `got ${clashRes.status}`);

let moved = null;
outerMove:
for (let day = 100; day <= 110; day += 1) {
  for (const slot of SLOTS) {
    const res = await req(`/api/services/my/bookings/${fourth.id}/status`, {
      method: 'PATCH', token: vendorToken,
      body: JSON.stringify({ status: 'rescheduled', scheduledDate: inDays(day), scheduledSlot: slot }),
    });
    if (res.status === 200) { moved = await res.json(); break outerMove; }
  }
}
ok('reschedule to a free slot succeeds', !!moved && moved.status === 'rescheduled', JSON.stringify(moved).slice(0, 120));
ok('the NEW date and slot are persisted',
  !!moved && moved.scheduledDate !== fourth.scheduledDate && SLOTS.includes(moved.scheduledSlot),
  `${fourth.scheduledDate} → ${moved?.scheduledDate} ${moved?.scheduledSlot}`);
const movedTrack = await req(`/api/services/bookings/${fourth.id}`, { token: tokenA }).then(j);
ok('customer refresh shows the moved appointment',
  movedTrack.scheduledDate === moved?.scheduledDate && movedTrack.scheduledSlot === moved?.scheduledSlot,
  `${movedTrack.scheduledDate} ${movedTrack.scheduledSlot}`);
ok('the move is recorded with the new time',
  movedTrack.events?.some((e) => e.status === 'rescheduled' && /moved to/.test(e.note || '')),
  JSON.stringify(movedTrack.events?.map((e) => e.status)));
ok('a rescheduled booking is still cancellable by its customer', movedTrack.customerCanCancel === true);
const cancelMoved = await req(`/api/services/bookings/${fourth.id}/cancel`, { method: 'PATCH', token: tokenA });
ok('customer cancels the rescheduled booking', cancelMoved.status === 200, `got ${cancelMoved.status}`);

console.log('== Booking: cancellation stops before departure ==');
const fifthBook = await bookFree(tokenA, service);
const fifth = fifthBook.booking || {};
ok('fifth booking created for the departure path', fifthBook.status === 201, JSON.stringify(fifthBook).slice(0, 120));
for (const status of ['accepted', 'scheduled', 'on_the_way']) {
  await req(`/api/services/my/bookings/${fifth.id}/status`, {
    method: 'PATCH', token: vendorToken, body: JSON.stringify({ status }),
  });
}
const onTheWay = await req(`/api/services/bookings/${fifth.id}`, { token: tokenA }).then(j);
ok('on-the-way booking reports itself as not customer-cancellable', onTheWay.status === 'on_the_way' && onTheWay.customerCanCancel === false);
const badLateCancel = await req(`/api/services/bookings/${fifth.id}/cancel`, { method: 'PATCH', token: tokenA });
ok('customer cannot cancel once the provider is on the way (409)', badLateCancel.status === 409, `got ${badLateCancel.status}`);
const vendorStop = await req(`/api/services/my/bookings/${fifth.id}/status`, {
  method: 'PATCH', token: vendorToken, body: JSON.stringify({ status: 'cancelled', note: 'Provider unavailable' }),
});
ok('the vendor can still stop the visit', vendorStop.status === 200, `got ${vendorStop.status}`);
const stopped = await req(`/api/services/bookings/${fifth.id}`, { token: tokenA }).then(j);
ok('the cancellation is persisted with a vendor actor',
  stopped.status === 'cancelled' && stopped.events?.at(-1)?.status === 'cancelled' && stopped.events.at(-1)?.actorRole === 'vendor',
  JSON.stringify(stopped.events?.at(-1)));

// ------------------------------------------------- fixture restore (Batch E)
console.log('== Restore catalog fixture ==');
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
