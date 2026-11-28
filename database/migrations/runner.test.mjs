#!/usr/bin/env node
// =====================================================================
//  NIVA — migration runner self-test (Phase 5 evidence)
// =====================================================================
//  Provisions a DISPOSABLE PostgreSQL cluster in the OS temp directory on a
//  free port, applies the real registry to it, and asserts every guarantee
//  the runner claims. It never connects to:
//      • the embedded development database (localhost:5433, backend/.pgdata)
//      • any other project database
//      • anything remote
//
//  Usage (from backend/):   npm run db:migrate:test
//        from the root:     node database/migrations/runner.test.mjs
//  Env: NIVA_TEST_PG_BIN=<dir with initdb/pg_ctl> to override binary discovery.
//
//  Checks (Phase 5):
//    1  fresh install succeeds and records every migration
//    2  re-running changes nothing (no duplicated tables/categories/ledger rows)
//    3  migration order is the registry order
//    4  status/verify report correctly
//    5  checksum mismatch is refused
//    6  a failed SQL migration rolls back and is NOT recorded
//    7  a failed script migration is NOT recorded
//    8  Plants / Seeds / Pots categories all exist, exactly once
//    9  foreign keys, indexes and enums exist
//   10  verification passes on the fully migrated database
//   11  an unledgered existing database is refused (no automatic migration)
//   12  baseline adoption works and is then verifiable
//   13  a tampered ledger row is caught by verify
//   14  seeding a fresh database works, twice, without duplicates
// =====================================================================

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { MIGRATIONS } from './registry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const RUNNER = path.join(HERE, 'runner.mjs');
// Derived from the registry, not hardcoded: adding a migration must not break
// the runner's own test with stale counts.
const MIGRATION_COUNT = MIGRATIONS.length;
const EXPECTED_IDS = MIGRATIONS.map((migration) => migration.id);

// ---------------------------------------------------------------- reporting
const results = [];
let stepNo = 0;
function step(title) { stepNo++; process.stdout.write(`\n[${String(stepNo).padStart(2, '0')}] ${title}\n`); }
function check(label, ok, detail = '') {
  results.push({ label, ok });
  process.stdout.write(`     ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}\n`);
  return ok;
}
function fatal(message) {
  process.stdout.write(`\nFATAL: ${message}\n`);
  finish(1);
}

// ------------------------------------------------------------- pg binaries
function findPgBin() {
  if (process.env.NIVA_TEST_PG_BIN) return process.env.NIVA_TEST_PG_BIN;
  const base = path.join(ROOT, 'node_modules', '@embedded-postgres');
  if (existsSync(base)) {
    for (const pkg of readdirSync(base)) {
      const bin = path.join(base, pkg, 'native', 'bin');
      if (existsSync(path.join(bin, process.platform === 'win32' ? 'initdb.exe' : 'initdb'))) return bin;
    }
  }
  return null; // fall back to PATH
}
const PG_BIN = findPgBin();
const exe = (name) => (PG_BIN ? path.join(PG_BIN, process.platform === 'win32' ? `${name}.exe` : name) : name);

function sh(cmd, args, opts = {}) {
  const out = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (out.error) throw new Error(`${cmd}: ${out.error.message}`);
  return out;
}

// ------------------------------------------------------------- free port
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// ------------------------------------------------------------- runner CLI
function runRunner(url, args, extraEnv = {}) {
  const out = spawnSync(process.execPath, [RUNNER, ...args, `--url=${url}`], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: url, ...extraEnv },
  });
  return { code: out.status, stdout: out.stdout ?? '', stderr: out.stderr ?? '' };
}

function runScript(relPath, url, extraEnv = {}, { cwd = path.join(ROOT, 'backend') } = {}) {
  const abs = path.join(ROOT, relPath);
  if (!existsSync(abs)) throw new Error(`seed script not found: ${abs}`);
  // Batch E: the flag-gating scenarios below assert what happens when NO
  // credential/flag variables are present. A developer shell (or the isolated
  // test harness) that exports ADMIN_*/DEMO_* must not leak into these child
  // processes and turn "flag off" into "accounts created".
  const env = { ...process.env, DATABASE_URL: url, ...extraEnv };
  for (const key of ['ENABLE_DEMO_ACCOUNTS', 'DEMO_ACCOUNT_PASSWORD', 'ADMIN_EMAIL', 'ADMIN_PASSWORD']) {
    if (!(key in extraEnv)) delete env[key];
  }
  const out = spawnSync(process.execPath, [abs], {
    cwd,
    encoding: 'utf8',
    env,
  });
  const tail = (out.stderr ?? '').trim().split('\n').filter(Boolean).slice(-3).join(' | ');
  return { code: out.status, stdout: out.stdout ?? '', stderr: out.stderr ?? '', tail };
}

async function sql(url, text, params = []) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const res = await client.query(text, params);
    return res.rows;
  } finally {
    await client.end();
  }
}

function count(rows) { return Number(rows[0].n); }

// =====================================================================  main
const scratch = mkdtempSync(path.join(tmpdir(), 'niva-batchc-'));
const workDir = path.join(scratch, 'work');
mkdirSync(workDir);
let clusterStarted = false;
let port;

async function main() {
  if (!PG_BIN) {
    process.stdout.write('! @embedded-postgres binaries not found — relying on PATH for initdb/pg_ctl\n');
  } else {
    process.stdout.write(`scratch binaries: ${PG_BIN}\n`);
  }
  process.stdout.write(`scratch dir:      ${scratch}\n`);

  port = await freePort();
  const dataDir = path.join(scratch, 'pgdata');
  const sockDir = scratch;

  step('Provision a disposable PostgreSQL cluster (separate data dir, free port)');
  const initdb = sh(exe('initdb'), [
    '-D', dataDir, '-U', 'niva', '-E', 'UTF8', '--no-locale', '--auth=trust', '--auth-local=trust',
  ], { cwd: scratch });
  check('initdb succeeded', initdb.status === 0, (initdb.stderr || '').split('\n').filter(Boolean).slice(-1)[0] ?? '');

  // stdio MUST be ignored: pg_ctl hands its stdout/stderr handles to the
  // postmaster, which keeps them open for the cluster's lifetime — captured
  // pipes would then block spawnSync forever (postgres is ready, we never see it).
  const pgLog = path.join(scratch, 'postgres.log');
  const start = sh(exe('pg_ctl'), [
    '-D', dataDir, '-w', '-l', pgLog,
    '-o', `-p ${port} -k "${sockDir}" -c listen_addresses=127.0.0.1 -c fsync=off -c full_page_writes=off`,
    'start',
  ], { cwd: scratch, stdio: 'ignore' });
  const logTail = existsSync(pgLog)
    ? readFileSync(pgLog, 'utf8').trim().split('\n').slice(-3).join(' | ')
    : '';
  check(`postgres started on 127.0.0.1:${port}`, start.status === 0, start.status === 0 ? '' : logTail);
  if (start.status !== 0) return finish(1);
  clusterStarted = true;

  const adminUrl = `postgres://niva@127.0.0.1:${port}/postgres`;
  const url = (db) => `postgres://niva@127.0.0.1:${port}/${db}`;
  for (const db of ['niva_fresh', 'niva_drift', 'niva_fail', 'niva_seedcheck']) {
    await sql(adminUrl, `create database ${db}`);
  }
  const fresh = url('niva_fresh');
  const drift = url('niva_drift');
  const fail = url('niva_fail');
  const seedcheck = url('niva_seedcheck');
  process.stdout.write('databases: niva_fresh, niva_drift, niva_fail, niva_seedcheck\n');

  // -------------------------------------------------------------- 1 apply
  step('Fresh database: apply the full registry');
  const dry = runRunner(fresh, ['apply', '--dry-run']);
  check('dry run reports the plan and writes nothing', dry.code === 0 && dry.stdout.includes(`${MIGRATION_COUNT} migration(s) pending`), dry.stdout.trim().split('\n').slice(-1)[0]);
  const t0 = Date.now();
  const a1 = runRunner(fresh, ['apply']);
  check('apply exits 0', a1.code === 0, a1.stderr.trim().split('\n').filter(Boolean).slice(-1)[0]);
  check(`all ${MIGRATION_COUNT} migrations applied`,
    a1.stdout.includes(`Done — ${MIGRATION_COUNT} applied`) || a1.stdout.includes(`— ${MIGRATION_COUNT} applied,`),
    a1.stdout.trim().split('\n').slice(-1)[0]);
  const ledger1 = await sql(fresh, 'select migration_id from schema_migrations order by migration_id');
  check(`ledger holds ${MIGRATION_COUNT} rows`, ledger1.length === MIGRATION_COUNT, `got ${ledger1.length}`);
  const order = ledger1.map((r) => r.migration_id);
  const expectedOrder = EXPECTED_IDS;
  check('execution order matches the registry', JSON.stringify(order) === JSON.stringify(expectedOrder), order.join(','));
  process.stdout.write(`     (apply took ${((Date.now() - t0) / 1000).toFixed(1)}s)\n`);

  // ------------------------------------------------------------ 2 re-run
  step('Re-running the runner changes nothing');
  const tablesBefore = await sql(fresh, "select count(*)::int n from information_schema.tables where table_schema='public'");
  const catsBefore = await sql(fresh, 'select count(*)::int n from categories');
  const a2 = runRunner(fresh, ['apply']);
  const tablesAfter = await sql(fresh, "select count(*)::int n from information_schema.tables where table_schema='public'");
  const catsAfter = await sql(fresh, 'select count(*)::int n from categories');
  const ledger2 = await sql(fresh, 'select count(*)::int n from schema_migrations');
  check('second run exits 0', a2.code === 0);
  check('nothing applied twice', a2.stdout.includes(`0 applied, ${MIGRATION_COUNT} already applied`), a2.stdout.trim().split('\n').slice(-1)[0]);
  check('table count unchanged', count(tablesBefore) === count(tablesAfter), `${count(tablesBefore)} → ${count(tablesAfter)}`);
  check('category rows unchanged', count(catsBefore) === count(catsAfter), `${count(catsBefore)} → ${count(catsAfter)}`);
  check(`ledger still has ${MIGRATION_COUNT} rows`, count(ledger2) === MIGRATION_COUNT, `got ${count(ledger2)}`);

  // ------------------------------------------------------------ 3 status
  step('Read-only status');
  const st = runRunner(fresh, ['status']);
  check(`status exits 0 and shows ${MIGRATION_COUNT} applied`,
    st.code === 0 && st.stdout.includes(`${MIGRATION_COUNT} applied · 0 pending · 0 drifted`),
    st.stdout.trim().split('\n').slice(-1)[0]);

  // ------------------------------------------------------------ 4 verify
  step('Schema verification on the migrated database');
  const vf = runRunner(fresh, ['verify']);
  check('verify exits 0', vf.code === 0, vf.stdout.trim().split('\n').slice(-1)[0]);
  check('no failed checks', /0 failed/.test(vf.stdout), (vf.stdout.match(/· \d+ failed/) ?? [''])[0]);
  check('expected warnings only for optional PostGIS', /1 warning\(s\)/.test(vf.stdout), (vf.stdout.match(/\d+ warning\(s\)/) ?? [''])[0]);

  // ------------------------------------------------------------ 5 categories
  step('Plants / Seeds / Pots taxonomy on a fresh database');
  const cats = await sql(fresh, 'select slug from categories');
  const slugs = cats.map((r) => r.slug);
  const required = ['indoor-plants', 'outdoor-plants', 'flowering-plants', 'succulents', 'herbs', 'trees',
    'climbers', 'air-purifying-plants', 'seeds', 'pots'];
  const missing = required.filter((s) => !slugs.includes(s));
  const dupes = [...new Set(slugs.filter((s, i) => slugs.indexOf(s) !== i))];
  check('all 10 categories present', missing.length === 0, missing.join(', ') || 'none missing');
  check('no duplicate category slugs', dupes.length === 0, dupes.join(', ') || 'none');
  check('exactly 10 category rows', slugs.length === 10, `got ${slugs.length}`);
  for (const wanted of ['seeds', 'pots']) {
    const n = count(await sql(fresh, 'select count(*)::int n from categories where slug = $1', [wanted]));
    check(`"${wanted}" category exists exactly once`, n === 1, `rows=${n}`);
  }

  // ------------------------------------------------------------ 6 constraints
  step('Foreign keys, indexes and enums');
  const fk = count(await sql(fresh, `select count(*)::int n from pg_constraint
     where contype='f' and connamespace='public'::regnamespace`));
  check('foreign keys exist (>= 40)', fk >= 40, `got ${fk}`);
  const idx = count(await sql(fresh, "select count(*)::int n from pg_indexes where schemaname='public'"));
  check('indexes exist (>= 70)', idx >= 70, `got ${idx}`);
  const enums = count(await sql(fresh, `select count(*)::int n from pg_type t
     join pg_enum e on e.enumtypid=t.oid where t.typname='booking_status'`));
  check('booking_status carries all 10 values', enums === 10, `got ${enums}`);
  const pgcrypto = count(await sql(fresh, `select count(*)::int n from pg_extension where extname='pgcrypto'`));
  check('pgcrypto installed', pgcrypto === 1);
  const fks = await sql(fresh, `select conrelid::regclass::text tbl, pg_get_constraintdef(oid) def
     from pg_constraint where contype='f' and connamespace='public'::regnamespace`);
  const lendFk = fks.filter((r) => /^lend_/.test(r.tbl));
  check('lend & borrow relationships present', lendFk.length >= 8, `got ${lendFk.length}`);

  // ------------------------------------------------------------ 7 drift
  step('Checksum mismatch is refused');
  const probe = path.join(workDir, '0099_probe.sql');
  writeFileSync(probe, 'create table if not exists drift_probe (id int primary key);\n');
  const driftReg = path.join(workDir, 'registry-drift.json');
  writeFileSync(driftReg, JSON.stringify([{ id: '0099_probe', file: probe, kind: 'sql', description: 'drift probe' }]));
  const d1 = runRunner(drift, ['apply'], { NIVA_MIGRATIONS_REGISTRY: driftReg });
  check('original file applies cleanly', d1.code === 0, d1.stderr.trim().split('\n').filter(Boolean).slice(-1)[0]);
  writeFileSync(probe, 'create table if not exists drift_probe (id int primary key);\n-- tampered after being applied\n');
  const d2 = runRunner(drift, ['apply'], { NIVA_MIGRATIONS_REGISTRY: driftReg });
  check('tampered file is refused', d2.code !== 0, `exit ${d2.code}`);
  check('failure names the checksum mismatch', /Checksum mismatch/.test(d2.stdout + d2.stderr));
  const d3 = runRunner(drift, ['verify'], { NIVA_MIGRATIONS_REGISTRY: driftReg });
  check('verify also detects the drift', d3.code !== 0 && /checksum drift/.test(d3.stdout + d3.stderr));

  // ------------------------------------------------------------ 8 failed SQL
  step('A failed migration is never recorded as successful');
  const badSql = path.join(workDir, '0098_broken.sql');
  writeFileSync(badSql, 'create table if not exists should_rollback (id int);\ncreate table this_is_broken (;;\n');
  const failReg = path.join(workDir, 'registry-fail-sql.json');
  writeFileSync(failReg, JSON.stringify([{ id: '0098_broken', file: badSql, kind: 'sql', description: 'deliberately broken' }]));
  const f1 = runRunner(fail, ['apply'], { NIVA_MIGRATIONS_REGISTRY: failReg });
  check('broken SQL exits non-zero', f1.code !== 0, `exit ${f1.code}`);
  check('error says it was rolled back and not recorded', /rolled back/i.test(f1.stdout + f1.stderr)
    && /nothing was recorded/i.test(f1.stdout + f1.stderr));
  const rollbackTable = count(await sql(fail,
    "select count(*)::int n from information_schema.tables where table_schema='public' and table_name='should_rollback'"));
  check('partial DDL was rolled back', rollbackTable === 0, `should_rollback exists=${rollbackTable === 1}`);
  const failLedger = count(await sql(fail, 'select count(*)::int n from schema_migrations'));
  check('ledger records nothing for the failed migration', failLedger === 0, `rows=${failLedger}`);

  // ------------------------------------------------------------ 9 failed script
  const badScript = path.join(workDir, '0097_broken-script.mjs');
  writeFileSync(badScript, 'console.log("script started");\nprocess.exit(3);\n');
  const failReg2 = path.join(workDir, 'registry-fail-script.json');
  writeFileSync(failReg2, JSON.stringify([{ id: '0097_broken_script', file: badScript, kind: 'script', description: 'failing script' }]));
  const f2 = runRunner(fail, ['apply'], { NIVA_MIGRATIONS_REGISTRY: failReg2 });
  check('failing script migration exits non-zero', f2.code !== 0, `exit ${f2.code}`);
  check('script failure is not recorded', /nothing was recorded/i.test(f2.stdout + f2.stderr));
  const failLedger2 = count(await sql(fail, 'select count(*)::int n from schema_migrations'));
  check('ledger still empty after script failure', failLedger2 === 0, `rows=${failLedger2}`);

  // ------------------------------------------------------------ 10 adoption
  step('Existing database without a ledger is never migrated automatically');
  await sql(fresh, 'drop table schema_migrations');
  const ad1 = runRunner(fresh, ['apply']);
  check('apply refuses to touch an unledgered schema database', ad1.code !== 0 && /ADOPTION_REQUIRED|no migration ledger/i.test(ad1.stdout + ad1.stderr),
    `exit ${ad1.code}`);
  check('refusal explains the adoption procedure', /baseline/i.test(ad1.stdout + ad1.stderr));
  const adNoConfirm = runRunner(fresh, ['baseline']);
  check('baseline without --confirm is refused', adNoConfirm.code !== 0 && /--confirm/.test(adNoConfirm.stdout + adNoConfirm.stderr));
  const ad2 = runRunner(fresh, ['baseline', '--confirm']);
  check('baseline with --confirm adopts the database', ad2.code === 0, ad2.stderr.trim().split('\n').filter(Boolean).slice(-1)[0]);
  const ledgerBack = count(await sql(fresh, 'select count(*)::int n from schema_migrations'));
  check(`baseline recorded all ${MIGRATION_COUNT} migrations without running SQL`, ledgerBack === MIGRATION_COUNT, `rows=${ledgerBack}`);
  const ad3 = runRunner(fresh, ['verify']);
  check('an adopted database verifies clean', ad3.code === 0, ad3.stdout.trim().split('\n').slice(-1)[0]);
  const ad4 = runRunner(fresh, ['apply']);
  check('post-baseline apply applies nothing', ad4.code === 0 && ad4.stdout.includes(`0 applied, ${MIGRATION_COUNT} already applied`));

  // ------------------------------------------------------------ 12 tampered ledger
  step('A tampered ledger row is caught by verify');
  await sql(fresh, "update schema_migrations set checksum = repeat('0', 64) where migration_id = '0003_garden_generations'");
  const tampered = runRunner(fresh, ['verify']);
  check('verify fails on a tampered checksum', tampered.code !== 0 && /checksum drift/.test(tampered.stdout + tampered.stderr));
  await sql(fresh, 'drop table schema_migrations');
  const rebaseline = runRunner(fresh, ['baseline', '--confirm']);
  check('restored by re-baselining', rebaseline.code === 0);

  // ------------------------------------------------------------ 12 seeding
  step('Seeding a fresh database (safe, repeatable, flag-gated)');
  const scApply = runRunner(seedcheck, ['apply']);
  check('seeding target schema installed first', scApply.code === 0, scApply.stderr.trim().split('\n').filter(Boolean).slice(-1)[0]);
  // Flag and credentials are passed EXPLICITLY empty/false rather than merely
  // removed: the seed loads backend/.env, and a developer .env that enables
  // demo accounts would otherwise turn "flag off" into "accounts created".
  const s0 = runScript('database/seeds/seed.mjs', seedcheck, {
    ENABLE_DEMO_ACCOUNTS: 'false',
    DEMO_ACCOUNT_PASSWORD: '',
    ADMIN_EMAIL: '',
    ADMIN_PASSWORD: '',
  });
  check('seed exits 0 with demo accounts DISABLED', s0.code === 0, s0.tail || 'no stderr');
  const demoUsersOff = count(await sql(seedcheck, "select count(*)::int n from users where email like '%@niva.com' or email like '%@example.com'"));
  check('no demo accounts created when the flag is false', demoUsersOff === 0, `rows=${demoUsersOff}`);
  check('seed says demo accounts are disabled', /disabled by default|Skipped/i.test(s0.stdout), (s0.stdout.match(/demo accounts[^\n]*/i) ?? [''])[0]);

  // Batch F: the same run, but with the flag present ONLY in a .env file.
  // dotenv loads it into process.env — but it was not in the operator's shell
  // for this run, so it must not enable demo accounts. Run from a temp cwd
  // holding that .env, so backend/.env itself is never touched.
  const envOnlyPassword = `envonly-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`;
  const envDir = mkdtempSync(path.join(tmpdir(), 'niva-envonly-'));
  writeFileSync(path.join(envDir, '.env'), `ENABLE_DEMO_ACCOUNTS=true\nDEMO_ACCOUNT_PASSWORD=${envOnlyPassword}\n`);
  const s0b = runScript('database/seeds/seed.mjs', seedcheck, {}, { cwd: envDir });
  const demoUsersEnvOnly = count(await sql(seedcheck, "select count(*)::int n from users where email like '%@niva.com' or email like '%@example.com'"));
  check('.env-only flag creates no demo accounts', s0b.code === 0 && demoUsersEnvOnly === 0,
    `exit ${s0b.code} rows=${demoUsersEnvOnly}`);
  check('.env-only flag is reported as not an opt-in', /backend\/\.env/i.test(s0b.stdout + s0b.stderr),
    (s0b.stdout.match(/demo accounts[^\n]*/i) ?? [''])[0]);
  check('the .env password is never printed', !(s0b.stdout + s0b.stderr).includes(envOnlyPassword));
  rmSync(envDir, { recursive: true, force: true });

  // NOTE: the throwaway password is generated per run and never stored.
  const throwaway = `scratch-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`;
  const s1 = runScript('database/seeds/seed.mjs', fresh, {
    ENABLE_DEMO_ACCOUNTS: 'true',
    DEMO_ACCOUNT_PASSWORD: throwaway,
  });
  check('seed exits 0 with demo accounts explicitly enabled', s1.code === 0, s1.tail || 'no stderr');
  check('seed never prints the password', !(s1.stdout + s1.stderr).includes(throwaway));
  const users1 = count(await sql(fresh, 'select count(*)::int n from users'));
  const vendors1 = count(await sql(fresh, 'select count(*)::int n from vendors'));
  check('demo users and vendors created', users1 > 0 && vendors1 > 0, `users=${users1} vendors=${vendors1}`);

  const p1 = runScript('database/seeds/seed-seeds-pots.mjs', fresh);
  check('seeds/pots catalog seed exits 0', p1.code === 0, p1.tail || 'no stderr');
  const seedPlants1 = count(await sql(fresh, `select count(*)::int n from plants p
     join categories c on c.id = p.category_id where c.slug in ('seeds','pots')`));
  check('seeds and pots products exist', seedPlants1 > 0, `rows=${seedPlants1}`);

  const s2 = runScript('database/seeds/seed.mjs', fresh, {
    ENABLE_DEMO_ACCOUNTS: 'true',
    DEMO_ACCOUNT_PASSWORD: throwaway,
  });
  const p2 = runScript('database/seeds/seed-seeds-pots.mjs', fresh);
  const users2 = count(await sql(fresh, 'select count(*)::int n from users'));
  const vendors2 = count(await sql(fresh, 'select count(*)::int n from vendors'));
  const seedPlants2 = count(await sql(fresh, `select count(*)::int n from plants p
     join categories c on c.id = p.category_id where c.slug in ('seeds','pots')`));
  const allPlants2 = count(await sql(fresh, 'select count(*)::int n from plants'));
  check('re-seeding is idempotent (users)', users1 === users2, `${users1} → ${users2}`);
  check('re-seeding is idempotent (vendors)', vendors1 === vendors2, `${vendors1} → ${vendors2}`);
  check('re-seeding is idempotent (seeds/pots products)', seedPlants1 === seedPlants2, `${seedPlants1} → ${seedPlants2}`);
  check('re-seed run exits 0', s2.code === 0 && p2.code === 0, s2.tail || p2.tail || '');
  process.stdout.write(`     plants total: ${allPlants2}\n`);

  // ------------------------------------------------------------ 13 verify after seed
  const finalVerify = runRunner(fresh, ['verify']);
  check('schema still verifies after seeding', finalVerify.code === 0, finalVerify.stdout.trim().split('\n').slice(-1)[0]);

  return finish(0);
}

function finish(code) {
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  process.stdout.write(`\n${'='.repeat(64)}\n`);
  process.stdout.write(`${passed} passed · ${failed} failed · ${results.length} checks\n`);
  if (failed) {
    process.stdout.write('Failed checks:\n');
    for (const r of results.filter((x) => !x.ok)) process.stdout.write(`  ✗ ${r.label}\n`);
  }
  cleanup();
  process.exitCode = code || (failed ? 1 : 0);
}

function cleanup() {
  if (clusterStarted && port) {
    try {
      sh(exe('pg_ctl'), ['-D', path.join(scratch, 'pgdata'), '-m', 'fast', 'stop'], { cwd: scratch, stdio: 'ignore' });
    } catch { /* already stopped */ }
  }
  try { rmSync(scratch, { recursive: true, force: true }); } catch { /* best effort */ }
  if (existsSync(scratch)) process.stdout.write(`! scratch dir could not be removed: ${scratch}\n`);
}

process.on('uncaughtException', (err) => {
  process.stdout.write(`\nUNCAUGHT: ${err.stack ?? err.message}\n`);
  finish(1);
});
process.on('unhandledRejection', (err) => {
  process.stdout.write(`\nUNHANDLED: ${err?.stack ?? String(err)}\n`);
  finish(1);
});

main().catch((err) => {
  process.stdout.write(`\nERROR: ${err.stack ?? err.message}\n`);
  finish(1);
});
