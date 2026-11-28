#!/usr/bin/env node
// Windows-capable isolated runner for mock payments and payment/order
// regressions. It provisions a disposable embedded Postgres cluster under
// the OS temp directory and runs the same guarded test files as the Bash
// harness. It never reuses backend/.pgdata or the user's development DB.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RUN_ID = `${Date.now()}_${randomBytes(4).toString('hex')}`;
const TEST_DB = `niva_test_${RUN_ID}`;
const PG_PORT = 5433;
const API_PORT = 4300;
const ADMIN_URL = `postgres://niva:niva@127.0.0.1:${PG_PORT}/postgres`;
const DATABASE_URL = `postgres://niva:niva@127.0.0.1:${PG_PORT}/${TEST_DB}`;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const REPORT_DIR = await mkdtemp(join(tmpdir(), `niva-payment-test-${RUN_ID}-`));
const tempRoot = resolve(tmpdir());
if (!isAbsolute(REPORT_DIR) || !REPORT_DIR.startsWith(`${tempRoot}${sep}`)
  || !dirname(REPORT_DIR).startsWith(tempRoot)) {
  throw new Error('Refusing to use a test report path outside the OS temp directory.');
}

const env = {
  ...process.env,
  DATABASE_URL,
  API_BASE,
  PORT: String(API_PORT),
  HOST: '127.0.0.1',
  NODE_ENV: 'test',
  PAYMENTS_LIVE: 'false',
  PAYMENTS_DEMO_MODE: 'false',
  PAYMENT_PROVIDER: 'razorpay',
  RAZORPAY_KEY_ID: 'rzp_test_niva_isolated',
  RAZORPAY_KEY_SECRET: randomBytes(24).toString('hex'),
  RAZORPAY_WEBHOOK_SECRET: randomBytes(24).toString('hex'),
  APP_PUBLIC_URL: API_BASE,
  AUTH_SIGNUP_RATE_LIMIT: '400',
  JWT_SECRET: randomBytes(32).toString('hex'),
  DEMO_ACCOUNT_PASSWORD: randomBytes(18).toString('base64url'),
  ADMIN_EMAIL: 'niva-test-admin@example.com',
  ADMIN_PASSWORD: randomBytes(18).toString('base64url'),
  EMAIL_PROVIDER: 'file',
  EMAIL_TEST_OUTBOX: join(REPORT_DIR, 'email-outbox.jsonl'),
  REQUIRE_EMAIL_VERIFICATION: 'false',
};
for (const key of ['PAYMENT_API_BASE', 'RAZORPAY_ACCOUNT_ID']) delete env[key];

const outcomes = [];
let databaseStarted = false;
let server = null;
let embedded = null;

function log(message) { console.log(`\n${message}`); }

async function assertPortFree(port) {
  await new Promise((resolvePromise, reject) => {
    const probe = createServer();
    probe.once('error', (err) => reject(new Error(`Required isolated test port ${port} is unavailable (${err.code}).`)));
    probe.listen(port, '127.0.0.1', () => probe.close((err) => err ? reject(err) : resolvePromise()));
  });
}

function run(command, args, { env: childEnv = env, cwd = BACKEND, label = command } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, env: childEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    child.stdout.on('data', (chunk) => stdout.push(chunk));
    child.stderr.on('data', (chunk) => stderr.push(chunk));
    child.once('error', reject);
    child.once('close', (code, signal) => resolvePromise({
      code: code ?? 1,
      signal,
      stdout: Buffer.concat(stdout).toString('utf8'),
      stderr: Buffer.concat(stderr).toString('utf8'),
      label,
    }));
  });
}

async function runChecked(command, args, options = {}) {
  const result = await run(command, args, options);
  if (result.code !== 0) {
    throw new Error(`${options.label || command} failed (exit ${result.code}).\n${result.stdout}\n${result.stderr}`);
  }
  return result;
}

async function waitForApi(child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(1000) });
      if (response.status === 200) return;
    } catch { /* API is still starting. */ }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 500));
  }
  throw new Error(`Test API did not become healthy.\n${child.output || ''}`);
}

async function startApi() {
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: BACKEND, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.output = '';
  child.stdout.on('data', (chunk) => { child.output += chunk.toString('utf8'); });
  child.stderr.on('data', (chunk) => { child.output += chunk.toString('utf8'); });
  server = child;
  await waitForApi(child);
}

async function stopApi() {
  if (!server) return;
  const active = server;
  server = null;
  if (active.exitCode === null) {
    active.kill();
    await Promise.race([once(active, 'exit'), new Promise((resolvePromise) => setTimeout(resolvePromise, 5000))]);
    if (active.exitCode === null) active.kill('SIGKILL');
  }
}

async function createTestDatabase() {
  const client = new pg.Client({ connectionString: ADMIN_URL, connectionTimeoutMillis: 8000 });
  await client.connect();
  try {
    const exists = await client.query('select 1 from pg_database where datname = $1', [TEST_DB]);
    if (exists.rowCount) throw new Error(`Disposable database ${TEST_DB} already exists; refusing to reuse it.`);
    await client.query(`create database ${TEST_DB}`);
    databaseStarted = true;
  } finally {
    await client.end();
  }
}

async function dropTestDatabase() {
  if (!databaseStarted) return;
  if (!/^niva_test_[A-Za-z0-9_]+$/.test(TEST_DB)) throw new Error('Unsafe disposable database name; refusing cleanup.');
  const client = new pg.Client({ connectionString: ADMIN_URL, connectionTimeoutMillis: 8000 });
  await client.connect();
  try {
    await client.query(`drop database if exists ${TEST_DB}`);
    databaseStarted = false;
  } finally {
    await client.end();
  }
}

async function provisionDatabase() {
  log('Provisioning schema, migrations, catalog, and fixtures in disposable database');
  await runChecked(process.execPath, [
    '../database/migrations/runner.mjs', 'apply', '--through=0001_schema_baseline', `--url=${DATABASE_URL}`,
  ], { label: 'schema baseline' });
  const seedEnv = { ...env, NODE_ENV: 'development', ENABLE_DEMO_ACCOUNTS: 'true' };
  await runChecked(process.execPath, ['../database/seeds/seed.mjs'], { env: seedEnv, label: 'base seed' });
  await runChecked(process.execPath, ['../database/migrations/runner.mjs', 'apply', `--url=${DATABASE_URL}`], { label: 'database migrations' });
  await runChecked(process.execPath, ['../database/seeds/seed-seeds-pots.mjs'], { label: 'seeds and pots catalog seed' });

  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const scarce = await client.query(`
      select p.id, p.slug, p.quantity
        from plants p join vendors v on v.id = p.vendor_id
       where v.verification_status = 'approved' and p.quantity > 12
         and (select count(*) from plants x where x.slug = p.slug) = 1
       order by p.quantity asc limit 1`);
    if (scarce.rows[0]) {
      await client.query('update plants set quantity = 5, availability = $1 where id = $2', ['low_stock', scarce.rows[0].id]);
    }

    const vendors = await client.query('select id, slug from vendors where verification_status = $1 order by slug limit 2', ['approved']);
    if (vendors.rows.length < 2) throw new Error('Fixture provisioning requires two approved vendors.');
    const prices = [701, 902];
    const quantities = [11, 7];
    for (let i = 0; i < vendors.rows.length; i += 1) {
      await client.query(
        `insert into plants (vendor_id, name, slug, description, price, quantity, availability, rating, reviews_count, attributes)
         values ($1,$2,$3,$4,$5,$6,$7,4.5,3,$8)
         on conflict (vendor_id, slug) do update
           set price = excluded.price, quantity = excluded.quantity, availability = excluded.availability`,
        [vendors.rows[i].id, `Shared Calathea (${vendors.rows[i].slug})`, 'shared-calathea',
          'Fixture: duplicate slug for the catalog identity regression.', prices[i], quantities[i],
          quantities[i] <= 5 ? 'low_stock' : 'in_stock', JSON.stringify({})],
      );
    }
    const listing = await client.query(`
      select count(*)::int as n from plants p join vendors v on v.id = p.vendor_id
       where p.quantity >= 5 and v.verification_status = 'approved'
         and (select count(*) from plants x where x.slug = p.slug) = 1`);
    const locations = await client.query('select count(*)::int as n from societies');
    if (!listing.rows[0].n || !locations.rows[0].n) throw new Error('Fixture verification failed (plant listings or societies missing).');
    console.log(`  disposable DB ready: ${listing.rows[0].n} unique in-stock listings; ${locations.rows[0].n} societies`);
  } finally {
    await client.end();
  }
}

async function runSuite(name, testArgs, { mock = false } = {}) {
  const guard = await run(process.execPath, ['test/isolation-guard.mjs'], { label: `${name} isolation guard` });
  if (guard.code !== 0) throw new Error(`${name} isolation guard failed.\n${guard.stdout}\n${guard.stderr}`);
  const suiteEnv = { ...env };
  if (mock) {
    suiteEnv.PAYMENT_PROVIDER = 'mock';
    suiteEnv.PAYMENTS_LIVE = 'false';
    suiteEnv.PAYMENTS_DEMO_MODE = 'true';
    delete suiteEnv.RAZORPAY_KEY_ID;
    delete suiteEnv.RAZORPAY_KEY_SECRET;
    delete suiteEnv.RAZORPAY_WEBHOOK_SECRET;
  }
  const result = await run(process.execPath, testArgs, { env: suiteEnv, label: name });
  const logPath = join(REPORT_DIR, `${name}.log`);
  await writeFile(logPath, `${result.stdout}\n${result.stderr}`, 'utf8');
  const custom = [...result.stdout.matchAll(/(?:RESULT:\s*)?(\d+) passed, (\d+) failed/g)];
  const tapTests = result.stdout.match(/^# tests (\d+)$/m);
  const tapPass = result.stdout.match(/^# pass (\d+)$/m);
  const tapFail = result.stdout.match(/^# fail (\d+)$/m);
  const tapSkip = result.stdout.match(/^# (?:skipped|todo) (\d+)$/gm);
  const passed = custom.reduce((sum, match) => sum + Number(match[1]), 0) + Number(tapPass?.[1] || 0);
  const failed = custom.reduce((sum, match) => sum + Number(match[2]), 0) + Number(tapFail?.[1] || 0);
  const skipped = tapSkip?.reduce((sum, row) => sum + Number(row.match(/\d+/)?.[0] || 0), 0) || 0;
  const countKnown = custom.length > 0 || Boolean(tapTests);
  outcomes.push({ name, exitCode: result.code, passed, failed, skipped, countKnown, logPath });
  console.log(`  ${result.code === 0 ? 'PASS' : 'FAIL'} ${name}: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  if (result.code !== 0) console.error(`${result.stdout}\n${result.stderr}`);
}

try {
  await assertPortFree(PG_PORT);
  await assertPortFree(API_PORT);
  console.log(`Isolated payment regression run ${RUN_ID}`);
  console.log(`  PostgreSQL: 127.0.0.1:${PG_PORT}; database: ${TEST_DB}`);
  console.log(`  API: ${API_BASE}`);
  console.log('  User development database files are not used.');

  embedded = new EmbeddedPostgres({
    databaseDir: join(REPORT_DIR, 'postgres-data'),
    user: 'niva',
    password: 'niva',
    port: PG_PORT,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--no-locale'],
    onLog: (message) => console.log(`  [postgres] ${message}`),
    onError: (message) => console.error(`  [postgres] ${message}`),
  });
  await embedded.initialise();
  await embedded.start();
  await createTestDatabase();
  await provisionDatabase();

  log('Running existing payment, checkout, finance, COD, webhook, and order regression tests');
  await startApi();
  const realConfigSuites = [
    ['mock-payment-provider', ['--test', 'test/mock-payment-provider.test.mjs']],
    ['checkout-integrity-cod', ['test/checkout-integrity.test.mjs']],
    ['order-totals', ['test/order-totals.test.mjs']],
    ['commerce-finance-cod', ['test/commerce-finance.test.mjs']],
    ['payment-webhook-razorpay', ['test/payment-webhook.test.mjs']],
    ['orders-api', ['test/orders-api.test.mjs']],
  ];
  for (const [name, args] of realConfigSuites) await runSuite(name, args);

  await stopApi();
  log('Restarting isolated API with mock provider and no Razorpay credentials');
  await startApiWithMock();
  await runSuite('mock-payment-api', ['test/mock-payment-api.test.mjs'], { mock: true });
} catch (error) {
  console.error(`\nISOLATED RUN BLOCKED: ${error.message}`);
  process.exitCode = 1;
} finally {
  await stopApi();
  if (databaseStarted) {
    try { await dropTestDatabase(); }
    catch (error) { console.error(`Failed to drop only disposable DB ${TEST_DB}: ${error.message}`); process.exitCode = 1; }
  }
  if (embedded) {
    try { await embedded.stop(); }
    catch (error) { console.error(`Failed to stop temporary Postgres: ${error.message}`); process.exitCode = 1; }
  }
  // REPORT_DIR is a freshly created, uniquely named child of the OS temp
  // directory. Validate it again before recursive cleanup.
  const resolvedReport = resolve(REPORT_DIR);
  if (resolvedReport.startsWith(`${tempRoot}${sep}`) && resolvedReport.includes(`niva-payment-test-${RUN_ID}-`)) {
    await rm(resolvedReport, { recursive: true, force: true });
  } else {
    console.error(`Refusing unsafe temporary cleanup target: ${resolvedReport}`);
    process.exitCode = 1;
  }
  const total = outcomes.reduce((sum, row) => ({
    passed: sum.passed + row.passed,
    failed: sum.failed + row.failed,
    skipped: sum.skipped + row.skipped,
    known: sum.known && row.countKnown,
  }), { passed: 0, failed: 0, skipped: 0, known: true });
  console.log(`\nTEST TOTALS: ${outcomes.length} suites; ${total.passed} passed, ${total.failed} failed, ${total.skipped} skipped${total.known ? '' : ' (one or more suite assertion counts unavailable)'}`);
}

async function startApiWithMock() {
  env.PAYMENT_PROVIDER = 'mock';
  env.PAYMENTS_LIVE = 'false';
  env.PAYMENTS_DEMO_MODE = 'true';
  delete env.RAZORPAY_KEY_ID;
  delete env.RAZORPAY_KEY_SECRET;
  delete env.RAZORPAY_WEBHOOK_SECRET;
  await startApi();
}
