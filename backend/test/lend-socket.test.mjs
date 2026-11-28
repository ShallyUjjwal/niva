// Realtime (Socket.IO) test — auth, membership, persistence, delivery,
// reconnection, room cleanup, validation and the message rate limiter.
//
// Run: node backend/test/lend-socket.test.mjs   (backend on :4000)
//
// Everything here runs against the real server over a real websocket with
// separate accounts, plus the same assertions' REST cross-checks — an "ok"
// ack must always correspond to a row you can read back.
import { io as ioc } from 'socket.io-client';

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Connect once and report either the live socket or the handshake error —
// a refused connection is a result, not an exception.
function connect(token) {
  return new Promise((resolve) => {
    const s = ioc(BASE, {
      path: '/socket.io',
      auth: token ? { token } : {},
      reconnection: false,
      timeout: 4000,
      forceNew: true,
    });
    let settled = false;
    const settle = (result) => { if (!settled) { settled = true; resolve(result); } };
    const timer = setTimeout(() => { s.close(); settle({ socket: s, error: 'timeout' }); }, 5000);
    s.on('connect', () => { clearTimeout(timer); settle({ socket: s, error: null }); });
    s.on('connect_error', (err) => {
      clearTimeout(timer);
      const message = err?.message || 'error';
      s.close();
      settle({ socket: s, error: message });
    });
  });
}

// Resolve with the first matching payload, or null on timeout.
function once(socket, event, { predicate = () => true, timeout = 4000 } = {}) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { socket.off(event, handler); resolve(null); }, timeout);
    const handler = (payload) => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });
}

const emitAck = (socket, event, payload) => new Promise((resolve) => {
  if (!socket?.connected) return resolve({ ok: false, error: 'not-connected' });
  socket.timeout(4000).emit(event, payload, (err, reply) => {
    if (err) resolve({ ok: false, error: 'ack-timeout' });
    else resolve(reply || { ok: false, error: 'no-reply' });
  });
});

const stamp = Date.now();
async function signup(tag, fullName) {
  const email = `sock.${tag}.${stamp}@example.com`;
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

const owner = await signup('owner', 'Otto Owner');
const buddy = await signup('buddy', 'Bina Buddy');
const outsider = await signup('outsider', 'Ola Outsider');
ok('three separate accounts signed up', !!(owner.token && buddy.token && outsider.token));

for (const m of [owner, buddy]) {
  await req(`/api/lend/listings?societyId=${societyA.id}`, { token: m.token });
}
await req(`/api/lend/listings?societyId=${societyB.id}`, { token: outsider.token });

const created = await body(await req('/api/lend/listings', {
  method: 'POST', token: owner.token,
  body: { title: 'Socket test drill', societyId: societyA.id },
}));
ok('owner created the listing', created.status === 201 && UUID_RE.test(created.json.listing?.id),
  JSON.stringify(created.json).slice(0, 160));
const listingId = created.json.listing.id;

const asked = await body(await req(`/api/lend/listings/${listingId}/requests`, {
  method: 'POST', token: buddy.token, body: { message: 'May I?' },
}));
ok('buddy requested it and a conversation was created',
  asked.status === 201 && UUID_RE.test(asked.json?.conversationId || ''),
  JSON.stringify(asked.json));
const conversationId = asked.json.conversationId;

// ========================================================= handshake auth
console.log('== Handshake authentication ==');
const anon = await connect(null);
ok('connection without a token is refused', anon.error !== null, `got ${anon.error}`);
const forged = await connect('not.a.real.token');
ok('connection with a forged token is refused', forged.error !== null, `got ${forged.error}`);
const expiredStyle = await connect(`${'a'.repeat(200)}`);
ok('connection with a garbage token is refused', expiredStyle.error !== null, `got ${expiredStyle.error}`);

const ownerConn = await connect(owner.token);
ok('owner connects with a valid token', ownerConn.error === null, `got ${ownerConn.error}`);
const buddyConn = await connect(buddy.token);
ok('buddy connects with a valid token', buddyConn.error === null, `got ${buddyConn.error}`);
const outsiderConn = await connect(outsider.token);
ok('outsider connects (auth is identity, not authorisation)', outsiderConn.error === null,
  `got ${outsiderConn.error}`);

// ====================================================== conversation rooms
console.log('== Conversation membership ==');
const outsiderJoin = await emitAck(outsiderConn.socket, 'lend:join', { conversationId });
ok('a non-participant cannot join the room', outsiderJoin.ok === false,
  JSON.stringify(outsiderJoin));
const junkJoin = await emitAck(ownerConn.socket, 'lend:join', { conversationId: 'not-a-uuid' });
ok('a malformed conversation id is refused (no 500, no room)', junkJoin.ok === false,
  JSON.stringify(junkJoin));
const ownerJoin = await emitAck(ownerConn.socket, 'lend:join', { conversationId });
ok('the owner joins their own thread', ownerJoin.ok === true, JSON.stringify(ownerJoin));
const buddyJoin = await emitAck(buddyConn.socket, 'lend:join', { conversationId });
ok('the requester joins the same thread', buddyJoin.ok === true, JSON.stringify(buddyJoin));

// ============================================ real-time delivery + persist
console.log('== Real-time delivery & persistence ==');
const seenByOwner = once(ownerConn.socket, 'lend:message',
  { predicate: (e) => e?.conversationId === conversationId });
const sent = await emitAck(buddyConn.socket, 'lend:send',
  { conversationId, body: 'Bringing the drill on Saturday.' });
ok('send is acknowledged ok', sent.ok === true, JSON.stringify(sent));
ok('the ack carries a stored row (uuid id + server timestamp)',
  UUID_RE.test(sent.message?.id || '') && !!sent.message?.createdAt,
  JSON.stringify(sent.message));
ok('the acked sender id is the sending account',
  sent.message?.senderId === buddy.user.id, JSON.stringify(sent.message));

const received = await seenByOwner;
ok('the other participant receives it in real time (no refresh)',
  !!received && received.message?.id === sent.message.id
  && received.message?.body === 'Bringing the drill on Saturday.',
  JSON.stringify(received));

// Persist-before-ack: read it straight back over REST, immediately.
const history = await body(await req(`/api/lend/conversations/${conversationId}/messages`,
  { token: owner.token }));
const stored = history.json?.messages?.find((m) => m.id === sent.message.id);
ok('the message is already in PostgreSQL when the ack resolves',
  history.status === 200 && !!stored, JSON.stringify(stored).slice(0, 160));

// ================================================================= validation
console.log('== Input validation ==');
const emptyAck = await emitAck(buddyConn.socket, 'lend:send', { conversationId, body: '   ' });
ok('whitespace-only messages are rejected', emptyAck.ok === false, JSON.stringify(emptyAck));
const wrongType = await emitAck(buddyConn.socket, 'lend:send', { conversationId, body: 12345 });
ok('non-string bodies are rejected', wrongType.ok === false, JSON.stringify(wrongType));
const missingConv = await emitAck(buddyConn.socket, 'lend:send',
  { conversationId: '11111111-2222-3333-4444-555555555555', body: 'hi' });
ok('sending into a foreign conversation is refused with 404 semantics',
  missingConv.ok === false && missingConv.code === 404, JSON.stringify(missingConv));
const foreignSend = await emitAck(outsiderConn.socket, 'lend:send',
  { conversationId, body: 'Let me in' });
ok('a non-participant cannot post into the thread', foreignSend.ok === false,
  JSON.stringify(foreignSend));
const huge = 'x'.repeat(2500);
const hugeAck = await emitAck(buddyConn.socket, 'lend:send', { conversationId, body: huge });
ok('oversized bodies are truncated to the documented 1000 chars',
  hugeAck.ok === true && hugeAck.message?.body?.length === 1000,
  `len=${hugeAck.message?.body?.length}`);

// =================================================== reconnect & duplicates
console.log('== Disconnect / reconnect ==');
const before = await body(await req(`/api/lend/conversations/${conversationId}/messages?since=2000-01-01T00:00:00.000Z`,
  { token: buddy.token }));
const knownIds = new Set(before.json.messages.map((m) => m.id));
const knownCount = before.json.messages.length;

buddyConn.socket.disconnect();
const wentOffline = await once(buddyConn.socket, 'disconnect', { timeout: 4000 });
ok('client sees the disconnect', wentOffline !== null || !buddyConn.socket.connected);

// Two messages arrive while buddy is offline.
const offline1 = await emitAck(ownerConn.socket, 'lend:send', { conversationId, body: 'Ladder is in the lobby.' });
const offline2 = await emitAck(ownerConn.socket, 'lend:send', { conversationId, body: 'Code is 4432.' });
ok('the owner keeps sending while the buddy is offline',
  offline1.ok === true && offline2.ok === true, JSON.stringify([offline1.ok, offline2.ok]));

const reconnected = await connect(buddy.token);
ok('the client reconnects with the same token', reconnected.error === null, `got ${reconnected.error}`);
await emitAck(reconnected.socket, 'lend:join', { conversationId });

const after = await body(await req(`/api/lend/conversations/${conversationId}/messages`,
  { token: buddy.token }));
const afterIds = after.json.messages.map((m) => m.id);
const uniqueIds = new Set(afterIds);
ok('history after reconnect contains every message',
  afterIds.length === knownCount + 2, `expected ${knownCount + 2}, got ${afterIds.length}`);
ok('history after reconnect has no duplicates',
  uniqueIds.size === afterIds.length, `${afterIds.length - uniqueIds.size} duplicates`);
ok('nothing from before the disconnect was lost or re-keyed',
  [...knownIds].every((id) => uniqueIds.has(id)));

// ================================================ room cleanup on disconnect
console.log('== Connection cleanup ==');
reconnected.socket.disconnect();
await once(reconnected.socket, 'disconnect', { timeout: 4000 }).catch(() => null);
await sleep(300); // let the server process the close

const whileDown = await emitAck(ownerConn.socket, 'lend:send',
  { conversationId, body: 'Sent while you were away.' });
ok('the owner can still send while nobody else is connected', whileDown.ok === true,
  JSON.stringify(whileDown));

const backNoJoin = await connect(buddy.token);
const joinedAgain = await emitAck(backNoJoin.socket, 'lend:join', { conversationId });
ok('rejoining after reconnect works', joinedAgain.ok === true, JSON.stringify(joinedAgain));

// A socket that is connected but never joined the room must receive nothing
// from it — membership is decided by the server at join time, per socket.
const eavesdropper = await connect(outsider.token);
const shouldNotArrive = once(eavesdropper.socket, 'lend:message', { timeout: 1500 });
const extra = await emitAck(ownerConn.socket, 'lend:send', { conversationId, body: 'Room check.' });
const leakedPayload = await shouldNotArrive;
ok('a connected non-participant receives nothing from the room',
  extra.ok === true && leakedPayload === null, JSON.stringify(leakedPayload));

// =================================================================== limiter
console.log('== Rate limiter (unit) ==');
const { createWindowLimiter } = await import('../src/realtime.js');
let clock = 1_000_000;
const allow = createWindowLimiter(3, 1000, () => clock);
ok('first three messages pass', allow('u1') && allow('u1') && allow('u1'));
ok('the fourth in the window is refused', allow('u1') === false);
ok('the budget is per key, not global', allow('u2') === true);
clock += 1001;
ok('the budget refills after the window slides', allow('u1') === true);

// ================================================================== cleanup
console.log('== Cleanup ==');
try {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  // Batch E: scope the assertions to messages THIS RUN sent (by sender), not
  // to every row in the table — a shared database must not be assumed empty.
  const mine = await pool.query(
    `select m.id from lend_messages m join users u on u.id = m.sender_id
      where u.email like $1`, ['sock.%@example.com']);
  const del = await pool.query('delete from users where email like $1', ['sock.%@example.com']);
  ok('test accounts removed (messages/requests/listings cascade)',
    del.rowCount === 3, `deleted ${del.rowCount}`);
  ok('this run sent messages to clean up', mine.rows.length > 0, `got ${mine.rows.length}`);
  const runIds = mine.rows.map((r) => r.id);
  const left = runIds.length
    ? (await pool.query('select count(*)::int as n from lend_messages where id = any($1::uuid[])', [runIds])).rows[0]
    : { n: 0 };
  ok('no message sent by this run remains (scoped, not global)',
    left.n === 0, `got ${left.n}`);
  await pool.end();
} catch (err) {
  console.log(`  · cleanup skipped: ${err.message}`);
  failed++;
}

for (const c of [ownerConn.socket, buddyConn.socket, outsiderConn.socket, eavesdropper.socket]) {
  try { c.close(); } catch { /* already closed */ }
}

console.log(`\n=== REALTIME (SOCKET.IO) CHECK: ${passed} passed, ${failed} failed ===`);
process.exit(failed ? 1 : 0);