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
import 'dotenv/config';

if (process.env.DATABASE_URL) {
  console.log('➡️  DATABASE_URL is set — using that Postgres instance.');
  await import('./src/index.js');
} else {
  process.env.DATABASE_URL ||= 'postgres://niva:niva@localhost:5433/niva';
  if (!process.env.JWT_SECRET) {
    // Dev-only default so `npm start` works with zero configuration.//    For anything real, set JWT_SECRET in backend/.env (openssl rand -hex 32).
    process.env.JWT_SECRET = 'niva-dev-secret-do-not-use-in-production';
    console.log('⚠️  Using development JWT_SECRET — set a real one in server/.env before deploying.');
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
