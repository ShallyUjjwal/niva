// Applies database/schema/schema.sql to a Postgres database using plain SQL over pg.
// Executed by dev-db.mjs on first run; also usable standalone:
//   node apply-schema.mjs
import 'dotenv/config';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export async function applySchema(connectionString) {
  const sql = readFileSync(join(here, 'schema.sql'), 'utf8');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = (process.env.DATABASE_URL || (() => { throw new Error('DATABASE_URL is required. Batch I2d removed the silent localhost fallback; see database/README.md.'); })());
  applySchema(url)
    .then(() => { console.log('✅ schema.sql applied'); process.exit(0); })
    .catch((err) => { console.error('❌', err.message); process.exit(1); });
}
