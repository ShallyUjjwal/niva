// =====================================================================
// NIVA realtime layer — Socket.IO attached to the existing HTTP server.
//
// Scope is deliberately narrow: live delivery for the neighbour
// Lend & Borrow threads. Everything else in the app stays on REST.
//
// Contract (the client can trust none of this — every rule is enforced
// here, on the server):
//
//   connect     the handshake must carry a valid JWT (same secret,
//               algorithm and maxAge as requireAuth) AND resolve to a
//               live user row — otherwise the connection is refused
//               with a bare "unauthorized", never a reason an attacker
//               can use to enumerate accounts
//   lend:join   a client may only enter `conv:<id>` after proving it is
//               one of the two participants (404 semantics on anything
//               else, so threads are not enumerable)
//   lend:send   validated (1..1000 chars), rate-limited per account,
//               participant-checked, and PERSISTED TO POSTGRESQL before
//               it is acknowledged — an ack means the row exists, a
//               dropped connection can never lose a message the sender
//               believes was delivered
//   cleanup     Socket.IO removes the socket from every room on
//               disconnect; per-connection state lives only on
//               socket.data and dies with it
//
// Delivery: the ack carries the stored row to the sender, then the same
// row is broadcast to the conversation room (sender included — clients
// de-duplicate by message id, which is why that id is part of the
// payload). No presence or "online" state is ever emitted.
// =====================================================================
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { participantConversation } from './routes/lend.routes.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Same clock the REST middleware uses: a token minted before expiry was
// added carries no `exp` and would otherwise be accepted forever.
const MAX_TOKEN_AGE = process.env.JWT_EXPIRES_IN || '7d';

const intEnv = (name, fallback) => {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

// ---------------------------------------------------------------------------
// Sliding-window limiter, keyed by whatever the caller passes (the account
// id — never the IP, so one member cannot exhaust another's budget). Exported
// with an injectable clock so the test suite can exercise it in milliseconds
// instead of sleeping for ten minutes.
// ---------------------------------------------------------------------------
export function createWindowLimiter(limit, windowMs, now = Date.now) {
  const hits = new Map();
  return function allow(key) {
    const t = now();
    const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (arr.length >= limit) {
      hits.set(key, arr);
      return false;
    }
    arr.push(t);
    hits.set(key, arr);
    // Opportunistic pruning keeps the map from growing without bound on a
    // long-lived process; the exact size guard is only a backstop.
    if (hits.size > 5000) {
      for (const [k, v] of hits) {
        if (!v.length || t - v[v.length - 1] >= windowMs) hits.delete(k);
      }
    }
    return true;
  };
}

// Chat volume is naturally higher than post volume, so it gets its own
// budget (mirrors messageLimiter on the REST side).
const allowMessage = createWindowLimiter(
  intEnv('SOCKET_MESSAGE_RATE_LIMIT', 120),
  intEnv('SOCKET_MESSAGE_RATE_WINDOW_MS', 10 * 60 * 1000),
);

// ---------------------------------------------------------------------------
// Connection caps (resource exhaustion)
//
// Every open socket costs memory on the one Node process that also serves the
// REST API, so an authenticated client that opens thousands of connections can
// starve the whole application. Three caps, all fail-closed with the same bare
// "unauthorized"-style error an attacker cannot enrich:
//
//   global    SOCKET_MAX_CONNECTIONS          hard ceiling per instance
//   per user  SOCKET_MAX_CONNECTIONS_PER_USER stops one account holding
//                                              unlimited sockets (5 default:
//                                              a phone, a laptop, a tablet and
//                                              a couple of reconnect races)
//   per IP    SOCKET_MAX_CONNECTIONS_PER_IP   OPT-IN, because behind a reverse
//                                              proxy every socket arrives from
//                                              the proxy address and a blind
//                                              IP cap would throttle all users
//                                              at once. Enable it only after
//                                              declaring SOCKET_TRUST_PROXY_HOPS
//                                              (1 behind a single proxy, 2 behind
//                                              exactly two).
// ---------------------------------------------------------------------------
const maxConnections = intEnv('SOCKET_MAX_CONNECTIONS', 500);
const maxPerUser = intEnv('SOCKET_MAX_CONNECTIONS_PER_USER', 5);
const maxPerIp = intEnv('SOCKET_MAX_CONNECTIONS_PER_IP', 20);
const trustProxyHops = parseInt(process.env.SOCKET_TRUST_PROXY_HOPS, 10);
const perIpEnabled = Number.isInteger(trustProxyHops) && trustProxyHops > 0;

// With X-Forwarded-For: client, proxy1, proxy2 the nearest trusted hop is the
// Nth-from-the-right entry. Only used when the operator declared the topology;
// otherwise the raw socket address is authoritative.
function clientAddress(socket) {
  if (!perIpEnabled) return socket.handshake.address || 'unknown';
  const raw = socket.handshake.headers?.['x-forwarded-for'];
  const chain = String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const index = chain.length - trustProxyHops;
  return (index >= 0 ? chain[index] : chain[0]) || socket.handshake.address || 'unknown';
}

const connectionCounts = { total: 0 };
const perUserCounts = new Map();
const perIpCounts = new Map();

function bump(map, key, delta) {
  const next = (map.get(key) || 0) + delta;
  if (next <= 0) map.delete(key);
  else map.set(key, next);
}

// Returns a release() callback on success, or null when a cap is hit.
function reserveConnection(socket, userId) {
  if (connectionCounts.total >= maxConnections) return null;
  if ((perUserCounts.get(userId) || 0) >= maxPerUser) return null;
  const ip = clientAddress(socket);
  if (perIpEnabled && (perIpCounts.get(ip) || 0) >= maxPerIp) return null;

  connectionCounts.total += 1;
  bump(perUserCounts, userId, 1);
  bump(perIpCounts, ip, 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    connectionCounts.total -= 1;
    bump(perUserCounts, userId, -1);
    bump(perIpCounts, ip, -1);
  };
}

const displayName = (fullName) => (typeof fullName === 'string' && fullName.trim()) || 'Member';
const roomOf = (conversationId) => `conv:${conversationId}`;

// The same shape the REST endpoint returns, plus senderId so every client can
// decide `isMine` for itself without the server maintaining per-viewer state.
function toMessagePayload(row, senderId, senderName) {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    senderId,
    senderName,
  };
}

export function attachRealtime(httpServer, { allowedOrigins = [] } = {}) {
  const io = new Server(httpServer, {
    path: '/socket.io',
    serveClient: false,
    // Input is text capped at 1000 chars — refuse oversized frames outright
    // instead of buffering them.
    maxHttpBufferSize: 64 * 1024,
    // Same allow-list as the REST CORS: empty means local dev (any origin).
    // Batch I2e: credentials are OFF, matching the REST API. Socket
    // authentication is a Bearer token in the handshake payload, never a
    // cookie, so an allow-listed Origin plus `credentials: false` removes a
    // cross-site credentialed-request surface without changing any client.
    ...(allowedOrigins.length ? { cors: { origin: allowedOrigins, credentials: false } } : {}),
  });

  // ---- authentication: JWT on the handshake, same rules as requireAuth ----
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) return next(new Error('unauthorized'));
      const payload = jwt.verify(token, process.env.JWT_SECRET, {
        maxAge: MAX_TOKEN_AGE,
        algorithms: ['HS256'],
      });
      // A valid signature is not enough: the account must still exist, and
      // the CURRENT full name is read here so display never goes stale.
      const { rows } = await pool.query(
        'select id, full_name from users where id = $1',
        [payload.sub],
      );
      if (!rows[0]) return next(new Error('unauthorized'));
      // Caps are checked here (after authentication) so an unauthenticated
      // flood never consumes a legitimate user's per-user budget.
      const release = reserveConnection(socket, rows[0].id);
      if (!release) return next(new Error('too many connections'));
      // Registered here, not only in the connection handler: release() is
      // idempotent, so a socket that drops between the handshake and the
      // `connection` event cannot leak a permanent slot.
      socket.once('disconnect', release);
      socket.data.release = release;
      socket.data.userId = rows[0].id;
      socket.data.fullName = rows[0].full_name;
      next();
    } catch {
      // Identical error for missing, malformed, expired and forged tokens.
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    const senderName = displayName(socket.data.fullName);

    // Enter a conversation room — only after membership is proven.
    socket.on('lend:join', async (payload, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {};
      try {
        const id = String(payload?.conversationId ?? '');
        const conv = UUID_RE.test(id)
          ? await participantConversation(id, userId)
          : null;
        if (!conv) return respond({ ok: false, error: 'Conversation not found.' });
        await socket.join(roomOf(conv.id));
        respond({ ok: true, conversationId: conv.id, title: conv.title });
      } catch (err) {
        console.error('realtime lend:join failed —', err.message);
        respond({ ok: false, error: 'Could not open the conversation.' });
      }
    });

    socket.on('lend:leave', (payload) => {
      const id = String(payload?.conversationId ?? '');
      if (UUID_RE.test(id)) socket.leave(roomOf(id));
    });

    // ---- send: validate → authorise → persist → acknowledge → broadcast ----
    socket.on('lend:send', async (payload, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {};
      try {
        const body = typeof payload?.body === 'string' ? payload.body.trim().slice(0, 1000) : '';
        if (!body) {
          return respond({ ok: false, error: 'Write a message before sending.' });
        }
        if (!allowMessage(userId)) {
          return respond({
            ok: false,
            code: 429,
            error: 'Too many messages. Please wait a few minutes and try again.',
          });
        }
        const convId = String(payload?.conversationId ?? '');
        const conv = UUID_RE.test(convId)
          ? await participantConversation(convId, userId)
          : null;
        if (!conv) return respond({ ok: false, code: 404, error: 'Conversation not found.' });

        // The insert is the acknowledgement boundary: only after it returns
        // does the sender hear "ok", so a delivered ack always has a row.
        const { rows } = await pool.query(
          `insert into lend_messages (conversation_id, sender_id, body)
           values ($1::uuid, $2::uuid, $3)
           returning id, body, created_at`,
          [conv.id, userId, body],
        );
        const message = toMessagePayload(rows[0], userId, senderName);

        respond({ ok: true, message });
        // Broadcast after the ack so the sender's own handler (which appends
        // the acked row) wins the race; clients de-duplicate by id anyway.
        io.to(roomOf(conv.id)).emit('lend:message', {
          conversationId: conv.id,
          message,
        });
      } catch (err) {
        console.error('realtime lend:send failed —', err.message);
        respond({ ok: false, error: 'Message could not be sent. Please try again.' });
      }
    });

    // Socket.IO removes the socket from every room on disconnect; the only
    // state that must be released explicitly is the connection reservation,
    // whether the handshake completed an upgrade or the transport errored.
    socket.on('disconnect', () => {
      if (typeof socket.data.release === 'function') socket.data.release();
      socket.data.release = null;
    });
  });

  return io;
}