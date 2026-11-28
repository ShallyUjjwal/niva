// =====================================================================
// Batch E — test isolation guard.
//
// Every suite in this battery must talk to a DISPOSABLE database and to a
// test-owned API instance. This module refuses to let a suite start
// otherwise: if DATABASE_URL or API_BASE is missing, or points at the
// development database (`niva`), at the unrelated instance on port 5432, or
// at the development API on port 4000, the process exits non-zero before a
// single query or request is made.
//
// It is imported by every API/database suite AND runnable on its own:
//
//     node test/isolation-guard.mjs          # requires both checks
//
// so the harness can assert the same rules immediately before each suite.
// =====================================================================

const REQUIRED_API_PORT = '4300';
const REQUIRED_PG_PORT = '5433';
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost']);
const TEST_DB_RE = /^niva_test_[A-Za-z0-9_]+$/;

function fail(message) {
  console.error(`\n✗ ISOLATION GUARD: ${message}`);
  console.error('  Refusing to run against a non-disposable target. Nothing was executed.');
  process.exit(1);
}

/**
 * @param {{ api?: boolean, db?: boolean }} opts
 *   api — this suite makes HTTP calls (requires API_BASE)
 *   db  — this suite touches PostgreSQL directly (requires DATABASE_URL)
 */
export function assertIsolation({ api = false, db = false } = {}) {
  const databaseUrl = process.env.DATABASE_URL;
  const apiBase = process.env.API_BASE;

  if (db && !databaseUrl) {
    fail('DATABASE_URL is not set. Test suites fail closed — they never fall back to the development database.');
  }
  if (api && !apiBase) {
    fail('API_BASE is not set. Test suites fail closed — they never fall back to the development API on :4000.');
  }

  if (databaseUrl) {
    let u;
    try {
      u = new URL(databaseUrl);
    } catch {
      fail('DATABASE_URL is not a parseable connection string.');
    }
    if (!['postgres:', 'postgresql:'].includes(u.protocol)) {
      fail(`DATABASE_URL must be a postgres connection string (got "${u.protocol}").`);
    }
    if (!ALLOWED_HOSTS.has(u.hostname)) {
      fail(`DATABASE_URL host must be 127.0.0.1 or localhost (got "${u.hostname}").`);
    }
    if (u.port !== REQUIRED_PG_PORT) {
      fail(`DATABASE_URL port must be ${REQUIRED_PG_PORT} — port 5432 is a different, unrelated PostgreSQL instance (got "${u.port || 'default 5432'}").`);
    }
    const dbName = decodeURIComponent(u.pathname.replace(/^\//, ''));
    if (dbName === 'niva') {
      fail('DATABASE_URL targets the development database "niva". A disposable niva_test_* database is required.');
    }
    if (!TEST_DB_RE.test(dbName)) {
      fail(`DATABASE_URL database must be named niva_test_<run id> (got "${dbName || '<none>'}").`);
    }
  }

  if (apiBase) {
    let u;
    try {
      u = new URL(apiBase);
    } catch {
      fail('API_BASE is not a parseable URL.');
    }
    if (u.protocol !== 'http:') {
      fail(`API_BASE must be http (got "${u.protocol}//").`);
    }
    if (u.port === '4000') {
      fail('API_BASE points at the development API on port 4000. The test API runs on port 4300.');
    }
    if (!ALLOWED_HOSTS.has(u.hostname)) {
      fail(`API_BASE host must be 127.0.0.1 or localhost (got "${u.hostname}").`);
    }
    if (u.port !== REQUIRED_API_PORT) {
      fail(`API_BASE port must be ${REQUIRED_API_PORT} (got "${u.port || '<none>'}").`);
    }
    if (u.pathname && u.pathname !== '/') {
      fail('API_BASE must not carry a path.');
    }
  }
}

export default assertIsolation;

// `node test/isolation-guard.mjs` — the harness's pre-suite assertion.
const invokedDirectly = process.argv[1] && process.argv[1].endsWith('isolation-guard.mjs');
if (invokedDirectly) {
  assertIsolation({ api: true, db: true });
  console.log('✓ isolation guard: DATABASE_URL and API_BASE both point at disposable test targets');
}
