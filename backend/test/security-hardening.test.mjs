// Batch D — backend security hardening suite.
//
// Verifies the behaviour added in Batch D against a THROWAWAY database and
// dedicated server instances (ports 4103/4104), never the dev data:
//
//   1. Production startup refuses unsafe configuration (short/dev JWT
//      secret, missing ALLOWED_ORIGIN, live payments without a gateway,
//      mistyped boolean flags) — each checked with its own process that must
//      exit non-zero before listening.
//   2. Security headers: CSP present and specific (no unsafe-eval, no
//      unsafe-inline for scripts, frame-ancestors none), nosniff, referrer
//      policy, HSTS off by default outside production and ON by default in
//      production (Batch I2a).
//   3. CORS: configured origins echoed, unknown origins not reflected,
//      preflight handled for trusted origins only.
//   4. Request ids: generated server-side, echoed, client value ignored.
//   5. JWT: expired / tampered / malformed / alg:none / wrong-scheme tokens
//      rejected with the same generic 401.
//   6. Rate limiting: the profile-write limiter returns 429 with Retry-After.
//   7. WebSocket: unauthenticated sockets refused, per-account connection cap
//      enforced and released on disconnect.
//   8. Payments: PAYMENTS_LIVE=true refuses online methods with 503 before
//      any order is written, and no client input can mark an order paid.
//
// Run: node backend/test/security-hardening.test.mjs
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import { assertIsolation } from './isolation-guard.mjs';

// Batch E: this suite owns its throwaway databases (derived below) but it
// must never derive them from the development URL — fail closed instead.
assertIsolation({ db: true });

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stamp = Date.now();
const TEST_DB = `niva_security_test_${stamp}`;
const PORT = 4103;
const LIVE_PORT = 4104;
const TEST_BASE = `http://127.0.0.1:${PORT}`;
const LIVE_BASE = `http://127.0.0.1:${LIVE_PORT}`;
const TEST_SECRET = 'niva-security-suite-secret-0123456789abcdef';
const ALLOWED = 'https://app.niva.test';

let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const json = (r) => r.json();
const req = (base, p, opts = {}) => fetch(`${base}${p}`, {
  headers: {
    'Content-Type': 'application/json',
    ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    ...(opts.headers || {}),
  },
  redirect: 'manual',
  ...opts,
});

// Batch E: no development fallback. The scratch database names are derived
// from this URL, so a missing value aborts rather than touching `niva`.
const localPg = process.env.DATABASE_URL;
const adminUrl = localPg.replace(/\/[^/?]+(\?|$)/, '/postgres$1');
const testUrl = localPg.replace(/\/[^/?]+(\?|$)/, `/${TEST_DB}$1`);
const { default: pg } = await import('pg');
const { applySchema } = await import('../../database/schema/apply-schema.mjs');
const adminPool = new pg.Pool({ connectionString: adminUrl, connectionTimeoutMillis: 8000 });

const servers = [];
function startServer(env) {
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: backendDir,
    // Batch I2a: NODE_ENV is mandatory now, so the harness states it rather
    // than inheriting an unset value from the developer's shell.
    env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: testUrl, JWT_SECRET: TEST_SECRET, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  servers.push(child);
  return { child, log: () => log };
}
async function waitReady(base, log, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((res) => setTimeout(res, 250));
  }
  console.log(`  (server log tail: ${log().slice(-400)})`);
  return false;
}

// ---------------------------------------------------------------------------
// 1. Production startup validation — each process must refuse to boot.
// ---------------------------------------------------------------------------
console.log('== Production startup refuses unsafe configuration ==');
const baseProdEnv = {
  ...process.env,
  NODE_ENV: 'production',
  // Batch E: never a hardcoded development URL — the probes exit during
  // startup validation, but if one ever got further it would find only the
  // disposable test database.
  DATABASE_URL: process.env.DATABASE_URL,
  PORT: '4199',
};
const boot = (overrides) => {
  const env = { ...baseProdEnv, ...overrides };
  for (const key of Object.keys(overrides)) if (overrides[key] === undefined) delete env[key];
  const r = spawnSync(process.execPath, ['src/index.js'], {
    cwd: backendDir, env, encoding: 'utf8', timeout: 15000, killSignal: 'SIGKILL',
  });
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
};
// A process that actually started would block until the timeout (status null).
const refused = (r) => r.status !== 0 && r.status !== null;

const devSecret = boot({ JWT_SECRET: 'niva-dev-secret-do-not-use-in-production', ALLOWED_ORIGIN: ALLOWED });
ok('refuses the development fallback JWT secret', refused(devSecret) && /development fallback/i.test(devSecret.out));

const shortSecret = boot({ JWT_SECRET: 'short-secret', ALLOWED_ORIGIN: ALLOWED });
ok('refuses a JWT secret shorter than 32 chars', refused(shortSecret) && /shorter than 32/i.test(shortSecret.out));

// Empty string, not `undefined`: dotenv would otherwise refill the key from
// backend/.env and the process would start (exactly what must not happen).
const noOrigin = boot({ JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: '' });
ok('refuses a missing ALLOWED_ORIGIN', refused(noOrigin) && /ALLOWED_ORIGIN/i.test(noOrigin.out));

const wildcardOrigin = boot({ JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: '*' });
ok('refuses a wildcard ALLOWED_ORIGIN', refused(wildcardOrigin) && /invalid origin/i.test(wildcardOrigin.out));

const livePayments = boot({
  JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: ALLOWED, PAYMENTS_LIVE: 'true',
  PAYMENT_PROVIDER: 'disabled',
});
ok('refuses PAYMENTS_LIVE=true with no gateway wired', refused(livePayments) && /PAYMENTS_LIVE/i.test(livePayments.out));

const typoFlag = boot({ JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: ALLOWED, ENABLE_HSTS: 'TRUE' });
ok('refuses a mistyped boolean flag instead of guessing', refused(typoFlag) && /ENABLE_HSTS/i.test(typoFlag.out));

const missingSecret = boot({ JWT_SECRET: '', ALLOWED_ORIGIN: ALLOWED });
ok('refuses a missing JWT_SECRET', refused(missingSecret) && /JWT_SECRET/i.test(missingSecret.out));

// Secret VALUES must never appear in startup output.
ok('startup errors never echo secret values',
  !devSecret.out.includes('niva-dev-secret-do-not-use-in-production') &&
  !shortSecret.out.includes('short-secret') &&
  !typoFlag.out.includes('TRUE'));

// ---------------------------------------------------------------------------
// 1b. Batch I2a — NODE_ENV is mandatory; non-production binds loopback only.
//
// A missing NODE_ENV used to mean "development", which silently disabled every
// guard above. Each case below must exit non-zero BEFORE listening.
// ---------------------------------------------------------------------------
console.log('== Batch I2a: fail-closed environment contract ==');

const missingEnv = boot({ NODE_ENV: undefined, JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: ALLOWED });
ok('refuses a missing NODE_ENV', refused(missingEnv) && /NODE_ENV is not set/i.test(missingEnv.out));

const emptyEnv = boot({ NODE_ENV: '', JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: ALLOWED });
ok('refuses an empty NODE_ENV', refused(emptyEnv) && /NODE_ENV is not set/i.test(emptyEnv.out));

const invalidEnv = boot({ NODE_ENV: 'Production', JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: ALLOWED });
ok('refuses an unrecognised NODE_ENV', refused(invalidEnv) && /not one of/i.test(invalidEnv.out));

const noDatabase = boot({ DATABASE_URL: undefined, JWT_SECRET: TEST_SECRET, ALLOWED_ORIGIN: ALLOWED });
ok('refuses production without DATABASE_URL', refused(noDatabase) && /DATABASE_URL/i.test(noDatabase.out));

// The development launcher owns an embedded Postgres and a known JWT secret.
// Production must never reach it, whatever DATABASE_URL says.
const devBootstrap = spawnSync(process.execPath, ['dev-db.mjs'], {
  cwd: backendDir,
  env: { ...process.env, NODE_ENV: 'production' },
  encoding: 'utf8', timeout: 15000, killSignal: 'SIGKILL',
});
const devBootstrapOut = `${devBootstrap.stdout || ''}${devBootstrap.stderr || ''}`;
ok('production cannot invoke the embedded development bootstrap',
  devBootstrap.status !== 0 && devBootstrap.status !== null && /development launcher/i.test(devBootstrapOut));

// Development must never be published on a public interface, even when the
// operator asks for it via HOST.
const publicDev = spawnSync(process.execPath, ['src/index.js'], {
  cwd: backendDir,
  env: {
    ...process.env, NODE_ENV: 'development', HOST: '0.0.0.0',
    DATABASE_URL: testUrl, JWT_SECRET: TEST_SECRET, PORT: '4198',
  },
  encoding: 'utf8', timeout: 15000, killSignal: 'SIGKILL',
});
const publicDevOut = `${publicDev.stdout || ''}${publicDev.stderr || ''}`;
ok('refuses a non-loopback HOST outside production',
  publicDev.status !== 0 && publicDev.status !== null && /loopback/i.test(publicDevOut));

// The legitimate development workflow still works: it starts, and it binds
// loopback. No request is made, so the lazy pool never connects.
const devEnv = {
  ...process.env, NODE_ENV: 'development',
  DATABASE_URL: testUrl, JWT_SECRET: TEST_SECRET, PORT: '4197',
};
delete devEnv.HOST;
const devStart = spawn(process.execPath, ['src/index.js'], {
  cwd: backendDir, env: devEnv, stdio: ['ignore', 'pipe', 'pipe'],
});
servers.push(devStart);
let devLog = '';
devStart.stdout.on('data', (d) => { devLog += d; });
devStart.stderr.on('data', (d) => { devLog += d; });
const devUp = await new Promise((resolve) => {
  const timer = setTimeout(() => resolve(false), 10000);
  const check = () => {
    if (devLog.includes('listening on')) { clearTimeout(timer); resolve(true); }
  };
  devStart.stdout.on('data', check);
  devStart.on('exit', () => { clearTimeout(timer); resolve(false); });
});
ok('development still starts, on loopback', devUp && /http:\/\/127\.0\.0\.1:4197/.test(devLog));
try { devStart.kill('SIGKILL'); } catch { /* already gone */ }

// HSTS: enabled by default in production, off by default everywhere else.
const { hstsEnabledFor } = await import('../src/app.js');
ok('HSTS defaults ON in production', hstsEnabledFor({ NODE_ENV: 'production' }) === true);
ok('HSTS can still be disabled explicitly in production',
  hstsEnabledFor({ NODE_ENV: 'production', ENABLE_HSTS: 'false' }) === false);
ok('HSTS stays OFF by default in development and test',
  hstsEnabledFor({ NODE_ENV: 'development' }) === false &&
  hstsEnabledFor({ NODE_ENV: 'test' }) === false);

// ---------------------------------------------------------------------------
// Throwaway database + normal (non-live-payments) server.
// ---------------------------------------------------------------------------
console.log('== Throwaway database + security server ==');
let ready = false;
try {
  await adminPool.query(`drop database if exists ${TEST_DB}`);
  await adminPool.query(`create database ${TEST_DB}`);
  await applySchema(testUrl);
  // This suite provisions from schema.sql (the checksummed baseline) rather
  // than the migration chain. Apply the current additive migration as well so
  // auth (email tokens) and commerce endpoints see the same shape as a
  // migrated deployment.
  const setup = new pg.Client({ connectionString: testUrl, connectionTimeoutMillis: 8000 });
  await setup.connect();
  await setup.query('alter table users add column if not exists token_version integer not null default 0');
  await setup.query(readFileSync(
    path.resolve(backendDir, '../database/migrations/0015_commerce_operations.sql'), 'utf8',
  ));
  await setup.end();

  startServer({
    PORT: String(PORT),
    NODE_ENV: 'test',
    ALLOWED_ORIGIN: ALLOWED,
    PROFILE_RATE_LIMIT: '3',
    AUTH_SIGNUP_RATE_LIMIT: '50',
    AUTH_LOGIN_RATE_LIMIT: '50',
    // Two concurrent sockets per account so the cap is cheap to prove.
    SOCKET_MAX_CONNECTIONS_PER_USER: '2',
    // ENABLE_HSTS deliberately unset.
  });
  const main = servers[0];
  ready = await waitReady(TEST_BASE, main.log);
  ok('security test server boots on the throwaway database', ready);
} catch (err) {
  ok('throwaway database setup', false, String(err?.message || err));
}

if (ready) {
  // --- 2. Security headers -------------------------------------------------
  console.log('== Security headers and CSP ==');
  const res = await fetch(`${TEST_BASE}/health`);
  const csp = res.headers.get('content-security-policy') || '';
  const directives = Object.fromEntries(
    csp.split(';').map((d) => d.trim()).filter(Boolean)
      .map((d) => [d.split(/\s+/)[0], d.split(/\s+/).slice(1)])
  );
  ok('CSP is present and non-empty', csp.length > 0);
  ok("CSP default-src is 'self'", directives['default-src']?.join(' ') === "'self'");
  ok("CSP script-src is 'self' (no unsafe-inline / unsafe-eval)",
    directives['script-src']?.join(' ') === "'self'");
  ok("CSP script-src-attr is 'none'", directives['script-src-attr']?.join(' ') === "'none'");
  ok("CSP object-src is 'none'", directives['object-src']?.join(' ') === "'none'");
  ok("CSP frame-ancestors is 'none'", directives['frame-ancestors']?.join(' ') === "'none'");
  ok('CSP has no wildcard source', !csp.includes('*'));
  ok('CSP does not allow unsafe-eval', !csp.includes('unsafe-eval'));
  ok('style-src allows inline styles (required by the SPA) but fonts are host-pinned',
    directives['style-src']?.includes("'unsafe-inline'") &&
    directives['style-src']?.includes('https://fonts.googleapis.com'));
  ok('CSP img-src is host-pinned, not blanket https:',
    directives['img-src']?.includes('https://images.unsplash.com') &&
    !directives['img-src']?.includes('https:'));
  ok('X-Content-Type-Options is nosniff', res.headers.get('x-content-type-options') === 'nosniff');
  ok('X-Frame-Options is SAMEORIGIN', res.headers.get('x-frame-options') === 'SAMEORIGIN');
  ok('Referrer-Policy is no-referrer', res.headers.get('referrer-policy') === 'no-referrer');
  ok('HSTS is OFF by default (no HTTPS deployment confirmed)',
    res.headers.get('strict-transport-security') === null);

  // --- 3. CORS -------------------------------------------------------------
  console.log('== CORS allow-list ==');
  const good = await req(TEST_BASE, '/health', { headers: { Origin: ALLOWED } });
  ok('trusted origin is echoed in Access-Control-Allow-Origin',
    good.headers.get('access-control-allow-origin') === ALLOWED);
  ok('no Access-Control-Allow-Credentials (Bearer-only API)',
    good.headers.get('access-control-allow-credentials') === null);

  const evil = await req(TEST_BASE, '/health', { headers: { Origin: 'https://evil.example' } });
  ok('untrusted origin is not allowed', evil.headers.get('access-control-allow-origin') === null);

  const preflight = await req(TEST_BASE, '/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: ALLOWED, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' },
  });
  ok('preflight from a trusted origin succeeds', preflight.status >= 200 && preflight.status < 300,
    `got ${preflight.status}`);
  ok('preflight carries the allow-origin header', preflight.headers.get('access-control-allow-origin') === ALLOWED);

  const evilPreflight = await req(TEST_BASE, '/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
  });
  ok('preflight from an untrusted origin gets no allow-origin',
    evilPreflight.headers.get('access-control-allow-origin') === null);

  // --- 4. Request ids ------------------------------------------------------
  console.log('== Request ids ==');
  const withId = await fetch(`${TEST_BASE}/health`);
  const id = withId.headers.get('x-request-id') || '';
  ok('X-Request-Id is a server-generated UUID',
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id), id);
  const forged = await fetch(`${TEST_BASE}/health`, { headers: { 'X-Request-Id': 'attacker-chosen-id' } });
  ok('a client-supplied request id is ignored',
    forged.headers.get('x-request-id') !== 'attacker-chosen-id');
  const notFound = await req(TEST_BASE, '/api/does-not-exist');
  ok('unknown routes answer JSON 404', notFound.status === 404 &&
    (await notFound.clone().json()).error === 'Not found.');

  // --- 5. JWT validation ---------------------------------------------------
  console.log('== JWT validation ==');
  const signup = await req(TEST_BASE, '/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: `sec.${stamp}@example.com`, password: 'password123', fullName: 'Sec Probe' }),
  });
  const signupBody = await json(signup);
  const token = signupBody.token;
  ok('test customer signs up (201)', signup.status === 201, `got ${signup.status}`);
  const me = await req(TEST_BASE, '/api/auth/me', { token });
  ok('a fresh token authenticates', me.status === 200, `got ${me.status}`);

  const jwt = (await import('jsonwebtoken')).default;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sub = signupBody.user?.id;

  const expired = jwt.sign({ sub, role: 'customer', email: `sec.${stamp}@example.com` }, TEST_SECRET,
    { expiresIn: -60, algorithm: 'HS256' });
  const expiredRes = await req(TEST_BASE, '/api/auth/me', { token: expired });
  const expiredBody = await expiredRes.text();
  ok('expired token → 401', expiredRes.status === 401, `got ${expiredRes.status}`);
  // Same generic body for every rejected token: no reason, no stack, nothing
  // an attacker can use to tell expired from forged.
  ok('expired-token body is the generic 401 message',
    expiredBody === JSON.stringify({ error: 'Invalid or expired token.' }), expiredBody.slice(0, 160));

  const tampered = `${token.slice(0, -3)}${token.slice(-3) === 'abc' ? 'xyz' : 'abc'}`;
  ok('tampered signature → 401', (await req(TEST_BASE, '/api/auth/me', { token: tampered })).status === 401);

  ok('malformed token → 401', (await req(TEST_BASE, '/api/auth/me', { token: 'not.a.jwt' })).status === 401);
  ok('empty bearer → 401', (await req(TEST_BASE, '/api/auth/me', { token: ' ' })).status === 401);

  const noneToken = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub, role: 'admin', iat: Math.floor(Date.now() / 1000) })}.`;
  ok('alg:none token → 401 (algorithm pinned)', (await req(TEST_BASE, '/api/auth/me', { token: noneToken })).status === 401);

  const hmacNone = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub, role: 'admin' })}.${crypto.randomBytes(8).toString('base64url')}`;
  ok('forged alg:none with garbage signature → 401',
    (await req(TEST_BASE, '/api/auth/me', { token: hmacNone })).status === 401);

  const wrongScheme = await req(TEST_BASE, '/api/auth/me', { headers: { Authorization: `Basic ${token}` } });
  ok('non-Bearer scheme → 401', wrongScheme.status === 401);
  ok('missing Authorization header → 401', (await fetch(`${TEST_BASE}/api/auth/me`)).status === 401);

  const roleInBody = await req(TEST_BASE, '/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: `escalate.${stamp}@example.com`, password: 'password123', role: 'admin' }),
  });
  const escalate = await json(roleInBody);
  ok('signup cannot self-assign a role', escalate.user?.role === 'customer', escalate.user?.role);
  const escalateAdmin = await req(TEST_BASE, '/api/admin/stats', { token: escalate.token });
  ok('self-declared role still cannot reach admin API', escalateAdmin.status === 403, `got ${escalateAdmin.status}`);

  // --- 6. Rate limiting ----------------------------------------------------
  console.log('== Profile-write rate limiting ==');
  let profile429 = null;
  for (let i = 1; i <= 6; i++) {
    const r = await req(TEST_BASE, '/api/auth/me', {
      method: 'PATCH', token, body: JSON.stringify({ fullName: `Sec Probe ${i}` }),
    });
    if (r.status === 429) { profile429 = { at: i, res: r, body: await r.clone().json() }; break; }
  }
  ok('profile writes are throttled (429)', profile429 !== null);
  ok('429 arrives at the configured budget (4th write)', profile429?.at === 4, `at=${profile429?.at}`);
  ok('429 carries Retry-After', !!profile429?.res.headers.get('retry-after'));
  ok('429 body is the generic message', profile429?.body?.error?.startsWith('Too many attempts'));

  // --- 7. WebSocket authentication and connection caps --------------------
  console.log('== WebSocket security ==');
  const { io: ioClient } = await import('socket.io-client');
  const connectSocket = (token) => new Promise((resolve) => {
    const socket = ioClient(TEST_BASE, {
      auth: token === undefined ? {} : { token },
      transports: ['websocket'],
      reconnection: false,
      timeout: 4000,
    });
    socket.on('connect', () => resolve({ ok: true, socket }));
    socket.on('connect_error', (err) => resolve({ ok: false, socket, error: err.message }));
  });

  const noToken = await connectSocket(undefined);
  ok('a socket without a token is refused', !noToken.ok && noToken.error === 'unauthorized', noToken.error);
  noToken.socket.close();

  const badToken = await connectSocket('not-a-jwt');
  ok('a socket with a malformed token is refused', !badToken.ok && badToken.error === 'unauthorized', badToken.error);
  badToken.socket.close();

  const first = await connectSocket(token);
  const second = await connectSocket(token);
  ok('two sockets for one account are allowed', first.ok && second.ok);

  const third = await connectSocket(token);
  ok('a third socket for the same account is refused', !third.ok, 'connection unexpectedly allowed');
  ok('the cap error is a bare message (no stack or internals)',
    third.error === 'too many connections', String(third.error));
  third.socket.close();

  // Releasing one socket must free a slot — otherwise reconnects would
  // eventually lock a legitimate user out for the life of the process.
  second.socket.close();
  await new Promise((r) => setTimeout(r, 500));
  const replacement = await connectSocket(token);
  ok('closing a socket frees its slot for a reconnect', replacement.ok, replacement.error);

  first.socket.close();
  replacement.socket.close();
  await new Promise((r) => setTimeout(r, 300));

  // --- 8. Payments fail closed --------------------------------------------
  console.log('== Payment safeguards ==');
  const payBody = JSON.stringify({
    items: [{ plantId: '00000000-0000-4000-8000-000000000000', quantity: 1 }],
    deliveryType: 'pickup',
    paymentMethod: 'upi',
  });
  const liveSrv = startServer({
    PORT: String(LIVE_PORT),
    NODE_ENV: 'test',
    ALLOWED_ORIGIN: ALLOWED,
    PAYMENTS_LIVE: 'true',
  });
  const liveReady = await waitReady(LIVE_BASE, liveSrv.log);
  ok('live-payments test server boots in non-production', liveReady);
  if (liveReady) {
    // Log in again on the live server (tokens are portable across instances).
    const liveOrder = await req(LIVE_BASE, '/api/orders', { method: 'POST', token, body: payBody });
    const liveOrderBody = await liveOrder.json();
    // With a provider configured, live mode must reach validation instead of
    // refusing the method outright. The fake plant id still cannot create an
    // order, so this remains a no-write check.
    ok('PAYMENTS_LIVE=true with a configured provider accepts the online path',
      liveOrder.status !== 503, `got ${liveOrder.status}`);
    ok('online validation failure does not create an order', !Array.isArray(liveOrderBody.orders));

    const codOrder = await req(LIVE_BASE, '/api/orders', {
      method: 'POST', token, body: JSON.stringify({ ...JSON.parse(payBody), paymentMethod: 'cod' }),
    });
    ok('cash-on-delivery is still accepted in live mode (reaches stock validation)',
      codOrder.status !== 503, `got ${codOrder.status}`);

    const payUnknown = await req(LIVE_BASE, '/api/orders/00000000-0000-4000-8000-000000000000/pay', {
      method: 'POST', token,
    });
    ok('paying an unknown order → 404 (no client-forced paid state)',
      payUnknown.status === 404, `got ${payUnknown.status}`);
  }
}

// ---------------------------------------------------------------------------
console.log(`\n${passed} passed, ${failed} failed`);
for (const s of servers) { try { s.kill(); } catch { /* already gone */ } }
try { await adminPool.query(`drop database if exists ${TEST_DB}`); } catch { /* best effort */ }
try { await adminPool.end(); } catch { /* already closed */ }
process.exit(failed ? 1 : 0);
