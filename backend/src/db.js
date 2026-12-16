import pg from 'pg';

const { Pool } = pg;

// =====================================================================
//  Database connection policy (Batch I2d)
//
//  The pool used to carry nothing but a connection string. That meant:
//    • no connection timeout — an unreachable host or a stuck DNS lookup
//      held the request open until the OS gave up (minutes), not a 503;
//    • no ceiling — a burst opened connections until Postgres refused them
//      at max_connections, which every user experiences as a total outage;
//    • no statement timeout — one runaway query pinned a client forever;
//    • no way to require TLS against a hosted database.
//
//  Every value below is overridable by environment variable, so an operator
//  can tune the pool without a code change. Defaults are deliberately small:
//  this app targets a single-instance deployment.
// =====================================================================

const intEnv = (name, fallback) => {
  const parsed = parseInt(process.env[name], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * DATABASE_SSL:
 *   unset / false → no TLS (loopback, embedded dev database, private network)
 *   true          → TLS with certificate verification
 *   no-verify     → TLS without verification (managed host with a private CA)
 */
export function sslConfig(env = process.env) {
  const mode = String(env.DATABASE_SSL || '').toLowerCase();
  if (mode === 'true') return { rejectUnauthorized: true };
  if (mode === 'no-verify') return { rejectUnauthorized: false };
  return undefined;
}

const STATEMENT_TIMEOUT_MS = intEnv('DATABASE_STATEMENT_TIMEOUT_MS', 15000);

/**
 * Some hosted Postgres services (Neon, verified on both its pooled and direct
 * endpoints) silently ignore the statement_timeout startup parameter, so the
 * server then enforces no limit at all. Setting it with a real SET command once
 * the connection is open works everywhere. The pool only hands a client out
 * after this connect callback runs, so the setting is always in place first.
 * STATEMENT_TIMEOUT_MS comes from intEnv, so it is always a positive integer.
 */
class TimeoutClient extends pg.Client {
  connect(callback) {
    if (typeof callback !== 'function') {
      return super.connect().then(() => this.query(`set statement_timeout = ${STATEMENT_TIMEOUT_MS}`)).then(() => undefined);
    }
    super.connect((err) => {
      if (err) return callback(err);
      this.query(`set statement_timeout = ${STATEMENT_TIMEOUT_MS}`).then(() => callback(), (e) => callback(e));
    });
    return undefined;
  }
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: intEnv('DATABASE_POOL_MAX', 10),
  connectionTimeoutMillis: intEnv('DATABASE_CONNECT_TIMEOUT_MS', 10000),
  idleTimeoutMillis: intEnv('DATABASE_IDLE_TIMEOUT_MS', 30000),
  // Cancelled by the server, so a runaway query cannot pin a client.
  statement_timeout: STATEMENT_TIMEOUT_MS,
  // Client-side backstop for a server that never answers at all.
  query_timeout: intEnv('DATABASE_QUERY_TIMEOUT_MS', 20000),
  application_name: 'niva-api',
  ssl: sslConfig(),
  Client: TimeoutClient,
});

pool.on('error', (err) => {
  // A background/idle client error shouldn't crash the whole server.
  console.error('Unexpected Postgres pool error:', err);
});
