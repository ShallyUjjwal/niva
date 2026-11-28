// Drops the disposable database and proves the development database is
// unchanged (table counts) after the browser suite.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DEV_DB, TEST_DB_NAME, snapshot } from './lib/db.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const beforeFile = path.join(ROOT, 'e2e', '.tmp', 'dev-before.json');

export default async function globalTeardown() {
  // Browser-test images live in e2e/.tmp/uploads; remove them so a run leaves
  // no artifacts behind. User images in backend/uploads are never touched.
  fs.rmSync(path.join(ROOT, 'e2e', '.tmp', 'uploads'), { recursive: true, force: true });

  const before = fs.existsSync(beforeFile)
    ? JSON.parse(fs.readFileSync(beforeFile, 'utf8'))
    : null;

  const admin = new pg.Client({
    connectionString: 'postgres://niva:niva@127.0.0.1:5433/postgres',
    connectionTimeoutMillis: 8000,
  });
  await admin.connect();
  try {
    await admin.query(
      `select pg_terminate_backend(pid) from pg_stat_activity
        where datname = $1 and pid <> pg_backend_pid()`,
      [TEST_DB_NAME],
    );
    await admin.query(`drop database if exists ${TEST_DB_NAME}`);
    console.log(`[e2e] dropped ${TEST_DB_NAME}`);
  } finally {
    await admin.end();
  }

  if (before) {
    const after = await snapshot(DEV_DB);
    const same = JSON.stringify(before) === JSON.stringify(after);
    if (!same) {
      const changed = Object.keys({ ...before, ...after })
        .filter((k) => before[k] !== after[k])
        .map((k) => `${k}: ${before[k]} -> ${after[k]}`);
      throw new Error(`Development database changed during the browser run: ${changed.join(', ')}`);
    }
    console.log('[e2e] development database unchanged (table counts)');
  }
}
