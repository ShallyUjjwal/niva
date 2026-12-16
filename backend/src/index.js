// Loads backend/.env relative to this file (not the shell's cwd) and must stay
// first: several modules read process.env while they are being imported.
import { PUBLIC_DEV_SECRET } from './env.js';
import http from 'node:http';
import { app, allowedOrigins } from './app.js';
import { attachRealtime } from './realtime.js';
import { pool } from './db.js';
import { paymentConfigurationError } from './services/payments/index.js';
import { initObservability, shutdownObservability } from './services/assistant/observability/langfuse.js';

// Langfuse tracing: stays off unless LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set. Never throws.
initObservability();

// ---------------------------------------------------------------------------
// Startup validation (Batch D, Phase 9)
//
// Every check here refuses to boot rather than serving production traffic with
// an unsafe default, and none of them ever prints a configuration VALUE — only
// the variable name and what is wrong with it. Values are secrets or
// infrastructure detail; a startup log is not a safe place for either.
// ---------------------------------------------------------------------------
const KNOWN_ENVS = ['development', 'test', 'production'];
const envName = process.env.NODE_ENV || '';
const isProduction = envName === 'production';

const fail = (message) => {
  console.error(`Refusing to start: ${message}`);
  process.exit(1);
};

// Batch I2a — an explicit NODE_ENV is MANDATORY.
//
// A missing value used to mean "development", which silently disabled every
// production guard below (the dev JWT fallback, the secret-length floor, the
// mandatory ALLOWED_ORIGIN, the live-payment refusal). Guessing here is exactly
// how a deployed instance ends up signing tokens with a publicly known string,
// so a missing or unrecognised value is now a hard failure instead of a warning.
if (!envName) {
  fail(
    'NODE_ENV is not set. Set NODE_ENV=production for a deployed instance, '
    + 'NODE_ENV=test for the isolated suite, or NODE_ENV=development for local work.'
  );
}
if (!KNOWN_ENVS.includes(envName)) {
  fail(`NODE_ENV="${envName}" is not one of ${KNOWN_ENVS.join(', ')}.`);
}

// PORT may be unset, or inherited from the shell as something unusable
// (e.g. "0") — only accept a sane numeric port, otherwise default to 4000.
const parsedPort = parseInt(process.env.PORT, 10);
const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 4000;

// Bind address (Batch I2a).
//
// Development and test instances are reachable from this machine only: they
// run with developer conveniences (dev JWT fallback in the launcher, relaxed
// CORS) and must never be exposed on a LAN or a tunnel by accident. A
// non-production start therefore always binds 127.0.0.1, and an explicit
// non-loopback HOST is refused rather than silently obeyed. Production is the
// only mode allowed to bind a public interface.
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const requestedHost = (process.env.HOST || '').trim();
const isLoopbackHost = (value) => LOOPBACK_HOSTS.has(String(value).toLowerCase());
const bindHost = isProduction ? (requestedHost || '0.0.0.0') : '127.0.0.1';
if (!isProduction && requestedHost && !isLoopbackHost(requestedHost)) {
  fail(
    `HOST="${requestedHost}" is not a loopback address. `
    + `${envName} instances bind 127.0.0.1 only; set NODE_ENV=production to serve a public interface.`
  );
}

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL in your .env file. See .env.example.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error('Missing JWT_SECRET in your .env file. See .env.example.');
  process.exit(1);
}
// Refuse to boot production with the development fallback secret — a
// silent copy of dev-db.mjs's default would make every token forgeable.
if (isProduction && process.env.JWT_SECRET === PUBLIC_DEV_SECRET) {
  fail(
    'JWT_SECRET is still the development fallback. ' +
    'Set a real secret (openssl rand -hex 32) before running in production.'
  );
}
// A short secret is brute-forceable offline from any captured token. HS256
// secrets should be at least 256 bits; `openssl rand -hex 32` is 64 chars.
if (isProduction && process.env.JWT_SECRET.length < 32) {
  fail(
    'JWT_SECRET is shorter than 32 characters. ' +
    'Generate one with: openssl rand -hex 32'
  );
}
// CORS is wide open when ALLOWED_ORIGIN is empty — fine for local dev, but
// in production it would let any website call the API with a visitor's
// browser context. Fail closed instead of serving with an open allow-list.
if (isProduction && !process.env.ALLOWED_ORIGIN) {
  fail(
    'ALLOWED_ORIGIN is not set. ' +
    'Set it to the deployed frontend origin(s), comma-separated.'
  );
}

// Boolean switches are compared with === 'true' everywhere else in the app.
// That means a typo ("1", "TRUE", "yes") silently reads as FALSE — safe for
// payments, but for an operator it is a silent misconfiguration, and for HSTS
// it means "you think TLS enforcement is on and it is not". Reject values that
// are neither true nor false instead of guessing.
const parseFlag = (name) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return false;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const message = `${name} must be exactly "true" or "false" (got a ${raw.length}-character value).`;
  if (isProduction) fail(message);
  console.warn(`⚠ ${message} Treating it as false.`);
  return false;
};

const paymentsLive = parseFlag('PAYMENTS_LIVE');
parseFlag('PAYMENTS_DEMO_MODE');
const paymentConfigError = paymentConfigurationError(process.env);
if (paymentConfigError) fail(paymentConfigError);
// HSTS defaults ON in production (see app.js hstsEnabledFor) and OFF in
// development/test. The startup summary must report what is actually sent.
parseFlag('ENABLE_HSTS');
const hstsEnabled = isProduction ? process.env.ENABLE_HSTS !== 'false' : process.env.ENABLE_HSTS === 'true';

// Live online payments require a real provider adapter AND its server-side
// secrets. Booting with the flag on and no provider would make every online
// checkout fail — refuse now, naming the missing configuration variables but
// never printing their values.
if (paymentsLive) {
  const provider = String(process.env.PAYMENT_PROVIDER || 'disabled').toLowerCase();
  if (provider !== 'razorpay') {
    fail(
      'PAYMENTS_LIVE=true requires PAYMENT_PROVIDER=razorpay. '
      + 'Set PAYMENT_PROVIDER and its server-side credentials, or leave PAYMENTS_LIVE=false.'
    );
  }
  const missing = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']
    .filter((name) => !process.env[name]);
  if (missing.length) {
    fail(`PAYMENTS_LIVE=true but the payment provider is missing: ${missing.join(', ')}.`);
  }
  if (isProduction && !process.env.APP_PUBLIC_URL) {
    fail('PAYMENTS_LIVE=true requires APP_PUBLIC_URL so provider callbacks return to the deployed site.');
  }
}
if (String(process.env.PAYMENT_PROVIDER || '').toLowerCase() === 'razorpay' && !paymentsLive) {
  console.warn('⚠ PAYMENT_PROVIDER=razorpay is configured but PAYMENTS_LIVE=false — online checkout stays in test mode.');
}

// ENABLE_DEMO_ACCOUNTS must never be able to create demo logins in
// production, even if the flag is set by accident.
if (isProduction && process.env.ENABLE_DEMO_ACCOUNTS === 'true') {
  console.warn('⚠ ENABLE_DEMO_ACCOUNTS=true in production — seed scripts refuse to create demo accounts here; the flag has no effect.');
}

// The HTTP server is created explicitly (instead of app.listen) so the
// Socket.IO realtime layer shares the same port, the same TLS termination
// and the same origin allow-list as the REST API — one server, one process.
const server = http.createServer(app);

// Reuses app.js's validated allow-list: a malformed entry (a "*" copy, a URL
// with a path) is rejected there, so Socket.IO can never inherit a wildcard
// the REST layer refused.
const io = attachRealtime(server, { allowedOrigins });

// Graceful shutdown for the production container. Render sends SIGTERM, then
// SIGKILL after its grace period; stop accepting connections, let Socket.IO
// disconnect clients, drain the HTTP server and close the database pool so
// in-flight requests are not cut off and connections are not left half-open.
// The development launcher owns its own signal handlers and embedded database,
// so this is installed only for production.
if (isProduction) {
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal} — shutting down (draining connections)`);
    const force = setTimeout(() => {
      console.error('Graceful shutdown timed out after 15s — exiting.');
      process.exit(1);
    }, 15000);
    force.unref();
    io.close();
    server.close(async () => {
      await shutdownObservability(4000);   // flush buffered traces; bounded, never throws
      try { await pool.end(); } catch { /* pool already closing */ }
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

server.listen(port, bindHost, () => {
  // Redacted summary: booleans and counts only, never secret values.
  const summary = {
    env: envName,
    port,
    host: bindHost,
    database: 'configured',
    corsOrigins: allowedOrigins.length,
    realtime: true,
    paymentsLive,
    hsts: hstsEnabled,
  };
  console.log(`🌱 NIVA API listening on http://${bindHost}:${port}`);
  console.log(`🔌 Socket.IO attached to the same server (path /socket.io)`);
  console.log(`🔒 startup ${JSON.stringify(summary)}`);
});

// No extra signal handlers here on purpose: dev-db.mjs already owns
// SIGINT/SIGTERM (it stops the embedded Postgres and exits), and in
// start:external-db mode the default disposition terminates the process.
// Socket.IO tears its rooms and sockets down as part of that exit, and
// clients reconnect against the next instance on their own.
