// Database helpers for the browser-test harness.
//
// The harness owns ONE disposable database (`niva_e2e`) and never opens the
// development database except to snapshot table counts (read-only).
//
// Every destructive helper (drop / create / terminate backends) runs through
// validateTestDbUrl() first. The guard is deliberately strict: loopback host,
// the embedded cluster's port, the exact disposable database name, and a
// non-production environment. Anything else aborts before a connection is
// opened, so a mistyped DATABASE_URL cannot drop the development database.
import pg from 'pg';

export const DEV_DB = 'postgres://niva:niva@127.0.0.1:5433/niva';
export const TEST_DB_NAME = 'niva_e2e';
export const TEST_DB_HOST = '127.0.0.1';
export const TEST_DB_PORT = '5433';
export const TEST_DB = `postgres://niva:niva@${TEST_DB_HOST}:${TEST_DB_PORT}/${TEST_DB_NAME}`;

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * Validate a connection string before any destructive operation.
 * Returns { ok, reason } and never throws (tests exercise the failures).
 *
 * Rejected on purpose:
 *   • production NODE_ENV
 *   • any host that is not loopback (a hosted / staging database)
 *   • any port other than the local embedded cluster's 5433
 *   • the development database name `niva`, or any name but `niva_e2e`
 *   • non-postgres protocols, embedded credentials in the hostname, malformed URLs
 */
export function validateTestDbUrl(url, { env = process.env } = {}) {
  if (env.NODE_ENV === 'production') {
    return { ok: false, reason: 'NODE_ENV=production — browser tests never run in production' };
  }
  if (typeof url !== 'string' || !url.trim()) {
    return { ok: false, reason: 'DATABASE_URL is not set' };
  }
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { ok: false, reason: 'DATABASE_URL is not a valid URL' };
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) {
    return { ok: false, reason: `unsupported protocol ${parsed.protocol}` };
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!LOOPBACK.has(host)) {
    return { ok: false, reason: `host ${host} is not loopback — refusing a remote database` };
  }
  const port = parsed.port || '5432';
  if (port !== TEST_DB_PORT) {
    return { ok: false, reason: `port ${port} is not the local test cluster (${TEST_DB_PORT})` };
  }
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (name === 'niva') {
    return { ok: false, reason: 'database "niva" is the protected development database' };
  }
  if (name !== TEST_DB_NAME) {
    return { ok: false, reason: `database must be ${TEST_DB_NAME}, got "${name || 'none'}"` };
  }
  return { ok: true, name, host, port };
}

/** Throwing wrapper used by the provisioning / teardown paths. */
export function assertTestDb(url = process.env.DATABASE_URL) {
  const result = validateTestDbUrl(url);
  if (!result.ok) {
    throw new Error(
      `Refusing to run: ${result.reason}. `
      + 'The browser suite never touches the development or production database.',
    );
  }
}

export async function snapshot(url) {
  const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 });
  await c.connect();
  try {
    const t = await c.query(
      "select table_name from information_schema.tables where table_schema='public' order by table_name",
    );
    const out = {};
    for (const { table_name } of t.rows) {
      const r = await c.query(`select count(*)::int n from "${table_name}"`);
      out[table_name] = r.rows[0].n;
    }
    return out;
  } finally {
    await c.end();
  }
}

export async function resetTestDatabase() {
  assertTestDb(TEST_DB);
  const admin = new pg.Client({
    connectionString: `postgres://niva:niva@${TEST_DB_HOST}:${TEST_DB_PORT}/postgres`,
    connectionTimeoutMillis: 8000,
  });
  await admin.connect();
  try {
    // Terminate leftovers from an interrupted run before dropping. Scoped to
    // the disposable database name; pg_terminate_backend is never called with
    // a pattern, and no other database or process is touched.
    await admin.query(
      `select pg_terminate_backend(pid) from pg_stat_activity
        where datname = $1 and pid <> pg_backend_pid()`,
      [TEST_DB_NAME],
    );
    await admin.query(`drop database if exists ${TEST_DB_NAME}`);
    await admin.query(`create database ${TEST_DB_NAME}`);
  } finally {
    await admin.end();
  }
}
