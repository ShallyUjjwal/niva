#!/usr/bin/env node
// =====================================================================
//  NIVA — zero-setup embedded Postgres launcher (from backend/).
//
//  Starts a private Postgres instance inside backend/.pgdata (no install,
//  no admin rights, no Docker), applies schema.sql on first run, then
//  loads the real app entrypoint (src/index.js).
//
//  If DATABASE_URL is already set (e.g. pointing at a real hosted
//  Postgres), this script is a no-op passthrough and the app uses that
//  database instead.
// =====================================================================
// Batch I3-A — load backend/.env relative to the project, not the shell's cwd.
import { applyDevelopmentSecretFallback } from './src/env.js';

// Batch I2a — this file is the DEVELOPMENT launcher.
//
// It supplies a known JWT secret and, with no DATABASE_URL, creates and starts
// an embedded Postgres in backend/.pgdata. Neither is acceptable in production,
// and `npm start` points here, so a deployed instance that forgot NODE_ENV
// would previously boot with a publicly known signing secret. Refuse outright
// and send the operator to the non-bootstrap entrypoint instead.
if (process.env.NODE_ENV === 'production') {
  console.error(
    'Refusing to start: dev-db.mjs is the development launcher (embedded Postgres, '
    + 'development JWT fallback). Start a production instance with: '
    + 'NODE_ENV=production npm run start:external-db'
  );
  process.exit(1);
}

// An explicit development environment: the embedded database and the fallback
// secret below are only ever used on this branch, and src/index.js requires
// NODE_ENV to be set (it binds loopback for anything that is not production).
process.env.NODE_ENV ||= 'development';

if (process.env.DATABASE_URL) {
  console.log('➡️  DATABASE_URL is set — using that Postgres instance.');
  await import('./src/index.js');
} else {
  process.env.DATABASE_URL ||= 'postgres://niva:niva@localhost:5433/niva';
  // Batch I3-A — zero-configuration development still works, but a missing
  // .env no longer installs the PUBLISHED development secret (anyone could
  // forge tokens with it). A random per-run secret is used instead.
  if (applyDevelopmentSecretFallback(process.env) === 'generated') {
    console.log(
      '⚠️  No JWT_SECRET configured — generated a random one for this run.\n'
      + '   Tokens issued now stop working when this process restarts.\n'
      + '   For a persistent local secret: JWT_SECRET=$(openssl rand -hex 32) in backend/.env'
    );
  }
  const EmbeddedPostgres = (await import('embedded-postgres')).default;

  const pg = new EmbeddedPostgres({
    databaseDir: './.pgdata',
    user: 'niva',
    password: 'niva',
    port: 5433,
    persistent: true,
    // Windows initdb otherwise inherits the OS locale (e.g. WIN1252), which
    // cannot store emoji/₹ — user-generated content would crash the API.
    initdbFlags: ['--encoding=UTF8', '--no-locale'],
  });

  try {
    await pg.initialise();
    console.log('📦 Embedded Postgres initialised (first run).');
  } catch (err) {
    // "already exists" / "not empty" both mean a previous initdb run — fine.
    const msg = String(err?.message);
    if (!msg.includes('already') && !msg.includes('not empty')) throw err;
  }

  await pg.start();
  console.log('📦 Embedded Postgres started on localhost:5433');

  try {
    await pg.createDatabase('niva');
    console.log('📦 Database "niva" created.');
  } catch { /* already exists */ }

  // Apply schema.sql exactly once — detect via the users table.
  const pgClient = (await import('pg')).default;
  const probe = new pgClient.Client({ connectionString: process.env.DATABASE_URL });
  await probe.connect();
  const { rows } = await probe.query(
    `select count(*)::int as n from information_schema.tables
     where table_schema = 'public' and table_name = 'users'`
  );
  await probe.end();
  if (rows[0].n === 0) {
    console.log('📄 Applying schema.sql ...');
    const { applySchema } = await import('../database/schema/apply-schema.mjs');
    await applySchema(process.env.DATABASE_URL);
  }

  process.on('SIGINT', () => { pg.stop().then(() => process.exit(0)); });
  process.on('SIGTERM', () => { pg.stop().then(() => process.exit(0)); });

  await import('./src/index.js');
}
