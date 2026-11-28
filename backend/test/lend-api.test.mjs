// Lend & Borrow API test — listings, requests, conversations, security.
//
// Run: node backend/test/lend-api.test.mjs   (main backend on :4000)
//
// Covers the acceptance criteria for the neighbour feature end-to-end over
// HTTP with separate accounts: listing, requesting, accepting, declining,
// cancelling, completing, messaging and reloading; plus the rejections that
// matter (guests, cross-community access, foreign ownership, duplicate
// requests, non-participants in a private thread). The accounts created here
// are deleted again at the end.
import { assertIsolation } from './isolation-guard.mjs';
// Batch E: both targets must be explicit — no fallback to :4000 or `niva`.
assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};
const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  method: opts.method || 'GET',
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
});
const body = async (r) => ({ status: r.status, json: await r.json().catch(() => null) });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const stamp = Date.now();
async function signup(tag, fullName) {
  const email = `lend.${tag}.${stamp}@example.com`;
  const { status, json } = await body(await req('/api/auth/signup', {
    method: 'POST',
    body: { email, password: 'password123', fullName },
  }));
  if (status !== 201) throw new Error(`signup failed: ${status} ${JSON.stringify(json)}`);
  return { token: json.token, user: json.user };
}

// ==================================================================== setup
console.log('== Setup ==');
const { json: societies } = await body(await req('/api/locations/societies'));
ok('seeded societies available', Array.isArray(societies) && societies.length >= 2,
  JSON.stringify(societies)?.slice(0, 120));
const societyA = societies[0];
const societyB = societies[1];

const owner = await signup('owner', 'Owen Owner');        // society A
const borrower = await signup('borrower', 'Bina Borrower'); // society A
const friend = await signup('friend', 'Farah Friend');      // society A
const outsider = await signup('outsider', 'Otto Outsider'); // society B
ok('four separate accounts signed up',
  !!(owner.token && borrower.token && friend.token && outsider.token));

// ========================================================= auth & scoping
console.log('== Guests, society resolution ==');
const guestList = await body(await req('/api/lend/listings'));
ok('listings require a session (401 for guests)', guestList.status === 401, `got ${guestList.status}`);

const noSociety = await body(await req('/api/lend/listings', { token: owner.token }));
ok('member with no community gets needsSociety, not an error',
  noSociety.status === 200 && noSociety.json.needsSociety === true && noSociety.json.listings.length === 0,
  JSON.stringify(noSociety.json));

const badClaim = await body(await req('/api/lend/listings?societyId=11111111-2222-3333-4444-555555555555', { token: owner.token }));
ok('unknown society id resolves to no community (needsSociety)',
  badClaim.json?.needsSociety === true, JSON.stringify(badClaim.json));

const scoped = await body(await req(`/api/lend/listings?societyId=${societyA.id}`, { token: owner.token }));
ok('valid society claim opens the community listing board',
  scoped.json.needsSociety === false && scoped.json.society?.name === societyA.name,
  JSON.stringify(scoped.json?.society));


// ================================================================ listing
console.log('== Listing creation ==');
const noSocietyCreate = await body(await req('/api/lend/listings', {
  method: 'POST', token: borrower.token, body: { title: 'Aluminium ladder, 6 feet' },
}));
ok('posting without a community is refused', noSocietyCreate.status === 400,
  `got ${noSocietyCreate.status}`);

// The other two members of society A join their community the same way the
// app does (location claim on first visit) before they act.
for (const member of [borrower, friend]) {
  await req(`/api/lend/listings?societyId=${societyA.id}`, { token: member.token });
}
await req(`/api/lend/listings?societyId=${societyB.id}`, { token: outsider.token });

const shortTitle = await body(await req('/api/lend/listings', {
  method: 'POST', token: owner.token, body: { title: 'x', societyId: societyA.id },
}));
ok('titles under 3 characters are rejected', shortTitle.status === 400, `got ${shortTitle.status}`);

const badImage = await body(await req('/api/lend/listings', {
  method: 'POST', token: owner.token,
  body: { title: 'Bad image item', societyId: societyA.id, imageUrl: 'javascript:alert(1)' },
}));
ok('non-http image urls are rejected', badImage.status === 400, `got ${badImage.status}`);

const created = await body(await req('/api/lend/listings', {
  method: 'POST', token: owner.token,
  body: {
    title: 'Aluminium ladder — 6 ft',
    description: 'Borrow it for a weekend. Pickup from Tower B lobby.',
    societyId: societyA.id,
  },
}));
ok('listing is created as a real row', created.status === 201 && UUID_RE.test(created.json.listing.id),
  JSON.stringify(created.json).slice(0, 200));
const listingId = created.json.listing?.id;
const listing = created.json.listing || {};
ok('new listing starts available and owned by the poster',
  listing.status === 'available' && listing.isMine === true, JSON.stringify(listing));
ok('listing carries owner display name only (no contact fields)',
  listing.ownerName === 'Owen Owner' && !('phone' in listing) && !('email' in listing),
  JSON.stringify(listing));

const guestCreate = await body(await req('/api/lend/listings', { method: 'POST', body: { title: 'Guest item' } }));
ok('guests cannot post listings (401)', guestCreate.status === 401, `got ${guestCreate.status}`);

const asOwner = await body(await req(`/api/lend/listings?societyId=${societyA.id}`, { token: owner.token }));
const mineRow = (asOwner.json.listings || []).find(l => l.id === listingId);
ok('owner sees their own listing with isMine + pending counters',
  mineRow && mineRow.isMine === true && mineRow.incomingPending === 0, JSON.stringify(mineRow));

const asBorrower = await body(await req(`/api/lend/listings?societyId=${societyA.id}`, { token: borrower.token }));
const seenRow = (asBorrower.json.listings || []).find(l => l.id === listingId);
ok('same-community neighbour sees the listing, not as their own',
  seenRow && seenRow.isMine === false, JSON.stringify(seenRow));

const asOutsider = await body(await req(`/api/lend/listings?societyId=${societyB.id}`, { token: outsider.token }));
ok('another society cannot see the listing',
  !(asOutsider.json.listings || []).some(l => l.id === listingId),
  JSON.stringify((asOutsider.json.listings || []).map(l => l.title)));

// =============================================================== requests
console.log('== Requests ==');
const outsiderRequest = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: outsider.token, body: { message: 'Can I take it?' },
}));
ok('cross-community request is refused with 404', outsiderRequest.status === 404,
  `got ${outsiderRequest.status} ${JSON.stringify(outsiderRequest.json)}`);

const selfRequest = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: owner.token, body: { message: 'Self test' },
}));
ok('owner cannot request their own item (403)', selfRequest.status === 403, `got ${selfRequest.status}`);

const request1 = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: borrower.token, body: { message: 'Hi — could I borrow this Saturday?' },
}));
ok('neighbour request is saved to the database', request1.status === 201 && UUID_RE.test(request1.json.requestId),
  JSON.stringify(request1.json));
ok('request opens a conversation thread', UUID_RE.test(request1.json.conversationId || ''),
  JSON.stringify(request1.json));
const conversationId = request1.json.conversationId;
const requestId = request1.json.requestId;

const duplicate = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: borrower.token, body: { message: 'Again' },
}));
ok('duplicate pending request is rejected (409)', duplicate.status === 409, `got ${duplicate.status}`);

const afterRequest = await body(await req(`/api/lend/listings?societyId=${societyA.id}`, { token: owner.token }));
const requestedRow = (afterRequest.json.listings || []).find(l => l.id === listingId);
ok('listing moves to requested while a request is pending',
  requestedRow?.status === 'requested' && requestedRow?.incomingPending === 1, JSON.stringify(requestedRow));

const outgoing = await body(await req('/api/lend/requests?role=outgoing', { token: borrower.token }));
ok('requester sees their own request with listing + owner',
  outgoing.json.requests?.some(r => r.id === requestId
    && r.listingTitle === 'Aluminium ladder — 6 ft' && r.status === 'pending' && r.ownerName === 'Owen Owner'),
  JSON.stringify(outgoing.json).slice(0, 300));

const incoming = await body(await req('/api/lend/requests?role=incoming', { token: owner.token }));
const incomingRow = incoming.json.requests?.find(r => r.id === requestId);
ok('owner sees the incoming request with the requester name',
  incomingRow && incomingRow.requesterName === 'Bina Borrower' && incomingRow.conversationId === conversationId,
  JSON.stringify(incomingRow));
const othersIncoming = await body(await req('/api/lend/requests?role=incoming', { token: friend.token }));
ok('requests are not visible to unrelated members', othersIncoming.json.requests?.length === 0,
  JSON.stringify(othersIncoming.json).slice(0, 200));

// ============================================================ accept flow
console.log('== Accept / decline / cancel ==');
const wrongAccept = await body(await req(`/api/lend/requests/${requestId}/accept`, { method: 'POST', token: borrower.token }));
ok('only the owner may accept (403)', wrongAccept.status === 403, `got ${wrongAccept.status}`);

const second = await body(await req('/api/lend/listings', {
  method: 'POST', token: owner.token,
  body: { title: 'Pressure sprayer', description: 'For monsoon pest control.', societyId: societyA.id },
}));
const listing2Id = second.json.listing?.id;

const r2a = await body(await req(`/api/lend/listings/${listing2Id}/requests`, {
  method: 'POST', token: borrower.token, body: { message: 'Me first' },
}));
const r2b = await body(await req(`/api/lend/listings/${listing2Id}/requests`, {
  method: 'POST', token: friend.token, body: { message: 'Also me' },
}));
ok('two neighbours can both be waiting on one item',
  r2a.status === 201 && r2b.status === 201, `${r2a.status}/${r2b.status}`);

const accept = await body(await req(`/api/lend/requests/${r2a.json.requestId}/accept`, { method: 'POST', token: owner.token }));
ok('owner accepts → request accepted, listing reserved',
  accept.status === 200 && accept.json.status === 'accepted' && accept.json.listingStatus === 'reserved',
  JSON.stringify(accept.json));

const lateAccept = await body(await req(`/api/lend/requests/${r2a.json.requestId}/accept`, { method: 'POST', token: owner.token }));
ok('accepting twice is refused (409)', lateAccept.status === 409, `got ${lateAccept.status}`);

const waitingIncoming = await body(await req('/api/lend/requests?role=incoming', { token: owner.token }));
const autoDeclined = waitingIncoming.json.requests?.find(r => r.id === r2b.json.requestId);
ok('the other waiting neighbour is declined, not left hanging',
  autoDeclined?.status === 'declined', JSON.stringify(autoDeclined));

const thirdRequest = await body(await req(`/api/lend/listings/${listing2Id}/requests`, {
  method: 'POST', token: friend.token, body: { message: 'Still available?' },
}));
ok('a reserved item refuses new requests (409)', thirdRequest.status === 409, `got ${thirdRequest.status}`);

const r3 = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: friend.token, body: { message: 'Second in line' },
}));
ok('a second neighbour can ask while a request is pending', r3.status === 201, `got ${r3.status}`);

const decline = await body(await req(`/api/lend/requests/${r3.json.requestId}/decline`, { method: 'POST', token: owner.token }));
ok('declining a pending request works', decline.status === 200 && decline.json.status === 'declined',
  JSON.stringify(decline.json));
ok('decline leaves the item requested (one pending ask still open)',
  decline.json.listingStatus === 'requested', JSON.stringify(decline.json));

const declineByNonOwner = await body(await req(`/api/lend/requests/${requestId}/decline`, { method: 'POST', token: borrower.token }));
ok('a non-owner cannot decline', declineByNonOwner.status === 403, `got ${declineByNonOwner.status}`);

const cancel = await body(await req(`/api/lend/requests/${r2a.json.requestId}/cancel`, { method: 'POST', token: borrower.token }));
ok('the borrower can cancel an accepted reservation',
  cancel.status === 200 && cancel.json.status === 'cancelled', JSON.stringify(cancel.json));
ok('cancelling restores the item to available', cancel.json.listingStatus === 'available',
  JSON.stringify(cancel.json));

const cancelAgain = await body(await req(`/api/lend/requests/${r2a.json.requestId}/cancel`, { method: 'POST', token: borrower.token }));
ok('cancelling twice is refused (409)', cancelAgain.status === 409, `got ${cancelAgain.status}`);

const wrongCancel = await body(await req(`/api/lend/requests/${r3.json.requestId}/cancel`, { method: 'POST', token: borrower.token }));
ok('only the requester can cancel their ask (403)', wrongCancel.status === 403, `got ${wrongCancel.status}`);

// ============================================================= messaging
console.log('== Conversations & messages ==');
const convList = await body(await req('/api/lend/conversations', { token: borrower.token }));
const convRow = (convList.json.conversations || []).find(c => c.id === conversationId);
ok('requester sees the thread with listing title + other party',
  convRow && convRow.listingTitle === 'Aluminium ladder — 6 ft' && convRow.otherName === 'Owen Owner',
  JSON.stringify(convList.json).slice(0, 300));

const ownerConv = await body(await req('/api/lend/conversations', { token: owner.token }));
const ownerRow = (ownerConv.json.conversations || []).find(c => c.id === conversationId);
ok('owner sees the same thread from their side',
  ownerRow && ownerRow.otherName === 'Bina Borrower' && ownerRow.otherRole === 'requester',
  JSON.stringify(ownerRow));

const sent1 = await body(await req(`/api/lend/conversations/${conversationId}/messages`, {
  method: 'POST', token: borrower.token, body: { body: 'Saturday morning works for me.' },
}));
ok('message is stored and returned', sent1.status === 201 && sent1.json.isMine === true,
  JSON.stringify(sent1.json));

const sent2 = await body(await req(`/api/lend/conversations/${conversationId}/messages`, {
  method: 'POST', token: owner.token, body: { body: 'Great — Tower B lobby at 10?' },
}));
ok('the other participant can reply', sent2.status === 201, `got ${sent2.status}`);

const emptyBody = await body(await req(`/api/lend/conversations/${conversationId}/messages`, {
  method: 'POST', token: owner.token, body: { body: '   ' },
}));
ok('empty messages are rejected (400)', emptyBody.status === 400, `got ${emptyBody.status}`);

const history = await body(await req(`/api/lend/conversations/${conversationId}/messages`, { token: borrower.token }));
const msgs = history.json.messages || [];
ok('history holds both messages in order after reload',
  msgs.length === 2 && msgs[0].body.startsWith('Saturday') && msgs[1].body.startsWith('Great'),
  JSON.stringify(msgs).slice(0, 300));
ok('message timestamps are real ISO values', msgs.every(m => !Number.isNaN(Date.parse(m.createdAt))));
ok('sender names are display names only',
  msgs[0].senderName === 'You' && msgs[1].senderName === 'Owen Owner'
  && !JSON.stringify(msgs).includes('@example.com'), JSON.stringify(msgs).slice(0, 200));

const since = await body(await req(`/api/lend/conversations/${conversationId}/messages?since=${new Date(Date.now() - 1000).toISOString()}`, { token: owner.token }));
ok('incremental poll returns only new messages (both are newer)',
  since.json.messages?.length === 2, `got ${since.json.messages?.length}`);
const future = await body(await req(`/api/lend/conversations/${conversationId}/messages?since=${new Date(Date.now() + 60000).toISOString()}`, { token: borrower.token }));
ok('poll with nothing new returns an empty list', future.json.messages?.length === 0,
  `got ${future.json.messages?.length}`);

const strangerRead = await body(await req(`/api/lend/conversations/${conversationId}/messages`, { token: outsider.token }));
ok('non-participants cannot read the thread (404)', strangerRead.status === 404, `got ${strangerRead.status}`);
const strangerWrite = await body(await req(`/api/lend/conversations/${conversationId}/messages`, {
  method: 'POST', token: outsider.token, body: { body: 'Let me in' },
}));
ok('non-participants cannot post into the thread (404)', strangerWrite.status === 404, `got ${strangerWrite.status}`);
const guestRead = await body(await req(`/api/lend/conversations/${conversationId}/messages`));
ok('guests cannot read threads (401)', guestRead.status === 401, `got ${guestRead.status}`);
const malformed = await body(await req('/api/lend/conversations/not-a-uuid/messages', { token: owner.token }));
ok('malformed conversation ids answer 404, never 500', malformed.status === 404, `got ${malformed.status}`);
const badSince = await body(await req(`/api/lend/conversations/${conversationId}/messages?since=not-a-date`, { token: owner.token }));
ok('an unparsable poll cursor is ignored (full history still loads)',
  badSince.status === 200 && badSince.json.messages?.length === 2, `got ${badSince.status}`);

const emptyInbox = await body(await req('/api/lend/conversations', { token: outsider.token }));
ok('members with no threads get an empty list, not an error',
  emptyInbox.status === 200 && emptyInbox.json.conversations.length === 0, JSON.stringify(emptyInbox.json));

// ============================================================== ownership
console.log('== Ownership & completion ==');
const foreignPatch = await body(await req(`/api/lend/listings/${listingId}`, {
  method: 'PATCH', token: borrower.token, body: { title: 'Hijacked' },
}));
ok('a neighbour cannot edit someone else’s listing (404)', foreignPatch.status === 404,
  `got ${foreignPatch.status}`);
const foreignDelete = await body(await req(`/api/lend/listings/${listingId}`, { method: 'DELETE', token: borrower.token }));
ok('a neighbour cannot delete someone else’s listing (404)', foreignDelete.status === 404,
  `got ${foreignDelete.status}`);

const edit = await body(await req(`/api/lend/listings/${listingId}`, {
  method: 'PATCH', token: owner.token, body: { title: 'Aluminium ladder — 6 ft (Tower B)' },
}));
ok('owner edits their listing', edit.status === 200
  && edit.json.listing.title === 'Aluminium ladder — 6 ft (Tower B)', JSON.stringify(edit.json).slice(0, 200));

const earlyComplete = await body(await req(`/api/lend/listings/${listingId}`, {
  method: 'PATCH', token: owner.token, body: { status: 'completed' },
}));
ok('an available item cannot jump straight to completed (409)', earlyComplete.status === 409,
  `got ${earlyComplete.status}`);

const acceptPending = await body(await req(`/api/lend/requests/${requestId}/accept`, { method: 'POST', token: owner.token }));
ok('the still-pending request can be accepted', acceptPending.status === 200, JSON.stringify(acceptPending.json));
const complete = await body(await req(`/api/lend/listings/${listingId}`, {
  method: 'PATCH', token: owner.token, body: { status: 'completed' },
}));
ok('owner marks the handover completed', complete.status === 200
  && complete.json.listing.status === 'completed', JSON.stringify(complete.json).slice(0, 200));

const afterComplete = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: friend.token, body: { message: 'Too late?' },
}));
ok('a completed item refuses new requests (409)', afterComplete.status === 409, `got ${afterComplete.status}`);

const completedScoping = await body(await req(`/api/lend/listings?societyId=${societyA.id}&filter=available`, { token: borrower.token }));
ok('the available filter hides completed + reserved items',
  completedScoping.status === 200 && !completedScoping.json.listings.some(l => ['completed', 'reserved'].includes(l.status)),
  JSON.stringify(completedScoping.json.listings?.map(l => [l.title, l.status])));

// ================================================================= cleanup
console.log('== Cleanup ==');
try {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  // Batch E: remember exactly which rows THIS RUN created before deleting the
  // accounts. The assertions below are scoped to those ids, so other people's
  // listings (or real data on a shared database) are never counted.
  const mine = await pool.query(
    `select l.id from lend_listings l join users u on u.id = l.user_id
      where u.email like $1`, ['lend.%@example.com']);
  const del = await pool.query('delete from users where email like $1', ['lend.%@example.com']);
  ok('test accounts removed (listings/requests/messages cascade with them)',
    del.rowCount === 4, `deleted ${del.rowCount}`);
  ok('this run created listings to clean up', mine.rows.length > 0, `got ${mine.rows.length}`);
  const runIds = mine.rows.map((r) => r.id);
  const left = runIds.length
    ? (await pool.query('select count(*)::int as n from lend_listings where id = any($1::uuid[])', [runIds])).rows[0]
    : { n: 0 };
  ok('no listing created by this run remains (scoped, not global)',
    left.n === 0, `got ${left.n}`);
  await pool.end();
} catch (err) {
  console.log(`  · cleanup skipped: ${err.message}`);
  failed++;
}

console.log(`\n=== LEND & BORROW CHECK: ${passed} passed, ${failed} failed ===`);
process.exit(failed ? 1 : 0);
