import pg from 'pg';

// 0014 — Server-side token revocation (additive only).
//
// The API issues stateless JWTs. Before this migration, logout only deleted
// the browser's copy and a changed password did not invalidate tokens that
// were already issued: a stolen token stayed valid until its 7-day expiry.
//
// users.token_version is embedded in each token as `tv`. requireAuth and
// optionalAuth compare it with the current row. Incrementing the column
// (logout-all, password change) therefore invalidates every previously
// issued token for that account without deleting the account or its data.
//
// Existing tokens carry no `tv` claim and are treated as version 0, which is
// the column default — so deploying this does not sign everybody out.
//
// Safe to re-run: ADD COLUMN IF NOT EXISTS, and the verification only reads.
//
// Run: node database/migrations/migrate-token-revocation.mjs
// Needs DATABASE_URL (no silent localhost fallback).

const pool = new pg.Pool({
  connectionString: (process.env.DATABASE_URL || (() => {
    throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.');
  })()),
});

async function main() {
  const { rows: table } = await pool.query(
    `select count(*)::int as n from information_schema.tables
      where table_schema = 'public' and table_name = 'users'`,
  );
  if (!table[0].n) throw new Error('users does not exist — apply 0001_schema_baseline first.');

  console.log('🔐 Adding users.token_version ...');
  await pool.query(
    'alter table users add column if not exists token_version integer not null default 0',
  );

  const { rows: col } = await pool.query(
    `select data_type, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'users' and column_name = 'token_version'`,
  );
  if (!col[0] || col[0].is_nullable !== 'NO' || col[0].data_type !== 'integer') {
    throw new Error(`users.token_version is missing or has the wrong shape: ${JSON.stringify(col[0] || null)}`);
  }

  const { rows: bad } = await pool.query('select count(*)::int as n from users where token_version < 0');
  if (bad[0].n) throw new Error(`${bad[0].n} user(s) have a negative token_version`);

  console.log('✅ token revocation schema ready (users.token_version)');
}

main()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌', err.message);
    process.exit(1);
  });
