// Authentication & deployment-security test — Phase 4 of the launch audit.
//
// Covers:
//   A. First public signup can NEVER become admin (verified on a brand-new
//      empty database — the exact scenario the old code exploited — using a
//      throwaway server instance, never the dev data).
//   B. `role` in the signup body is ignored on the normal database too.
//   C. A fresh database has NO admin until the operator script provisions
//      one, and that provisioned admin can reach the admin console. (This
//      replaced an assertion on a published seed admin login — the suite must
//      not depend on a known credential.)
//   D. Login rate limiting returns HTTP 429 with a generic JSON body that
//      does NOT reveal whether the account exists, keyed per (IP + email)
//      so other accounts keep working.
//   E. Signup rate limiting returns HTTP 429 per IP (verified on the
//      throwaway server so the main dev server's limiter state stays clean
//      for the other suites).
//
// Run: node backend/test/auth-security.test.mjs  (main backend on :4000)
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { requireDemoPassword } from './demoCredentials.mjs';
import { assertIsolation } from './isolation-guard.mjs';

// Seeded demo vendor login — read from the environment, never defaulted
// (see demoCredentials.mjs for why).
const DEMO_PASSWORD = requireDemoPassword('auth-security');

// Batch E: abort before anything runs unless both the test API and the
// disposable database are explicitly configured. No silent fallback.
assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

const j = (r) => r.json();
const req = (base, p, opts = {}) => fetch(`${base}${p}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});

const stamp = Date.now();

// ==================================================================== B + C
console.log('== Public signup cannot mint an admin (normal database) ==');
const evilSignup = await req(BASE, '/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({
    email: `roleprobe.${stamp}@example.com`,
    password: 'password123',
    fullName: 'Role Probe',
    role: 'admin',          // must be ignored
  }),
});
const evilUser = evilSignup.status === 201 ? await evilSignup.json() : { error: await evilSignup.text() };
ok('signup with role:"admin" returns 201', evilSignup.status === 201, JSON.stringify(evilUser).slice(0, 160));
ok('body role is ignored — account is a customer', evilUser.user?.role === 'customer', evilUser.user?.role);

const customerAdmin = await req(BASE, '/api/admin/stats', { token: evilUser.token });
ok('new signup is blocked from admin API (403)', customerAdmin.status === 403, `got ${customerAdmin.status}`);

// ======================================================================== F
// Regression guard: JSON bodies can carry any type. These payloads used to
// throw inside .toLowerCase()/bcrypt and surface as a 500 "Internal server
// error" — a client mistake must be a 400, never a server fault.
console.log('== Malformed auth payloads are rejected, not 500 ==');
for (const [label, endpoint, body] of [
  ['login with a numeric email', '/api/auth/login', { email: 123456, password: 'password123' }],
  ['login with an object password', '/api/auth/login', { email: 'probe@example.com', password: { $ne: null } }],
  ['signup with an array email', '/api/auth/signup', { email: ['x@y.com'], password: 'password123' }],
  ['signup with an object password', '/api/auth/signup', { email: `bad.${stamp}@example.com`, password: { $gt: '' } }],
]) {
  const r = await req(BASE, endpoint, { method: 'POST', body: JSON.stringify(body) });
  ok(`${label} → 400`, r.status === 400, `got ${r.status}`);
}
const normalised = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: `  ROLEPROBE.${stamp}@EXAMPLE.COM `, password: 'password123' }),
});
ok('login normalises email case and whitespace (200)', normalised.status === 200, `got ${normalised.status}`);
const dupSignup = await req(BASE, '/api/auth/signup', {
  method: 'POST',
  body: JSON.stringify({ email: `RoleProbe.${stamp}@Example.com`, password: 'password123' }),
});
ok('duplicate email in different case → 409', dupSignup.status === 409, `got ${dupSignup.status}`);

// ======================================================================== D
console.log('== Login rate limiting (per IP + email, failed attempts only) ==');
const rlEmail = `rl.${stamp}@example.com`;
let saw429 = false; let first429Body = null; let blockedAt = 0;
for (let i = 1; i <= 11; i++) {
  const r = await req(BASE, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: rlEmail, password: 'wrong-password-123' }),
  });
  if (r.status === 429) { saw429 = true; blockedAt = i; first429Body = await r.clone().json(); break; }
}
ok('failed logins are throttled with HTTP 429', saw429, 'no 429 within 11 attempts');
ok('429 arrives after the limit (11th attempt)', blockedAt === 11, `blockedAt=${blockedAt}`);
ok('429 body is generic JSON', typeof first429Body?.error === 'string' && !JSON.stringify(first429Body).includes(rlEmail),
  JSON.stringify(first429Body));
const retryHeader = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: rlEmail, password: 'wrong-password-123' }),
});
ok('429 carries Retry-After', retryHeader.status !== 429 || !!retryHeader.headers.get('retry-after'));

// Un-throttled responses must already be indistinguishable: wrong password
// on an EXISTING account vs ANY attempt on a NON-EXISTING account.
const known401 = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: `roleprobe.${stamp}@example.com`, password: 'totally-wrong' }),
});
const unknown401 = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: `ghost.${stamp}@example.com`, password: 'password123' }),
});
ok('401 bodies identical for existing + wrong password vs unknown account (no leak)',
  known401.status === 401 && unknown401.status === 401 &&
  JSON.stringify(await known401.json()) === JSON.stringify(await unknown401.json()),
  `known=${known401.status} unknown=${unknown401.status}`);

// Exhaust the UNKNOWN-email key too, then compare throttled bodies: a 429
// must not confirm an account exists either.
const ghostEmail = `ghost.${stamp}@example.com`;
let ghostBlocked = null;
for (let i = 1; i <= 11; i++) {
  const r = await req(BASE, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ghostEmail, password: 'password123' }),
  });
  if (r.status === 429) { ghostBlocked = await r.json(); break; }
}
const knownBlocked = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: rlEmail, password: 'password123' }),
});
ok('known-email throttle body == unknown-email throttle body (no account leak)',
  knownBlocked.status === 429 && ghostBlocked !== null &&
  JSON.stringify(await knownBlocked.json()) === JSON.stringify(ghostBlocked),
  `known=${knownBlocked.status} ghost=${ghostBlocked ? 'throttled' : 'not throttled'}`);

// Key isolation: a different account from the same IP still logs in fine
// (successful logins never consume budget anyway).
const otherLogin = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: 'greenleaf@niva.com', password: DEMO_PASSWORD }),
});
ok('other account unaffected by the throttled key (200)', otherLogin.status === 200, `got ${otherLogin.status}`);

// Successful login for a fresh account also works (skipSuccessfulRequests).
const successLogin = await req(BASE, '/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email: `roleprobe.${stamp}@example.com`, password: 'password123' }),
});
ok('successful login not throttled', successLogin.status === 200, `got ${successLogin.status}`);

// ====================================================== A + E (throwaway DB)
console.log('== First-ever signup on an empty database (throwaway server :4101) ==');
const TEST_DB = `niva_auth_test_${stamp}`;
const TEST_PORT = 4101;
const TEST_BASE = `http://127.0.0.1:${TEST_PORT}`;
// Batch E: no development fallback — a missing DATABASE_URL aborts here
// (assertIsolation above), so this can only ever be the disposable test URL.
const localPg = process.env.DATABASE_URL;
const adminUrl = localPg.replace(/\/[^/?]+(\?|$)/, '/postgres$1');
const testUrl = localPg.replace(/\/[^/?]+(\?|$)/, `/${TEST_DB}$1`);

const { default: pg } = await import('pg');

const adminPool = new pg.Pool({ connectionString: adminUrl, connectionTimeoutMillis: 8000 });
const testPool = new pg.Pool({ connectionString: testUrl, connectionTimeoutMillis: 8000 });
let server = null;
const shutdown = async () => {
  if (server && !server.killed) { server.kill(); server = null; }
  try { await adminPool.query(`drop database if exists ${TEST_DB}`); } catch { /* best effort */ }
};

try {
  await adminPool.query(`drop database if exists ${TEST_DB}`);
  await adminPool.query(`create database ${TEST_DB}`);
  // The deployed schema is the migration registry, not schema.sql alone: the
  // runner applies the baseline (0001) and then every later migration, which
  // is where Batch H1's plants.archive_* columns and admin_audit live. Booting
  // a server against the bare baseline would test a schema no build supports.
  const migrated = spawnSync(
    process.execPath,
    [path.resolve(backendDir, '../database/migrations/runner.mjs'), 'apply'],
    { cwd: backendDir, env: { ...process.env, DATABASE_URL: testUrl }, encoding: 'utf8' },
  );
  ok('throwaway database migrations apply', migrated.status === 0,
    (migrated.stdout || migrated.stderr || '').trim().split('\n').slice(-3).join(' | '));
  console.log(`  (created empty database ${TEST_DB} + full migration registry)`);

  server = spawn(process.execPath, ['src/index.js'], {
    cwd: backendDir,
    env: {
      ...process.env,
      // Batch I2a: src/index.js now refuses to boot without an explicit
      // NODE_ENV, so this suite states it instead of relying on the harness
      // exporting it.
      NODE_ENV: 'test',
      DATABASE_URL: testUrl,
      JWT_SECRET: 'niva-test-secret-for-auth-security-suite-only',
      PORT: String(TEST_PORT),
      // Tight, explicit limits so the flood assertion is deterministic and
      // independent of the main dev server's configuration.
      AUTH_SIGNUP_RATE_LIMIT: '5',
      AUTH_LOGIN_RATE_LIMIT: '10',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });

  // Wait for readiness (bounded).
  let ready = false;
  for (let i = 0; i < 40 && !ready; i++) {
    try {
      const r = await fetch(`${TEST_BASE}/health`);
      if (r.ok) ready = true;
    } catch { /* not up yet */ }
    if (!ready) await new Promise((res) => setTimeout(res, 250));
  }
  ok('throwaway test server boots', ready, serverLog.slice(-300));

  if (ready) {
    // --- C: a fresh database has no administrator, and the documented
    // operator script is the only thing that can create one.
    const admins = await testPool.query("select count(*)::int as n from users where role = 'admin'");
    ok('fresh database starts with no admin account', admins.rows[0].n === 0, `admins=${admins.rows[0].n}`);

    const opsEmail = `ops.${stamp}@example.com`;
    const opsPass = 'Operator-Password-123';
    const provision = spawnSync(process.execPath, ['scripts/create-admin.mjs', opsEmail, '--create'], {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: testUrl, ADMIN_PASSWORD: opsPass, NODE_ENV: 'test' },
      encoding: 'utf8',
    });
    ok('operator script provisions an admin', provision.status === 0,
      (provision.stderr || provision.stdout || '').slice(-240));
    const opsLogin = await req(TEST_BASE, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: opsEmail, password: opsPass }),
    });
    const opsBody = opsLogin.status === 200 ? await opsLogin.json() : {};
    ok('provisioned admin can log in', opsLogin.status === 200 && opsBody.user?.role === 'admin',
      `got ${opsLogin.status}`);
    const opsStats = await req(TEST_BASE, '/api/admin/stats', { token: opsBody.token });
    ok('provisioned admin reaches the admin console (200)', opsStats.status === 200, `got ${opsStats.status}`);

    // --- A: the historical exploit — empty users table, first signup.
    const first = await req(TEST_BASE, '/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: `first.${stamp}@example.com`, password: 'password123', fullName: 'First User' }),
    });
    const firstBody = first.status === 201 ? await first.json() : { error: await first.text() };
    ok('first signup on empty DB returns 201', first.status === 201, JSON.stringify(firstBody).slice(0, 160));
    ok('FIRST USER IS NOT ADMIN (customer role)', firstBody.user?.role === 'customer', firstBody.user?.role);

    const firstAdmin = await req(TEST_BASE, '/api/admin/stats', { token: firstBody.token });
    ok('first user cannot access admin API (403)', firstAdmin.status === 403, `got ${firstAdmin.status}`);

    // --- E: per-IP signup throttling (isolated server + isolated limiter,
    // AUTH_SIGNUP_RATE_LIMIT=5 above). The `first` signup earlier in this
    // block already consumed 1 of the 5 slots for 127.0.0.1, so the flood's
    // 5th attempt is the 6th overall signup and must be a 429.
    let signup429 = false; let signupBlockedAt = 0;
    for (let i = 1; i <= 12; i++) {
      const r = await req(TEST_BASE, '/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: `flood.${stamp}.${i}@example.com`, password: 'password123' }),
      });
      if (r.status === 429) { signup429 = true; signupBlockedAt = i; break; }
    }
    ok('signup flood returns HTTP 429', signup429, 'no 429 within 12 attempts');
    ok('429 fires once the per-IP budget (5) is spent', signupBlockedAt === 5,
      `blockedAt=${signupBlockedAt} (expected 5: 1 earlier signup + 4 flood successes)`);
  }
} catch (err) {
  ok('throwaway-database scenario ran', false, String(err?.message || err));
} finally {
  await shutdown().catch(() => {});
  try { await testPool.end(); } catch { /* already closed */ }
  try { await adminPool.end(); } catch { /* already closed */ }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
