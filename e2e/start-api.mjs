#!/usr/bin/env node
// Provisions a disposable database and starts the NIVA API for the browser
// suite, then keeps running (Playwright owns this process via webServer).
//
// Safety: the connection string is guarded to `niva_e2e`; the development
// database is snapshotted read-only only, and migrations/seeds run against the
// disposable database alone.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TEST_DB, assertTestDb, resetTestDatabase, snapshot, DEV_DB } from './lib/db.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND = path.join(ROOT, 'backend');
const TMP = path.join(ROOT, 'e2e', '.tmp');
fs.mkdirSync(TMP, { recursive: true });

// Browser tests never write into the developer's backend/uploads: generated
// designs and reference photos go to a throwaway directory that teardown
// removes. It is inside e2e/.tmp (git-ignored), and the storage adapter is
// pointed at it for this process only.
const E2E_UPLOAD_DIR = path.join(TMP, 'uploads');
fs.rmSync(E2E_UPLOAD_DIR, { recursive: true, force: true });
fs.mkdirSync(E2E_UPLOAD_DIR, { recursive: true });
process.env.UPLOAD_DIR = E2E_UPLOAD_DIR;

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'e2e-admin@niva.test';
const ADMIN_PASSWORD = randomBytes(12).toString('base64url');
// Demo accounts are optional in this suite; the seed refuses to invent a
// password, so supply a throwaway one when they are enabled.
const DEMO_ACCOUNT_PASSWORD = randomBytes(12).toString('base64url');

process.env.DATABASE_URL = TEST_DB;
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.E2E_API_PORT || '4311';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ALLOWED_ORIGIN = process.env.E2E_WEB_ORIGIN || 'http://127.0.0.1:4310';
process.env.GARDEN_AI_MOCK = 'true';
process.env.AUTH_SIGNUP_RATE_LIMIT = '400';
process.env.ENABLE_DEMO_ACCOUNTS = 'true';

assertTestDb(process.env.DATABASE_URL);

const provisionEnv = {
  ...process.env,
  DATABASE_URL: TEST_DB,
  NODE_ENV: 'development',
  ENABLE_DEMO_ACCOUNTS: 'true',
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  DEMO_ACCOUNT_PASSWORD,
};

function run(args, label, extraEnv = {}) {
  const res = spawnSync(process.execPath, args, {
    cwd: BACKEND,
    env: { ...provisionEnv, ...extraEnv },
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    throw new Error(`Provisioning failed: ${label} (exit ${res.status})`);
  }
}

console.log('[e2e] snapshotting the development database (read-only)');
const devBefore = await snapshot(DEV_DB);
fs.writeFileSync(path.join(TMP, 'dev-before.json'), JSON.stringify(devBefore, null, 2) + '\n');

console.log('[e2e] creating disposable database', TEST_DB);
await resetTestDatabase();

run(
  [path.join(ROOT, 'database/migrations/runner.mjs'), 'apply', '--through=0001_schema_baseline', `--url=${TEST_DB}`],
  'schema baseline',
);
run([path.join(ROOT, 'database/seeds/seed.mjs')], 'base seed');
run([path.join(ROOT, 'database/migrations/runner.mjs'), 'apply', `--url=${TEST_DB}`], 'migrations');
run([path.join(ROOT, 'database/seeds/seed-seeds-pots.mjs')], 'seeds/pots seed');

fs.writeFileSync(
  path.join(TMP, 'credentials.json'),
  JSON.stringify({ adminEmail: ADMIN_EMAIL, adminPassword: ADMIN_PASSWORD, demoPassword: DEMO_ACCOUNT_PASSWORD }, null, 2) + '\n',
);

console.log('[e2e] starting API on port', process.env.PORT);
// A Windows absolute path is not a valid ESM specifier; convert to file://.
await import(pathToFileURL(path.join(BACKEND, 'src/index.js')).href);
