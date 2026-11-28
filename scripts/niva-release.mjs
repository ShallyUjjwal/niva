#!/usr/bin/env node
// =============================================================================
// NIVA release orchestrator — `npm run release`
//
// One controlled pipeline that replaces the manual A1/A2/A3 approvals:
//
//   preflight → backup → database → security → backend-tests →
//   frontend-build → integration → production-config → deployment →
//   production-smoke → report
//
// Guarantees
//   • Every stage is explicit, logged (JSONL outside the repo) and either PASS,
//     SKIP (with a recorded reason), BLOCKED (needs configuration/approval) or
//     FAIL. A failure stops the pipeline; nothing after it runs.
//   • Secret values never reach stdout, the log or the report: they are
//     redacted by value before being printed or written.
//   • The database is backed up and identity-checked before any DDL, and no
//     destructive SQL is ever executed (classifier gate).
//   • It never resets/cleans Git, never edits migrations, never commits, never
//     force-pushes. Deployment fires only with an explicit provider hook and
//     NIVA_RELEASE_CONFIRM_DEPLOY=yes.
//
// Usage
//   npm run release                      full pipeline
//   npm run release -- --dry-run         plan + read-only preflight, no writes
//   npm run release -- --resume          skip stages that passed for this SHA
//   npm run release -- --stages=backup,database
//   npm run release -- --environment=production
//   npm run release -- --list
//
// Exit codes: 0 pass · 1 failed · 2 blocked (needs configuration/approval)
// =============================================================================
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');
const DATA_DIR = path.join(BACKEND, '.pgdata');
const RUNNER = path.join(ROOT, 'database', 'migrations', 'runner.mjs');
const LOCAL_URL = process.env.NIVA_RELEASE_LOCAL_URL || 'postgres://niva:niva@localhost:5433/niva';
const HOME = process.env.NIVA_RELEASE_HOME || path.join(os.homedir(), 'niva-release');
const IS_WIN = process.platform === 'win32';

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const o = { dryRun: false, resume: false, stages: null, environment: 'development', list: false, help: false };
  for (const a of argv) {
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--resume') o.resume = true;
    else if (a === '--list') o.list = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a.startsWith('--stages=')) o.stages = a.slice('--stages='.length).split(',').map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith('--environment=')) o.environment = a.slice('--environment='.length);
    else { console.error(`Unknown argument: ${a}`); process.exit(64); }
  }
  return o;
}
const opts = parseArgs(process.argv.slice(2));

const now = new Date();
const p2 = (n) => String(n).padStart(2, '0');
const DATE = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}`;
const STAMP = `${DATE}-${p2(now.getHours())}${p2(now.getMinutes())}`;

const run = {
  stamp: STAMP,
  startedAt: now.toISOString(),
  sha: '',
  branch: '',
  env: opts.environment,
  logDir: path.join(HOME, 'logs'),
  logPath: path.join(HOME, 'logs', `release-${STAMP}.jsonl`),
  statePath: path.join(HOME, 'state', 'last-run.json'),
  identityPath: path.join(HOME, 'state', 'database-identity.json'),
  results: {},
  identity: null,
  backup: null,
  dbStartedByUs: false,
  dbStopped: false,
};

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// ---------------------------------------------------------------------------
// Secret redaction — by value, before anything is printed or written
// ---------------------------------------------------------------------------
const SECRET_KEY = /(SECRET|PASSWORD|TOKEN|API_?KEY|ACCESS_KEY|PRIVATE_KEY|DATABASE_URL|CONNECTION)/i;

function readEnvFile(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const backendEnv = readEnvFile(path.join(BACKEND, '.env'));
const secrets = new Set();
for (const [k, v] of [...Object.entries(process.env), ...Object.entries(backendEnv)]) {
  if (v && v.length >= 6 && SECRET_KEY.test(k)) secrets.add(v);
}

function redact(input) {
  let s = String(input ?? '');
  for (const v of secrets) if (v && s.includes(v)) s = s.split(v).join('[REDACTED]');
  return s.replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1[REDACTED]@');
}

function emit(line) {
  process.stdout.write(redact(line) + '\n');
}

function log(level, msg) {
  const line = `${new Date().toISOString()} ${String(level).padEnd(7)} ${msg}`;
  emit(line);
  if (!opts.dryRun) {
    try { appendFileSync(run.logPath, redact(line) + '\n'); } catch { /* log dir missing on early paths */ }
  }
}

function ensureDirs() {
  for (const dir of [run.logDir, path.dirname(run.statePath), path.join(HOME, 'backups'), path.join(HOME, 'reports')]) {
    mkdirSync(dir, { recursive: true });
  }
}

// ---------------------------------------------------------------------------
// Process + Postgres helpers (no shell; never a secret in argv)
// ---------------------------------------------------------------------------
function runCmd(cmd, args, { cwd = ROOT, env = {}, timeout = 180000, stdio = null, label = null, shell = false } = {}) {
  const started = Date.now();
  const res = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    timeout,
    encoding: 'utf8',
    windowsHide: true,
    shell,
    stdio: stdio || ['ignore', 'pipe', 'pipe'],
  });
  const out = redact(res.stdout || '');
  const err = redact(res.stderr || '');
  const result = { code: res.status, signal: res.signal, out, err, ms: Date.now() - started };
  if (!opts.dryRun) {
    try {
      appendFileSync(run.logPath, redact(`$ ${label || cmd} ${args.join(' ')}\n[exit ${result.code}]\n${out}${err}`) + '\n');
    } catch { /* ignore */ }
  }
  return result;
}

function detectPgBin() {
  const candidates = [process.env.PG_BIN, 'C:/Program Files/PostgreSQL/18/bin', 'C:/Program Files/PostgreSQL/17/bin', '/usr/lib/postgresql/18/bin'].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(path.join(c, IS_WIN ? 'psql.exe' : 'psql'))) return c;
  }
  return '';
}
const PG_BIN = detectPgBin();
const pg = (name) => (PG_BIN ? path.join(PG_BIN, IS_WIN ? `${name}.exe` : name) : name);

function parseDbUrl(url) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: u.port || '5432',
    user: decodeURIComponent(u.username || ''),
    password: decodeURIComponent(u.password || ''),
    db: decodeURIComponent(u.pathname.replace(/^\//, '')),
  };
}

function psql(sql, { url = LOCAL_URL, db = null, readOnly = true, timeout = 60000 } = {}) {
  const t = parseDbUrl(url);
  const args = ['-h', t.host, '-p', t.port, '-U', t.user, '-d', db || t.db, '-X', '-v', 'ON_ERROR_STOP=1', '-A', '-t', '-F', '|', '-c', sql];
  const env = { PGPASSWORD: t.password };
  if (readOnly) env.PGOPTIONS = '-c default_transaction_read_only=on';
  const r = runCmd(pg('psql'), args, { env, timeout, label: 'psql' });
  return { ...r, out: (r.out || '').trim() };
}

function clusterState() {
  const r = runCmd(pg('pg_controldata'), [DATA_DIR], { timeout: 30000, label: 'pg_controldata' });
  const m = /Database cluster state:\s*(.+)/.exec(r.out || '');
  return m ? m[1].trim() : 'unknown';
}

function dbReady(url = LOCAL_URL) {
  const r = psql('select 1', { url, timeout: 8000 });
  return r.code === 0 && r.out.split(/\r?\n/).pop() === '1';
}

function ensureDb() {
  if (dbReady()) return;
  log('INFO', `starting embedded PostgreSQL (${clusterState()}) on 5433`);
  runCmd(pg('pg_ctl'), ['-D', DATA_DIR, '-l', path.join(run.logDir, `pg-${STAMP}.log`), '-o', '-p 5433', 'start'], { stdio: 'ignore', timeout: 30000, label: 'pg_ctl start' });
  for (let i = 0; i < 80; i++) {
    if (dbReady()) { run.dbStartedByUs = true; log('INFO', 'PostgreSQL ready on 127.0.0.1:5433'); return; }
    sleep(500);
  }
  throw new Error('embedded PostgreSQL did not become ready on 5433 — see the pg log in ' + run.logDir);
}

function stopDb() {
  if (!run.dbStartedByUs) { run.dbStopped = clusterState(); return run.dbStopped; }
  runCmd(pg('pg_ctl'), ['-D', DATA_DIR, '-m', 'fast', '-w', '-t', '60', 'stop'], { timeout: 90000, label: 'pg_ctl stop' });
  run.dbStartedByUs = false;
  run.dbStopped = clusterState();
  log('INFO', `PostgreSQL stopped (${run.dbStopped})`);
  return run.dbStopped;
}

function readIdentity() {
  const r = psql("select current_database(), current_setting('data_directory'), (select system_identifier::text from pg_control_system()), current_setting('server_version'), pg_postmaster_start_time()::text");
  if (r.code !== 0) throw new Error(`cannot read database identity: ${(r.err || '').split(/\r?\n/)[0]}`);
  const [db, dir, systemIdentifier, version, startedAt] = r.out.split('|');
  return { db, dataDirectory: (dir || '').replace(/\\/g, '/'), systemIdentifier, version, startedAt };
}

function assertIdentity() {
  const id = readIdentity();
  const expectedDir = DATA_DIR.replace(/\\/g, '/');
  if (id.dataDirectory !== expectedDir) throw new Error(`data_directory is ${id.dataDirectory}, expected ${expectedDir} — refusing to touch a different cluster`);
  if (id.db !== 'niva') throw new Error(`connected database is "${id.db}", expected "niva"`);
  if (existsSync(run.identityPath)) {
    const prior = JSON.parse(readFileSync(run.identityPath, 'utf8'));
    if (prior.systemIdentifier && prior.systemIdentifier !== id.systemIdentifier) {
      throw new Error(`system identifier changed: recorded ${prior.systemIdentifier}, live ${id.systemIdentifier} — this is not the database the release expects`);
    }
  } else if (!opts.dryRun) {
    writeFileSync(run.identityPath, JSON.stringify({ ...id, recordedAt: new Date().toISOString() }, null, 2));
  }
  run.identity = id;
  return id;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(readFileSync(file)).digest('hex');
}

function humanBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Migration understanding: per-migration presence probes + SQL classifier
// ---------------------------------------------------------------------------
const T = (name) => `select to_regclass('public.${name}') is not null`;
const COL = (table, col) => `select exists(select 1 from information_schema.columns where table_schema='public' and table_name='${table}' and column_name='${col}')`;
const IDX = (idx) => `select exists(select 1 from pg_indexes where schemaname='public' and indexname='${idx}')`;
const TRG = (trg) => `select exists(select 1 from pg_trigger where tgname='${trg}' and not tgisinternal)`;
const ENUMV = (type, val) => `select exists(select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='${type}' and e.enumlabel='${val}')`;

const PROBES = {
  '0001_schema_baseline': [['table users', T('users')], ['table vendors', T('vendors')], ['table plants', T('plants')], ['enum user_role', "select exists(select 1 from pg_type where typname='user_role')"]],
  '0002_reviews_and_installers': [['column reviews.plant_id', COL('reviews', 'plant_id')], ['index idx_reviews_store_review', IDX('idx_reviews_store_review')], ['trigger trg_reviews_refresh_plant', TRG('trg_reviews_refresh_plant')], ['table vendor_installers', T('vendor_installers')]],
  '0003_garden_generations': [['table garden_generations', T('garden_generations')]],
  '0004_vendor_services': [['table vendor_services', T('vendor_services')], ['table service_areas', T('service_areas')], ['table vendor_service_bookings', T('vendor_service_bookings')], ['enum booking_status on_the_way', ENUMV('booking_status', 'on_the_way')]],
  '0005_orders_fulfilment': [['table order_events', T('order_events')], ['column orders.delivery_slot', COL('orders', 'delivery_slot')], ['column orders.client_reference', COL('orders', 'client_reference')]],
  '0006_booking_events': [['table vendor_service_booking_events', T('vendor_service_booking_events')]],
  '0007_payment_test_state': [['enum payment_status test', ENUMV('payment_status', 'test')]],
  '0008_waitlist': [['table waitlist_signups', T('waitlist_signups')]],
  '0009_lend_borrow': [['column users.society_id', COL('users', 'society_id')], ['table lend_listings', T('lend_listings')], ['table lend_messages', T('lend_messages')]],
  '0010_shop_categories': [['categories seeds+pots', "select (select count(*) from public.categories where slug in ('seeds','pots')) = 2"]],
  '0011_admin_safety': [['column plants.archived_at', COL('plants', 'archived_at')], ['table admin_audit', T('admin_audit')], ['index idx_admin_audit_time', IDX('idx_admin_audit_time')]],
  '0012_nearby_vendor_counts': [['nearby_vendors archived-aware', "select exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='nearby_vendors' and coalesce(pg_get_functiondef(p.oid),'') like '%archived_at%')"]],
};

// Documented, approved non-destructive data transformation. Anything else that
// modifies data is refused.
const DATA_TRANSFORMATION_ALLOWLIST = {
  '0007_payment_test_state': 'converts pre-gateway simulated "paid" rows to payment_status=test; documented in database/README.md; deletes nothing',
};

// Reduce a migration file to the statements that actually execute at migration
// time: comments, string literals and dollar-quoted function bodies are
// removed. A trigger named "...no_truncate" or a `before truncate` clause is
// DDL for the future, not a truncate this migration performs.
function sqlSkeleton(text) {
  let s = text.replace(/\/\*[\s\S]*?\*\//g, ' ');
  s = s.replace(/--[^\n]*/g, ' ');
  s = s.replace(/\$\$[\s\S]*?\$\$/g, ' ');
  s = s.replace(/\$[A-Za-z_][A-Za-z0-9_]*\$[\s\S]*?\$[A-Za-z_][A-Za-z0-9_]*\$/g, ' ');
  s = s.replace(/'(?:[^']|'')*'/g, "''");
  // These migrations are JavaScript: strip `//` comments too (after string
  // literals, so URLs and regex bodies are already gone).
  s = s.replace(/\/\/[^\n]*/g, ' ');
  // Trigger timing (BEFORE/AFTER TRUNCATE) describes a trigger, not an
  // executed statement; drop it before the destructive scan.
  s = s.replace(/\b(before|after|instead\s+of)\s+truncate\b/gi, '$1 ');
  return s.replace(/\s+/g, ' ');
}

function classifyMigration(filePath) {
  const text = sqlSkeleton(readFileSync(filePath, 'utf8'));
  const hits = [];
  const push = (category, needle, why) => hits.push({ category, needle, why });
  // Only a truncate STATEMENT is destructive; `before truncate` is trigger timing
  // and `..._no_truncate` inside a stripped body is a function name.
  if (/(?<!before\s)(?<!after\s)\btruncate\s+(?:table\s+)?["/a-z_]/i.test(text)) push('DESTRUCTIVE', 'truncate statement', 'removes all rows');
  if (/delete\s+from\b(?![^;]{0,400}?\bwhere\b)/i.test(text)) push('DESTRUCTIVE', 'delete from (no where)', 'removes all rows');
  if (/drop\s+table\b(?!\s+if\s+exists)/i.test(text)) push('DESTRUCTIVE', 'drop table', 'removes a relation');
  if (/drop\s+column\b(?!\s+if\s+exists)/i.test(text)) push('DESTRUCTIVE', 'drop column', 'removes data');
  if (/drop\s+schema\b/i.test(text)) push('DESTRUCTIVE', 'drop schema', 'removes a namespace');
  if (/alter\s+table\s+\w+\s+drop\s+constraint\b/i.test(text)) push('GUARDED_DROP', 'drop constraint', 'constraint-only; guarded by an existence check in a DO block');
  if (/\bupdate\s+[\w."]+\s+set\b/i.test(text)) push('DATA_MODIFYING', 'update … set', 'rewrites existing rows');
  if (/\binsert\s+into\b/i.test(text) && !/on\s+conflict/i.test(text)) push('DATA_MODIFYING', 'insert into', 'adds rows');
  if (/\binsert\s+into\b/i.test(text) && /on\s+conflict/i.test(text)) push('IDEMPOTENT', 'insert … on conflict', 'idempotent insert');
  if (/create\s+table\s+if\s+not\s+exists/i.test(text)) push('IDEMPOTENT', 'create table if not exists', 'safe to re-run');
  if (/create\s+(unique\s+)?index\s+if\s+not\s+exists/i.test(text)) push('IDEMPOTENT', 'create index if not exists', 'safe to re-run');
  if (/create\s+(unique\s+)?index(?!\s+if\s+not\s+exists)/i.test(text)) push('ADDITIVE', 'create index', 'adds an object');
  if (/create\s+table(?!\s+if\s+not\s+exists)/i.test(text)) push('ADDITIVE', 'create table', 'adds a relation');
  if (/add\s+column\s+if\s+not\s+exists/i.test(text)) push('IDEMPOTENT', 'add column if not exists', 'safe to re-run');
  if (/create\s+or\s+replace\s+function/i.test(text)) push('IDEMPOTENT', 'create or replace function', 'safe to re-run');
  if (/alter\s+type\s+[\w.]+\s+add\s+value\s+if\s+not\s+exists/i.test(text)) push('IDEMPOTENT', 'add enum value if not exists', 'safe to re-run');
  if (/create\s+trigger/i.test(text)) push('ADDITIVE', 'create trigger', 'adds a trigger');

  const categories = [...new Set(hits.map((h) => h.category))];
  const blockers = hits.filter((h) => h.category === 'DESTRUCTIVE'
    || (h.category === 'DATA_MODIFYING' && !DATA_TRANSFORMATION_ALLOWLIST[path.basename(filePath)]));
  return { categories, hits, blocked: blockers.length > 0, blockers, allowlisted: DATA_TRANSFORMATION_ALLOWLIST[path.basename(filePath)] || null };
}

async function loadRegistry() {
  const mod = await import('../database/migrations/registry.mjs');
  return mod.loadRegistry();
}

function probeAll() {
  const states = {};
  for (const [id, checks] of Object.entries(PROBES)) {
    const detail = checks.map(([label, sql]) => {
      const r = psql(sql);
      return { label, present: r.code === 0 && r.out.split(/\r?\n/).pop() === 't' };
    });
    const present = detail.filter((d) => d.present).length;
    states[id] = {
      state: present === detail.length ? 'complete' : present === 0 ? 'absent' : 'partial',
      present,
      total: detail.length,
      missing: detail.filter((d) => !d.present).map((d) => d.label),
    };
  }
  return states;
}

function appCounts() {
  const r = psql('select (select count(*) from orders), (select count(*) from vendor_service_bookings), (select count(*) from reviews), (select count(*) from users), (select count(*) from plants)');
  if (r.code !== 0) throw new Error('cannot read application row counts');
  const [orders, bookings, reviews, users, plants] = r.out.split('|').map(Number);
  return { orders, bookings, reviews, users, plants };
}

function runVerify() {
  const r = runCmd(process.execPath, [RUNNER, 'verify', '--url=' + LOCAL_URL], { cwd: BACKEND, timeout: 120000, label: 'migrate:verify' });
  const summary = /(\d+) passed · (\d+) warning\(s\) · (\d+) failed/.exec(r.out || '');
  const failures = (r.out || '').split(/\r?\n/).filter((l) => l.includes('✗')).map((l) => l.trim());
  return {
    code: r.code,
    passed: summary ? Number(summary[1]) : null,
    warned: summary ? Number(summary[2]) : null,
    failed: summary ? Number(summary[3]) : null,
    failures,
    raw: r.out,
  };
}

function runRunner(sub, extra = []) {
  const r = runCmd(process.execPath, [RUNNER, sub, '--url=' + LOCAL_URL, ...extra], { cwd: BACKEND, timeout: 180000, label: `runner ${sub}` });
  return r;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------
async function tryJson(url, init = {}) {
  const started = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { ok: true, status: res.status, json, text, headers: res.headers, ms: Date.now() - started };
  } catch (err) {
    return { ok: false, status: 0, error: err.message, ms: Date.now() - started };
  }
}

async function waitForHealth(base, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = await tryJson(`${base}/health`);
    if (r.ok && r.status === 200) return r;
    sleep(700);
  }
  return { ok: false, status: 0, error: 'health endpoint did not become ready' };
}

function startServer({ name, port, env, logFile }) {
  const fd = openSync(logFile, 'a');
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd: BACKEND,
    env: { ...process.env, ...env },
    stdio: ['ignore', fd, fd],
    windowsHide: true,
  });
  closeSync(fd);
  let exited = null;
  child.on('exit', (code, signal) => { exited = { code, signal }; });
  return {
    name,
    port,
    child,
    logFile,
    get exited() { return exited; },
    async stop() {
      if (exited) return;
      child.kill();
      for (let i = 0; i < 20 && !exited; i++) sleep(250);
      if (!exited && IS_WIN) runCmd('taskkill', ['/PID', String(child.pid), '/T', '/F'], { timeout: 20000, label: 'taskkill' });
    },
  };
}

// ---------------------------------------------------------------------------
// Stage 0 — preflight
// ---------------------------------------------------------------------------
const PROD_REQUIRED = ['NODE_ENV', 'DATABASE_URL', 'JWT_SECRET', 'ALLOWED_ORIGIN', 'TRUST_PROXY_HOPS', 'UPLOAD_DIR', 'PAYMENTS_LIVE'];

async function stagePreflight(ctx) {
  const checks = [];
  const add = (name, status, detail) => checks.push({ name, status, detail });

  const git = runCmd('git', ['rev-parse', '--show-toplevel'], { timeout: 20000, label: 'git root' });
  const top = (git.out || '').trim().replace(/\\/g, '/').toLowerCase();
  add('repository is this NIVA checkout', top === ROOT.replace(/\\/g, '/').toLowerCase() ? 'PASS' : 'FAIL', top || 'not a git repository');

  const branch = (runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { timeout: 20000 }).out || '').trim();
  const sha = (runCmd('git', ['rev-parse', 'HEAD'], { timeout: 20000 }).out || '').trim();
  const expectedBranch = process.env.NIVA_EXPECTED_BRANCH || 'master';
  run.branch = branch;
  run.sha = sha;
  add('branch', branch === expectedBranch ? 'PASS' : 'WARN', `${branch} (expected ${expectedBranch})`);
  add('HEAD', 'PASS', sha.slice(0, 12) || 'unknown');

  const porcelain = runCmd('git', ['status', '--porcelain'], { timeout: 30000 });
  const dirty = (porcelain.out || '').split(/\r?\n/).filter(Boolean).length;
  add('working tree', opts.environment === 'production' && dirty > 0 ? 'FAIL' : 'WARN', `${dirty} uncommitted path(s)${dirty ? ' — deployment requires a committed, pushed tree' : ''}`);

  const major = Number(process.versions.node.split('.')[0]);
  add('Node.js', major >= 22 ? 'PASS' : 'FAIL', `v${process.versions.node}`);
  const npmV = runCmd('npm', ['--version'], { timeout: 30000, label: 'npm --version', shell: IS_WIN });
  add('npm', npmV.code === 0 ? 'PASS' : 'FAIL', (npmV.out || '').trim());

  const deps = [
    ['root node_modules', path.join(ROOT, 'node_modules')],
    ['frontend node_modules', path.join(FRONTEND, 'node_modules')],
    ['pg client', path.join(ROOT, 'node_modules', 'pg')],
    ['lockfile', path.join(ROOT, 'package-lock.json')],
  ];
  const missingDeps = deps.filter(([, p]) => !existsSync(p)).map(([n]) => n);
  add('dependencies installed', missingDeps.length ? 'FAIL' : 'PASS', missingDeps.length ? `missing: ${missingDeps.join(', ')}` : 'all present');

  add('backend .env', existsSync(path.join(BACKEND, '.env')) ? 'PASS' : 'WARN', 'backend/.env ' + (existsSync(path.join(BACKEND, '.env')) ? 'present (values not read out)' : 'absent — development fallbacks apply'));

  // Published development secret must never be the production signing key.
  let devSecret = null;
  const envSrc = path.join(BACKEND, 'src', 'env.js');
  if (existsSync(envSrc)) {
    const m = /PUBLIC_DEV_SECRET\s*=\s*['"]([^'"]+)['"]/.exec(readFileSync(envSrc, 'utf8'));
    if (m) devSecret = m[1];
  }
  const jwt = process.env.JWT_SECRET || backendEnv.JWT_SECRET || '';
  if (!jwt) add('JWT secret', 'WARN', 'not set in this shell or backend/.env');
  else if (devSecret && jwt === devSecret) add('JWT secret', 'FAIL', 'backend/.env uses the published development fallback secret');
  else add('JWT secret', jwt.length >= 32 ? 'PASS' : 'WARN', `${jwt.length} characters`);

  // Hard-coded credential scan over tracked text files. Only credentials that
  // could actually be used (non-loopback host, non-placeholder password) are
  // flagged; the documented localhost development URL is not a leak.
  const tracked = runCmd('git', ['ls-files'], { timeout: 60000 });
  const suspicious = [];
  const placeholderPassword = /^(password|pass|user|niva|secret|xxx+|\*+|\.\.\.|<.*>)$/i;
  for (const file of (tracked.out || '').split(/\r?\n/).filter(Boolean)) {
    if (/\.(png|jpe?g|gif|webp|ico|woff2?|zip|dump)$/i.test(file)) continue;
    let text;
    try { text = readFileSync(path.join(ROOT, file), 'utf8'); } catch { continue; }
    let leaked = false;
    const urls = text.matchAll(/postgres(?:ql)?:\/\/([^:@\s/]+):([^@\s/]+)@([^/\s:)]+)/gi);
    for (const m of urls) {
      const [, , password, host] = m;
      if (/^(localhost|127\.0\.0\.1|::1)$/i.test(host)) continue;
      if (placeholderPassword.test(password)) continue;
      if (host.includes('<') || host.includes('$') || host.startsWith('host')) continue;
      leaked = true;
    }
    if (/\b(sk-[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{24,}|ghp_[A-Za-z0-9]{24,}|AKIA[0-9A-Z]{16})\b/.test(text)) leaked = true;
    if (leaked) suspicious.push(file);
  }
  add('no hard-coded credentials in tracked files', suspicious.length ? 'WARN' : 'PASS', suspicious.length ? `review: ${suspicious.slice(0, 5).join(', ')}` : 'none detected');

  const target = opts.environment === 'production' ? (process.env.NIVA_RELEASE_DATABASE_URL || '') : LOCAL_URL;
  add('database configuration', target ? 'PASS' : 'FAIL', target ? (opts.environment === 'production' ? 'NIVA_RELEASE_DATABASE_URL is set (value not printed)' : 'embedded PostgreSQL on 127.0.0.1:5433/niva') : 'NIVA_RELEASE_DATABASE_URL is required for --environment=production');

  let registry = [];
  try {
    registry = await loadRegistry();
    add('migration registry', registry.length >= 12 ? 'PASS' : 'WARN', `${registry.length} migrations, checksums computed`);
  } catch (err) {
    add('migration registry', 'FAIL', err.message);
  }

  const renderFile = path.join(ROOT, 'render.yaml');
  if (existsSync(renderFile)) {
    const y = readFileSync(renderFile, 'utf8');
    const name = (/name:\s*(\S+)/.exec(y) || [])[1] || 'niva';
    const health = (/healthCheckPath:\s*(\S+)/.exec(y) || [])[1] || '/health';
    add('deployment provider configuration', 'PASS', `render.yaml present (service ${name}, health ${health})`);
  } else {
    add('deployment provider configuration', 'WARN', 'no render.yaml found');
  }

  const missingProd = PROD_REQUIRED.filter((n) => !process.env[n] && !(n === 'NODE_ENV' && opts.environment !== 'production'));
  if (opts.environment === 'production') {
    add('production environment variables', missingProd.length ? 'FAIL' : 'PASS', missingProd.length ? `missing names: ${missingProd.join(', ')}` : 'all present (values not printed)');
  } else {
    add('production environment variables', 'WARN', `deferred to the deployment gate; still required: ${PROD_REQUIRED.join(', ')}`);
  }

  const failed = checks.filter((c) => c.status === 'FAIL');
  for (const c of checks) log(c.status === 'PASS' ? 'OK' : c.status, `${c.name}: ${c.detail}`);
  return {
    status: failed.length ? 'FAIL' : 'PASS',
    detail: `${checks.filter((c) => c.status === 'PASS').length} passed, ${checks.filter((c) => c.status === 'WARN').length} warning(s), ${failed.length} failed`,
    data: { checks, registry: registry.map((m) => ({ id: m.id, kind: m.kind, checksum: m.checksum.slice(0, 12) })) },
  };
}

// ---------------------------------------------------------------------------
// Stage 1 — backup
// ---------------------------------------------------------------------------
async function stageBackup(ctx) {
  if (opts.dryRun) return { status: 'DRY', detail: 'would verify database identity, then pg_dump to NIVA_RELEASE_HOME/backups and verify the archive' };
  ensureDb();
  const identity = assertIdentity();
  log('INFO', `database identity: ${identity.db} on ${identity.version}, system identifier ${identity.systemIdentifier}`);

  const file = path.join(HOME, 'backups', `niva-${STAMP}.dump`);
  if (existsSync(file)) return { status: 'FAIL', detail: `backup already exists, refusing to overwrite: ${file}` };

  const t = parseDbUrl(LOCAL_URL);
  const dumped = runCmd(pg('pg_dump'), ['--format=custom', '--no-owner', '--no-privileges', '--file', file, '-h', t.host, '-p', t.port, '-U', t.user, '-d', t.db], { env: { PGPASSWORD: t.password }, timeout: 300000, label: 'pg_dump' });
  if (dumped.code !== 0 || !existsSync(file)) return { status: 'FAIL', detail: `pg_dump failed: ${(dumped.err || '').split(/\r?\n/)[0] || 'no file written'}` };

  const listing = runCmd(pg('pg_restore'), ['--list', file], { timeout: 120000, label: 'pg_restore --list' });
  const entries = (listing.out || '').split(/\r?\n/).filter((l) => /^\d+;/.test(l.trim())).length;
  const tables = (listing.out || '').split(/\r?\n/).filter((l) => /TABLE public /.test(l)).length;
  const bytes = statSync(file).size;
  const sha = sha256File(file);
  const verified = listing.code === 0 && entries > 0;

  run.backup = { timestamp: new Date().toISOString(), identity, file, bytes, sha256: sha, verified, entries, tables };
  log('INFO', `backup ${verified ? 'verified' : 'FAILED VERIFICATION'}: ${file} (${humanBytes(bytes)}, sha256 ${sha.slice(0, 16)}…, ${entries} TOC entries, ${tables} tables)`);
  if (!verified) return { status: 'FAIL', detail: 'pg_restore --list did not produce a usable table of contents' };
  return { status: 'PASS', detail: `${path.basename(file)} · ${humanBytes(bytes)} · sha256 ${sha.slice(0, 16)}… · ${entries} TOC entries`, data: run.backup };
}

// ---------------------------------------------------------------------------
// Stages 2–6 — database safety, installer, baseline, pending migrations, verify
// ---------------------------------------------------------------------------
async function stageDatabase(ctx) {
  if (opts.dryRun) return { status: 'DRY', detail: 'would verify, classify and adopt the database only as far as the probes allow (backup first)' };
  ensureDb();
  assertIdentity();
  const registry = await loadRegistry();

  const before = appCounts();
  const firstVerify = runVerify();
  log('INFO', `verify before: ${firstVerify.passed} passed, ${firstVerify.warned} warning(s), ${firstVerify.failed} failed`);

  const statusRun = runRunner('status');
  const ledgerPresent = statusRun.code === 0 && !/No ledger table/.test(statusRun.out || '');
  log('INFO', `ledger present: ${ledgerPresent}`);

  let probes = probeAll();
  let actions = [];

  // Stage 3 — installer: complete a migration whose objects are partially present
  // (this is exactly the documented 0002 case) before any adoption.
  const partial = Object.entries(probes).filter(([, p]) => p.state === 'partial').map(([id]) => id);
  if (partial.length) {
    log('WARN', `partially present migrations: ${partial.map((id) => `${id} (${probes[id].present}/${probes[id].total})`).join(', ')}`);
    for (const id of partial) {
      const migration = registry.find((m) => m.id === id);
      if (!migration || migration.kind !== 'script') return { status: 'FAIL', detail: `migration ${id} is partially present and is not a re-runnable installer script — refusing to guess` };
      const cls = classifyMigration(migration.file);
      if (cls.blocked) return { status: 'FAIL', detail: `${id} classified as ${cls.blockers.map((b) => b.category).join(', ')} — destructive/non-allowlisted operation detected` };
      if (id === '0002_reviews_and_installers') {
        const dupes = psql("select count(*) from (select 1 from reviews group by customer_id, vendor_id, coalesce(plant_id,'00000000-0000-0000-0000-000000000000'::uuid) having count(*) > 1) d");
        const n = Number(dupes.out.split(/\r?\n/).pop());
        if (!Number.isFinite(n)) return { status: 'FAIL', detail: 'duplicate-review pre-check could not be evaluated' };
        if (n > 0) return { status: 'FAIL', detail: `duplicate-review pre-check failed: ${n} duplicate group(s) block the unique index` };
        log('OK', 'duplicate-review pre-check: 0 duplicate groups');
      }
      log('INFO', `running installer for ${id} (${path.basename(migration.file)}): ${cls.categories.join(', ')}`);
      const inst = runCmd(process.execPath, [migration.file], { cwd: path.dirname(migration.file), env: { DATABASE_URL: LOCAL_URL }, timeout: 300000, label: `installer ${id}` });
      if (inst.code !== 0) return { status: 'FAIL', detail: `installer ${id} failed (${inst.code}) — backup preserved at ${run.backup?.file || 'n/a'}` };
      actions.push(`installed ${id}`);
      probes = probeAll();
    }
    const stillPartial = Object.entries(probes).filter(([, p]) => p.state === 'partial').map(([id]) => id);
    if (stillPartial.length) return { status: 'FAIL', detail: `still inconsistent after installer: ${stillPartial.join(', ')}` };
  }

  // Stage 4/5 — pending work, then adoption.
  //
  // The runner's baseline verifies the WHOLE expected schema, so it cannot
  // record a prefix while later migrations are still outstanding. The correct
  // order for an unledgered database is therefore: run the remaining
  // idempotent SCRIPT migrations directly (each classified first), then
  // baseline the complete, now-verified schema. The ledger then records every
  // migration with its checksum and nothing is replayed. A pending SQL
  // migration is never run this way — that needs a fresh database or review.
  const pending = registry.filter((m) => probes[m.id]?.state !== 'complete');
  const classified = [];
  for (const migration of pending) {
    const cls = classifyMigration(migration.file);
    log('INFO', `pending ${migration.id}: ${cls.categories.join(', ') || 'no statements detected'}${cls.allowlisted ? ' · allowlisted data transformation' : ''}`);
    if (cls.blocked) return { status: 'FAIL', detail: `${migration.id} contains ${cls.blockers.map((b) => b.category + ' (' + b.needle + ')').join(', ')} — refusing to execute` };
    classified.push({ migration, cls });
  }

  if (!ledgerPresent) {
    const sqlPending = classified.filter((c) => c.migration.kind !== 'script');
    if (sqlPending.length) {
      return { status: 'FAIL', detail: `unledgered database with pending SQL migration(s) ${sqlPending.map((c) => c.migration.id).join(', ')} — this needs a fresh database or manual review, not automatic adoption` };
    }
    for (const { migration } of classified) {
      log('INFO', `applying ${migration.id} directly (safe script, re-runnable): ${path.basename(migration.file)}`);
      const inst = runCmd(process.execPath, [migration.file], { cwd: path.dirname(migration.file), env: { DATABASE_URL: LOCAL_URL }, timeout: 300000, label: `adopt ${migration.id}` });
      if (inst.code !== 0) return { status: 'FAIL', detail: `${migration.id} failed (${inst.code}) — backup preserved at ${run.backup?.file || 'n/a'}` };
      actions.push(`applied ${migration.id}`);
    }
    probes = probeAll();
    const incomplete = registry.filter((m) => probes[m.id]?.state !== 'complete').map((m) => m.id);
    if (incomplete.length) return { status: 'FAIL', detail: `schema still incomplete after adoption: ${incomplete.join(', ')} — refusing to baseline` };

    const last = registry[registry.length - 1].id;
    log('INFO', `adopting the now-complete schema: baselining ${registry.length} migration(s) through ${last} (records checksums, executes no SQL)`);
    const base = runRunner('baseline', [`--through=${last}`, '--confirm']);
    if (base.code !== 0) {
      const line = (base.out || base.err || '').split(/\r?\n/).filter((l) => l.includes('✗')).slice(0, 4).join(' | ');
      return { status: 'FAIL', detail: `baseline failed: ${line || 'see log'}` };
    }
    actions.push(`baselined ${registry.length} migrations`);
  } else if (classified.length) {
    const applied = runRunner('apply');
    if (applied.code !== 0) {
      const line = (applied.out || '').split(/\r?\n/).filter((l) => l.includes('✗') || /failed/i.test(l)).slice(-2).join(' · ');
      return { status: 'FAIL', detail: `migration apply failed: ${line || 'see log'} — backup preserved at ${run.backup?.file || 'n/a'}` };
    }
    for (const { migration } of classified) if ((applied.out || '').includes(`recorded ${migration.id}`)) actions.push(`applied ${migration.id}`);
  } else {
    log('OK', 'no pending migrations');
  }

  // Stage 6 — verification + data preservation.
  const finalVerify = runVerify();
  log('INFO', `verify after: ${finalVerify.passed} passed, ${finalVerify.warned} warning(s), ${finalVerify.failed} failed`);
  if (finalVerify.code !== 0 || finalVerify.failed !== 0) {
    return { status: 'FAIL', detail: `${finalVerify.failed} verification failure(s): ${finalVerify.failures.slice(0, 6).join(' | ') || 'see log'}` };
  }
  const after = appCounts();
  const preserved = before.orders === after.orders && before.bookings === after.bookings && before.reviews === after.reviews;
  if (!preserved) return { status: 'FAIL', detail: `application rows changed: orders ${before.orders}→${after.orders}, bookings ${before.bookings}→${after.bookings}, reviews ${before.reviews}→${after.reviews}` };

  const ledger = runRunner('status');
  const ledgerTail = (ledger.out || '').split(/\r?\n/).filter((l) => /applied ·/.test(l)).pop() || '';
  log('OK', `ledger: ${ledgerTail.trim()}`);
  return {
    status: 'PASS',
    detail: `verify ${finalVerify.passed} passed / 0 failed · ${actions.length ? actions.join(', ') : 'no schema action needed'} · rows preserved`,
    data: {
      actions,
      counts: { before, after },
      verify: { passed: finalVerify.passed, warned: finalVerify.warned, failed: finalVerify.failed, failures: finalVerify.failures },
      ledger: ledgerTail.trim(),
      warnings: (finalVerify.raw || '').split(/\r?\n/).filter((l) => l.includes('!')).map((l) => l.trim()),
    },
  };
}

// ---------------------------------------------------------------------------
// Disposable-database + test-API harness (required by isolation-guard.mjs)
// ---------------------------------------------------------------------------
async function withSuiteHarness(suiteFiles, ctx) {
  ensureDb();
  const dbName = `niva_test_rel_${STAMP.replace(/-/g, '')}`;
  const created = psql(`create database ${dbName}`, { db: 'postgres', readOnly: false });
  const duplicateDb = /already exists/i.test((created.err || '') + (created.out || ''));
  if (created.code !== 0 && !duplicateDb) throw new Error(`cannot create disposable database ${dbName}`);

  const testUrl = LOCAL_URL.replace(/\/niva$/, `/${dbName}`);
  const migrated = runCmd(process.execPath, [RUNNER, 'apply', '--url=' + testUrl], { cwd: BACKEND, timeout: 300000, label: `migrate ${dbName}` });
  if (migrated.code !== 0) throw new Error(`could not migrate disposable database ${dbName}`);

  // Catalogue suites need seeded vendors and plants. The seed only creates demo
  // accounts when explicitly opted in, so this disposable, loopback-only
  // database gets a generated per-run password (never printed, never stored, no
  // effect on any other database) and the suites receive the same value.
  const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD || crypto.randomBytes(18).toString('base64url');
  const seeded = runCmd(process.execPath, [path.join(ROOT, 'database', 'seeds', 'seed.mjs')], {
    cwd: BACKEND,
    env: { DATABASE_URL: testUrl, NODE_ENV: 'test', ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: demoPassword },
    timeout: 300000,
    label: 'seed test db',
  });
  if (seeded.code !== 0) log('WARN', 'demo seed into the disposable database did not complete; suites run against a migrated, unseeded database');

  // Deterministic fixture for suites that need scarce stock (3–12 units) with a
  // slug that resolves to exactly one row. It exists only in this disposable
  // niva_test_* database and is inserted idempotently.
  const fixture = psql(
    `insert into plants (vendor_id, name, slug, description, price, availability, quantity)
     select v.id, 'Release Fixture Scarce', 'release-fixture-scarce', 'Disposable-database fixture for release tests', 100, 'in_stock', 4
       from vendors v where v.verification_status = 'approved' limit 1
     on conflict (vendor_id, slug) do nothing`,
    { url: testUrl, readOnly: false },
  );
  if (fixture.code !== 0) log('WARN', 'release fixture plant was not created; suites needing scarce stock may not be runnable');

  const port = 4300;
  const server = startServer({
    name: 'test-api',
    port,
    logFile: path.join(run.logDir, `test-api-${STAMP}.log`),
    env: {
      NODE_ENV: 'test',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATABASE_URL: testUrl,
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      AUTH_SIGNUP_RATE_LIMIT: '400',
      ENABLE_HSTS: 'false',
    },
  });

  try {
    const health = await waitForHealth(`http://127.0.0.1:${port}`);
    if (!health.ok) throw new Error(`test API did not become healthy: ${health.error || health.status}`);
    const results = [];
    for (const file of suiteFiles) {
      const r = runCmd(process.execPath, [path.join('test', file)], {
        cwd: BACKEND,
        env: {
          NODE_ENV: 'test',
          DATABASE_URL: testUrl,
          API_BASE: `http://127.0.0.1:${port}`,
          AUTH_SIGNUP_RATE_LIMIT: '400',
          DEMO_ACCOUNT_PASSWORD: demoPassword,
          ...(process.env.ADMIN_PASSWORD ? { ADMIN_PASSWORD: process.env.ADMIN_PASSWORD, ...(process.env.ADMIN_EMAIL ? { ADMIN_EMAIL: process.env.ADMIN_EMAIL } : {}) } : {}),
        },
        timeout: 420000,
        label: `suite ${file}`,
      });
      const text = `${r.out}\n${r.err}`;
      const skipReason = [
        ['DEMO_ACCOUNT_PASSWORD is not set', 'suite signs in as the seeded demo vendor; DEMO_ACCOUNT_PASSWORD is not configured'],
        ['ADMIN_PASSWORD is not set', 'suite performs an admin-only action; ADMIN_PASSWORD is not configured'],
        ['ISOLATION GUARD', 'suite requires a disposable database/API target (isolation guard refused)'],
      ].find(([marker]) => text.includes(marker));
      const status = r.code === 0 ? 'PASS' : skipReason ? 'EXPECTED SKIP' : 'FAIL';
      log(status === 'PASS' ? 'OK' : status === 'FAIL' ? 'FAIL' : 'SKIP', `${file}: ${status}${skipReason ? ` — ${skipReason[1]}` : ''}`);
      results.push({ file, status, reason: skipReason?.[1] || '', code: r.code, ms: r.ms });
      if (status === 'FAIL') break;
    }
    return { results, dbName };
  } finally {
    await server.stop();
  }
}

function suiteRegistry() {
  const pkg = JSON.parse(readFileSync(path.join(BACKEND, 'package.json'), 'utf8'));
  const chain = pkg.scripts['test:all'] || '';
  return [...chain.matchAll(/node\s+test\/([\w.-]+\.test\.mjs)/g)].map((m) => m[1]);
}

const SECURITY_SUITES = [
  'jwt-config.test.mjs', 'auth-security.test.mjs', 'token-revocation.test.mjs', 'security-hardening.test.mjs',
  'admin-safety.test.mjs', 'admin-audit.test.mjs', 'demo-seed-guard.test.mjs',
];

// ---------------------------------------------------------------------------
// Stage 7 — security
// ---------------------------------------------------------------------------
async function stageSecurity(ctx) {
  if (opts.dryRun) return { status: 'DRY', detail: `would run ${SECURITY_SUITES.length} registered security suites against a disposable niva_test_* database and a test API on :4300` };
  const registered = suiteRegistry();
  const files = SECURITY_SUITES.filter((f) => registered.includes(f) || existsSync(path.join(BACKEND, 'test', f)));
  if (!files.length) return { status: 'FAIL', detail: 'no registered security suites found' };
  const { results } = await withSuiteHarness(files, ctx);
  const failed = results.filter((r) => r.status === 'FAIL');
  const skipped = results.filter((r) => r.status === 'EXPECTED SKIP');
  return {
    status: failed.length ? 'FAIL' : 'PASS',
    detail: `${results.length - failed.length - skipped.length} passed, ${skipped.length} expected skip, ${failed.length} failed`,
    data: { results },
  };
}

// ---------------------------------------------------------------------------
// Stage 8 — backend test suite
// ---------------------------------------------------------------------------
async function stageBackendTests(ctx) {
  if (opts.dryRun) {
    const registered = suiteRegistry();
    return { status: 'DRY', detail: `would run all ${registered.length} suites registered in backend test:all, one by one, classifying documented skips` };
  }
  // Delegate to the project's authoritative isolated harness. It creates a
  // niva_test_* database, applies 0001, seeds (with its own generated demo
  // credentials), applies 0002–0010, builds the scarce-stock and ambiguous-slug
  // fixtures, verifies them, starts the test API on :4300, runs every suite
  // (including the migration-runner self-test and the e2e journey), drops only
  // its own database, and proves the development database is unchanged.
  const script = path.join(BACKEND, 'test', 'run-isolated.sh');
  if (!existsSync(script)) return { status: 'FAIL', detail: 'backend/test/run-isolated.sh is missing' };
  const harness = runCmd('bash', [script], { cwd: BACKEND, timeout: 2400000, label: 'run-isolated.sh' });
  const lines = (harness.out || '').split(/\r?\n/);
  const results = lines
    .map((l) => /^\s{2}(PASS|FAIL|BLOCKED)\s+(\S+)(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => ({ file: m[2], status: m[1] === 'PASS' ? 'PASS' : 'BLOCKED' === m[1] ? 'EXPECTED SKIP' : 'FAIL', reason: (m[3] || '').trim() }));
  if (!results.length) {
    return { status: 'FAIL', detail: `isolated harness exited ${harness.code} without a suite summary — ${((harness.err || harness.out || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' ')).slice(0, 300)}` };
  }
  const failed = results.filter((r) => r.status === 'FAIL');
  const blocked = results.filter((r) => r.status === 'EXPECTED SKIP');
  const summary = (lines.filter((l) => /suites: \d+.*passed:/.test(l)).pop() || '').trim();
  const devOk = /dev database unchanged: yes/.test(harness.out || '');
  if (harness.code !== 0 || failed.length) {
    return {
      status: 'FAIL',
      detail: `${failed.length ? failed.map((f) => f.file).join(', ') + ' failed' : `harness exited ${harness.code}`} — ${summary || 'see log'}${devOk ? '' : ' · development database NOT proven unchanged'}`,
      data: { results },
    };
  }
  return {
    status: 'PASS',
    detail: `${results.length - blocked.length} suites passed, ${blocked.length} blocked · ${summary} · development database unchanged`,
    data: { results },
  };
}

// ---------------------------------------------------------------------------
// Stage 9 — frontend build + asset verification
// ---------------------------------------------------------------------------
async function stageFrontendBuild(ctx) {
  if (opts.dryRun) return { status: 'DRY', detail: 'would run oxlint, vite build, then resolve every asset referenced by dist/index.html' };
  const lint = runCmd('npm', ['run', 'lint', '--workspace', 'frontend'], { timeout: 240000, label: 'frontend lint', shell: IS_WIN });
  if (lint.code !== 0) return { status: 'FAIL', detail: `frontend lint failed: ${(lint.err || lint.out || '').split(/\r?\n/).slice(-3).join(' ')}` };
  const build = runCmd('npm', ['run', 'build', '--workspace', 'frontend'], { timeout: 420000, label: 'frontend build', shell: IS_WIN });
  if (build.code !== 0) return { status: 'FAIL', detail: `vite build failed: ${(build.err || build.out || '').split(/\r?\n/).slice(-3).join(' ')}` };

  const dist = path.join(FRONTEND, 'dist');
  const indexFile = path.join(dist, 'index.html');
  if (!existsSync(indexFile)) return { status: 'FAIL', detail: 'dist/index.html was not produced' };
  const html = readFileSync(indexFile, 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]).filter((r) => !r.startsWith('/api'));
  const broken = refs.filter((r) => !existsSync(path.join(dist, r)));
  const files = readdirSync(dist, { recursive: true }).filter((f) => typeof f === 'string');
  const bytes = files.reduce((sum, f) => { try { return sum + statSync(path.join(dist, f)).size; } catch { return sum; } }, 0);
  if (broken.length) return { status: 'FAIL', detail: `dist/index.html references missing assets: ${broken.join(', ')}` };
  return {
    status: 'PASS',
    detail: `lint clean · build ok · ${files.length} files (${humanBytes(bytes)}) · ${refs.length} referenced assets resolve`,
    data: { files: files.length, bytes, refs: refs.length, html: html.length },
  };
}

// ---------------------------------------------------------------------------
// Stage 9b — production image build + container startup
//
// Reuses the existing pipeline rather than adding a second one. The image is
// always built. A container health check needs a database reachable FROM the
// container; set NIVA_DOCKER_DATABASE_URL (e.g. a disposable database on a
// Docker network) to enable it. Without it the stage is BLOCKED, not PASS —
// an unstarted image is never reported as verified.
// ---------------------------------------------------------------------------
async function stageDocker(ctx) {
  if (opts.dryRun) return { status: 'DRY', detail: 'would build backend/Dockerfile as a non-root production image and (when NIVA_DOCKER_DATABASE_URL is set) start it, check /health and remove it' };
  const info = runCmd('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 30000, label: 'docker info' });
  if (info.code !== 0) return { status: 'BLOCKED', detail: 'Docker daemon is unavailable — image build/start was not attempted' };

  const tag = `niva-release:${STAMP}`;
  const build = runCmd('docker', ['build', '-f', 'backend/Dockerfile', '-t', tag, '.'], { timeout: 600000, label: 'docker build' });
  if (build.code !== 0) {
    const line = (build.err || build.out || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' | ');
    return { status: 'FAIL', detail: `docker build failed: ${line || `exit ${build.code}`}` };
  }

  const dbUrl = process.env.NIVA_DOCKER_DATABASE_URL || '';
  if (!dbUrl) {
    return { status: 'BLOCKED', detail: `image ${tag} built; container startup/health not verified — set NIVA_DOCKER_DATABASE_URL to a database reachable from the container`, data: { tag } };
  }

  const name = `niva-release-${STAMP.replace(/[^0-9A-Za-z_.-]/g, '-')}`;
  const port = 4110;
  const jwt = crypto.randomBytes(32).toString('hex');
  const base = `http://127.0.0.1:${port}`;
  let started = false;
  try {
    const run = runCmd('docker', [
      'run', '-d', '--name', name, '-p', `${port}:4000`,
      '-e', 'NODE_ENV=production', '-e', 'PORT=4000',
      '-e', 'DATABASE_URL', '-e', 'JWT_SECRET',
      '-e', `ALLOWED_ORIGIN=${base}`, '-e', 'TRUST_PROXY_HOPS=1',
      '-e', 'PAYMENTS_LIVE=false', '-e', 'STORAGE_DRIVER=local',
      '-e', 'UPLOAD_DIR=/tmp/niva-uploads', tag,
    ], { timeout: 60000, label: 'docker run', env: { DATABASE_URL: dbUrl, JWT_SECRET: jwt } });
    if (run.code !== 0) return { status: 'FAIL', detail: `container did not start: ${(run.err || run.out || '').slice(-200)}` };
    started = true;

    const health = await waitForHealth(base, 60000);
    const spa = await tryJson(`${base}/`);
    const me = await tryJson(`${base}/api/auth/me`);
    const checks = [
      { name: 'container /health', ok: health.ok && health.status === 200 && health.json?.db === 'up', detail: `${health.status || health.error}` },
      { name: 'container serves SPA', ok: spa.status === 200 && /id="root"/.test(spa.text || ''), detail: `${spa.status} · ${(spa.text || '').length} bytes` },
      { name: 'container auth rejects anonymous', ok: me.status === 401, detail: `${me.status}` },
    ];
    const failed = checks.filter((c) => !c.ok);
    for (const c of checks) log(c.ok ? 'OK' : 'FAIL', `${c.name}: ${c.detail}`);
    return {
      status: failed.length ? 'FAIL' : 'PASS',
      detail: `${checks.length - failed.length}/${checks.length} container checks passed · image ${tag}`,
      data: { tag, checks },
    };
  } finally {
    if (started) runCmd('docker', ['rm', '-f', name], { timeout: 60000, label: 'docker rm' });
  }
}

// ---------------------------------------------------------------------------
// Stage 10 — integration/smoke against real local services
// ---------------------------------------------------------------------------
async function stageIntegration(ctx) {
  if (opts.dryRun) return { status: 'DRY', detail: 'would start the API on 127.0.0.1:4100 and check health, auth, catalogue, plant list/detail, vendors and the built SPA' };
  ensureDb();
  const port = 4100;
  const server = startServer({
    name: 'integration-api',
    port,
    logFile: path.join(run.logDir, `integration-api-${STAMP}.log`),
    env: {
      NODE_ENV: 'development',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATABASE_URL: LOCAL_URL,
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      PAYMENTS_LIVE: 'false',
    },
  });
  const base = `http://127.0.0.1:${port}`;
  const checks = [];
  const add = (name, ok, detail) => { checks.push({ name, status: ok ? 'PASS' : 'FAIL', detail }); };
  try {
    const health = await waitForHealth(base);
    add('GET /health', health.ok && health.status === 200, health.ok ? `200 ${JSON.stringify(health.json)}` : health.error || String(health.status));
    if (!health.ok) throw new Error('API did not become healthy');

    const cats = await tryJson(`${base}/api/categories`);
    add('GET /api/categories', cats.status === 200 && Array.isArray(cats.json), `${cats.status} · ${Array.isArray(cats.json) ? cats.json.length + ' rows' : 'non-array body'}`);

    const plants = await tryJson(`${base}/api/plants`);
    // The catalogue may answer with a bare array or an envelope; accept either
    // but never a body without plant rows.
    const listOf = (body) => (Array.isArray(body) ? body : Array.isArray(body?.plants) ? body.plants : Array.isArray(body?.data) ? body.data : null);
    const plantsList = listOf(plants.json);
    const plantsOk = plants.status === 200 && Array.isArray(plantsList) && plantsList.length > 0;
    add('GET /api/plants', plantsOk, `${plants.status} · ${plantsList ? `${plantsList.length} rows` : `unexpected body: ${plants.json ? Object.keys(plants.json).slice(0, 6).join(', ') : 'none'}`}`);

    if (plantsOk) {
      const id = plantsList[0].id;
      const one = await tryJson(`${base}/api/plants/${id}`);
      add('GET /api/plants/:id', one.status === 200 && one.json && String(one.json.id) === String(id), `${one.status}`);
    }
    const vendors = await tryJson(`${base}/api/vendors`);
    add('GET /api/vendors', vendors.status === 200 && Array.isArray(vendors.json), `${vendors.status}`);

    const me = await tryJson(`${base}/api/auth/me`);
    add('auth rejects anonymous', me.status === 401, `${me.status}`);

    const login = await tryJson(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'release-check@example.invalid', password: 'not-a-password' }),
    });
    add('auth rejects invalid credentials', login.status === 401 || login.status === 429, `${login.status}${login.status === 429 ? ' (rate limited — auth path responded)' : ''}`);

    const spa = await tryJson(`${base}/`);
    add('built SPA served', spa.status === 200 && /id="root"/.test(spa.text || ''), `${spa.status} · ${(spa.text || '').length} bytes`);

    for (const c of checks) log(c.status === 'PASS' ? 'OK' : 'FAIL', `${c.name}: ${c.detail}`);
    const failed = checks.filter((c) => c.status === 'FAIL');
    return {
      status: failed.length ? 'FAIL' : 'PASS',
      detail: `${checks.length - failed.length}/${checks.length} endpoint checks passed${failed.length ? ` — failed: ${failed.map((c) => c.name).join(', ')}` : ''}`,
      data: { checks, port },
    };
  } catch (err) {
    return { status: 'FAIL', detail: `${err.message}`, data: { checks, log: server.logFile } };
  } finally {
    await server.stop();
  }
}

// ---------------------------------------------------------------------------
// Stage 11 — production configuration gate
// ---------------------------------------------------------------------------
async function stageProductionConfig(ctx) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, status: ok ? 'PASS' : 'FAIL', detail });
  const has = (n) => Boolean(process.env[n] && process.env[n].trim());

  add('NODE_ENV=production', process.env.NODE_ENV === 'production', process.env.NODE_ENV || 'unset');
  add('DATABASE_URL', has('DATABASE_URL'), has('DATABASE_URL') ? 'set (value not printed)' : 'missing');
  const jwt = process.env.JWT_SECRET || '';
  add('JWT_SECRET', jwt.length >= 32, jwt ? `${jwt.length} characters` : 'missing');
  add('ALLOWED_ORIGIN', has('ALLOWED_ORIGIN'), has('ALLOWED_ORIGIN') ? 'set' : 'missing');
  add('UPLOAD_DIR', has('UPLOAD_DIR'), has('UPLOAD_DIR') ? 'set' : 'missing');
  add('PAYMENTS_LIVE is false', (process.env.PAYMENTS_LIVE || 'false') === 'false', process.env.PAYMENTS_LIVE || 'unset (treated as false)');
  const dbUrl = process.env.DATABASE_URL || '';
  add('database TLS', /sslmode=(require|verify-full|verify-ca)/.test(dbUrl), /sslmode=/.test(dbUrl) ? 'sslmode present' : 'no sslmode in DATABASE_URL — required for a hosted database');
  add('frontend API URL', true, process.env.VITE_API_URL ? 'VITE_API_URL set' : 'same-origin topology (VITE_API_URL intentionally unset)');

  const failed = checks.filter((c) => c.status === 'FAIL');
  for (const c of checks) log(c.status === 'PASS' ? 'OK' : 'FAIL', `${c.name}: ${c.detail}`);
  if (failed.length) {
    return { status: 'BLOCKED', detail: `production configuration incomplete — missing/invalid: ${failed.map((c) => c.name).join(', ')}`, data: { checks } };
  }
  return { status: 'PASS', detail: 'production configuration complete', data: { checks } };
}

// ---------------------------------------------------------------------------
// Stage 12 — deployment (gated; never invoked without explicit authorization)
// ---------------------------------------------------------------------------
async function stageDeployment(ctx) {
  const hook = process.env.NIVA_DEPLOY_HOOK_URL || '';
  const renderKey = process.env.RENDER_API_KEY || '';
  const renderService = process.env.RENDER_SERVICE_ID || '';
  const provider = hook ? 'render deploy hook' : renderKey && renderService ? 'render api' : '';
  const dirty = (runCmd('git', ['status', '--porcelain'], { timeout: 30000 }).out || '').split(/\r?\n/).filter(Boolean).length;
  const head = (runCmd('git', ['rev-parse', 'HEAD'], { timeout: 20000 }).out || '').trim();
  const remote = runCmd('git', ['rev-parse', 'origin/master'], { timeout: 20000 });
  const pushed = remote.code === 0 && (remote.out || '').trim() === head;

  const blockers = [];
  if (!provider) blockers.push('no deployment credentials (set NIVA_DEPLOY_HOOK_URL, or RENDER_API_KEY + RENDER_SERVICE_ID)');
  if (dirty) blockers.push(`${dirty} uncommitted path(s) — deployment requires a committed tree`);
  if (!pushed) blockers.push('HEAD is not pushed to origin/master — deploy the commit that exists on the remote');
  if (process.env.NIVA_RELEASE_CONFIRM_DEPLOY !== 'yes') blockers.push('NIVA_RELEASE_CONFIRM_DEPLOY=yes is required for this run');

  const version = `${head.slice(0, 12)}+${STAMP}`;
  ctx.deployment = { provider: provider || 'render (configured in render.yaml)', version, url: process.env.NIVA_BASE_URL || '', triggered: false };
  if (blockers.length) {
    log('BLOCKED', 'deployment not attempted: ' + blockers.join(' · '));
    return { status: 'BLOCKED', detail: blockers.join(' · '), data: ctx.deployment };
  }

  log('INFO', `deploying ${version} via ${provider}`);
  let res;
  try {
    if (hook) {
      res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: head, release: version }), signal: AbortSignal.timeout(30000) });
    } else {
      res = await fetch(`https://api.render.com/v1/services/${renderService}/deploys`, {
        method: 'POST',
        headers: { authorization: `Bearer ${renderKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ commitId: head }),
        signal: AbortSignal.timeout(30000),
      });
    }
  } catch (err) {
    return { status: 'FAIL', detail: `deployment request failed: ${err.message}`, data: ctx.deployment };
  }
  if (!res.ok) return { status: 'FAIL', detail: `deployment rejected with HTTP ${res.status}`, data: ctx.deployment };
  ctx.deployment.triggered = true;
  return { status: 'PASS', detail: `deployment triggered (${provider}) for ${version}`, data: ctx.deployment };
}

// ---------------------------------------------------------------------------
// Stage 13/14 — production health + smoke
// ---------------------------------------------------------------------------
async function stageProductionSmoke(ctx) {
  const base = (process.env.NIVA_BASE_URL || '').replace(/\/$/, '');
  if (!base) {
    return { status: 'BLOCKED', detail: 'NIVA_BASE_URL is not set — no hosted origin to verify (local integration already covered the same paths)' };
  }
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, status: ok ? 'PASS' : 'FAIL', detail });
  let ready = { ok: false, status: 0 };
  for (let i = 0; i < 40; i++) {
    ready = await tryJson(`${base}/health`);
    if (ready.ok && ready.status === 200) break;
    sleep(3000);
  }
  add('frontend/backend reachable', ready.ok && ready.status === 200, `${ready.status || ready.error}`);
  add('database reported up', Boolean(ready.json && (ready.json.db === 'up' || ready.json.ok === true)), ready.json ? JSON.stringify(ready.json).slice(0, 120) : 'no body');
  const caps = await tryJson(`${base}/api/categories`);
  add('catalogue', caps.status === 200 && Array.isArray(caps.json), `${caps.status}`);
  const plants = await tryJson(`${base}/api/plants`);
  const plantsList = Array.isArray(plants.json) ? plants.json : Array.isArray(plants.json?.plants) ? plants.json.plants : Array.isArray(plants.json?.data) ? plants.json.data : null;
  add('critical endpoint /api/plants', plants.status === 200 && Array.isArray(plantsList) && plantsList.length > 0, `${plants.status}${plantsList ? ` · ${plantsList.length} rows` : ''}`);
  const me = await tryJson(`${base}/api/auth/me`);
  add('auth functional', me.status === 401, `${me.status}`);
  add('TLS', base.startsWith('https://'), base.startsWith('https://') ? 'https' : 'not https');
  const failed = checks.filter((c) => c.status === 'FAIL');
  if (!ready.ok) ctx.rollbackRequired = true;
  return { status: failed.length ? 'FAIL' : 'PASS', detail: `${checks.length - failed.length}/${checks.length} production checks passed`, data: { checks, base } };
}

// ---------------------------------------------------------------------------
// Stage 15 — report
// ---------------------------------------------------------------------------
function renderReport(ctx) {
  const r = run.results;
  const row = (id) => r[id] ? `${r[id].status}${r[id].detail ? ` — ${r[id].detail}` : ''}` : 'NOT RUN';
  const b = run.backup || {};
  const id = run.identity || {};
  const tests = (r['backend-tests']?.data?.results) || [];
  const sec = (r.security?.data?.results) || [];
  const suiteTable = (rows) => rows.length
    ? ['| suite | result | detail |', '|---|---|---|', ...rows.map((x) => `| ${x.file} | ${x.status} | ${x.reason || ''} |`)].join('\n')
    : '_not run_';
  return [
    `# NIVA release report — ${STAMP}`,
    '',
    '## Release',
    `- release timestamp: ${run.startedAt}`,
    `- git SHA: ${run.sha || 'unknown'} (branch ${run.branch || 'unknown'})`,
    `- environment: ${opts.environment}`,
    `- deployment provider: ${ctx.deployment?.provider || 'render (render.yaml)'}`,
    `- deployment URL: ${ctx.deployment?.url || process.env.NIVA_BASE_URL || 'not deployed'}`,
    `- release version: ${ctx.deployment?.version || `${(run.sha || '').slice(0, 12)}+${STAMP}`}`,
    '',
    '## Database',
    `- target identity: ${id.db || 'n/a'} · system identifier ${id.systemIdentifier || 'n/a'} · ${id.version || ''}`,
    `- migration state: ${r.database?.data?.ledger || r.database?.detail || 'not run'}`,
    `- migrations executed: ${(r.database?.data?.actions || []).join(', ') || 'none'}`,
    `- verification: ${r.database?.data?.verify ? `${r.database.data.verify.passed} passed, ${r.database.data.verify.warned} warning(s), ${r.database.data.verify.failed} failed` : 'not run'}`,
    `- row counts: ${r.database?.data?.counts ? `orders ${r.database.data.counts.after.orders}, bookings ${r.database.data.counts.after.bookings}, reviews ${r.database.data.counts.after.reviews}` : 'not measured'}`,
    `- backup location: ${b.file || 'none'}`,
    `- backup SHA-256: ${b.sha256 || 'none'}`,
    `- backup verification: ${b.verified ? `pg_restore --list ok (${b.entries} entries, ${b.tables} tables)` : 'not verified'}`,
    '',
    '## Testing',
    `- security: ${row('security')}`,
    `- backend tests: ${row('backend-tests')}`,
    `- frontend build: ${row('frontend-build')}`,
    `- integration: ${row('integration')}`,
    `- production smoke: ${row('production-smoke')}`,
    '',
    '### Security suites',
    suiteTable(sec),
    '',
    '### Backend suites',
    suiteTable(tests),
    '',
    '## Deployment',
    `- result: ${row('deployment')}`,
    `- health checks: ${r['production-smoke']?.detail || 'not run'}`,
    `- production verification: ${r['production-smoke']?.status || 'not run'}`,
    '',
    '## Rollback',
    `- backup identifier: ${b.file ? path.basename(b.file) : 'none'}`,
    `- rollback procedure: restore with \`pg_restore --clean --if-exists --no-owner --no-privileges --dbname=<target> ${b.file ? path.basename(b.file) : '<backup>'}\` after taking a fresh dump of the current state, or redeploy the previous commit from the provider dashboard.`,
    `- previous release/version: previous commit on origin/master before ${(run.sha || '').slice(0, 12)}`,
    '',
    '## Stage summary',
    ...['preflight', 'backup', 'database', 'security', 'backend-tests', 'frontend-build', 'integration', 'production-config', 'deployment', 'production-smoke']
      .map((s) => `- ${s}: ${row(s)}`),
    '',
    `_Generated by scripts/niva-release.mjs. Secret values and connection strings are never written to this report._`,
    '',
  ].join('\n');
}

async function stageReport(ctx) {
  const md = renderReport(ctx);
  if (opts.dryRun) { log('INFO', 'dry run — report not written'); return { status: 'DRY', detail: 'would write the report outside the repository' }; }
  const file = path.join(HOME, 'reports', `NIVA-RELEASE-REPORT-${STAMP}.md`);
  writeFileSync(file, redact(md));
  log('OK', `release report: ${file}`);
  return { status: 'PASS', detail: file, data: { file } };
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------
const STAGES = [
  { id: 'preflight', title: 'Preflight', resume: true, fn: stagePreflight },
  { id: 'backup', title: 'Backup', resume: true, fn: stageBackup },
  { id: 'database', title: 'Database safety, installer, adoption, migrations, verify', resume: true, fn: stageDatabase },
  { id: 'security', title: 'Security suites', resume: true, fn: stageSecurity },
  { id: 'backend-tests', title: 'Backend test suite', resume: true, fn: stageBackendTests },
  { id: 'frontend-build', title: 'Frontend lint + build + assets', resume: true, fn: stageFrontendBuild },
  { id: 'docker', title: 'Production image build + container health', resume: true, fn: stageDocker },
  { id: 'integration', title: 'Local integration smoke', resume: true, fn: stageIntegration },
  { id: 'production-config', title: 'Production configuration gate', resume: false, fn: stageProductionConfig },
  { id: 'deployment', title: 'Deployment', resume: false, fn: stageDeployment },
  { id: 'production-smoke', title: 'Production health + smoke', resume: false, fn: stageProductionSmoke },
  { id: 'report', title: 'Final release report', resume: false, fn: stageReport },
];

function saveState() {
  if (opts.dryRun) return;
  try {
    writeFileSync(run.statePath, JSON.stringify({
      sha: run.sha, branch: run.branch, environment: opts.environment, stamp: STAMP,
      updatedAt: new Date().toISOString(),
      results: Object.fromEntries(Object.entries(run.results).map(([k, v]) => [k, { status: v.status, detail: v.detail, data: v.data }])),
    }, null, 2));
  } catch { /* best effort */ }
}

function loadPriorState() {
  if (!opts.resume || !existsSync(run.statePath)) return null;
  try { return JSON.parse(readFileSync(run.statePath, 'utf8')); } catch { return null; }
}

function printUsage() {
  emit(readFileSync(fileURLToPath(import.meta.url), 'utf8').split(/\r?\n/).slice(1, 34).filter((l) => l.startsWith('//')).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}

async function main() {
  if (opts.help) { printUsage(); return 0; }
  if (opts.list) {
    for (const s of STAGES) emit(`${s.id.padEnd(18)} ${s.title}`);
    return 0;
  }
  if (!opts.dryRun) ensureDirs();

  log('INFO', `NIVA release ${STAMP} · environment=${opts.environment}${opts.dryRun ? ' · DRY RUN' : ''}`);
  const ctx = {};
  const prior = loadPriorState();
  if (prior && prior.sha) log('INFO', `resume: previous run for ${prior.sha.slice(0, 12)} (${prior.stamp})`);

  const selected = opts.stages ? STAGES.filter((s) => opts.stages.includes(s.id)) : STAGES.filter((s) => s.id !== 'report');
  if (opts.stages && selected.length !== opts.stages.length) {
    const unknown = opts.stages.filter((id) => !STAGES.some((s) => s.id === id));
    log('FAIL', `unknown stage(s): ${unknown.join(', ')}`);
    return 64;
  }

  let worst = 'PASS';
  for (const stage of selected) {
    if (opts.dryRun && stage.id !== 'preflight') {
      log('PLAN', `${stage.id}: ${stage.title} — ${stage.id === 'backup' ? 'would take and verify a pg_dump backup' : 'would run in a real release'}`);
      continue;
    }
    if (prior && opts.resume && stage.resume && prior.sha === run.sha && prior.results?.[stage.id]?.status === 'PASS') {
      const prev = prior.results[stage.id];
      log('SKIP', `${stage.id}: already passed for ${run.sha.slice(0, 12)} (resume)`);
      // Restore the recorded evidence, not just the verdict — otherwise the
      // final report would claim the backup/verification were never run.
      run.results[stage.id] = { status: 'PASS', detail: prev.detail || 'resumed — passed earlier for this commit', resumed: true, data: prev.data };
      if (prev.data?.identity) run.identity = prev.data.identity;
      if (stage.id === 'backup' && prev.data?.file) run.backup = prev.data;
      continue;
    }
    log('STAGE', `${stage.id} — ${stage.title}`);
    const started = Date.now();
    let res;
    try {
      res = await stage.fn(ctx);
    } catch (err) {
      res = { status: 'FAIL', detail: err.message };
    }
    run.results[stage.id] = { ...res, ms: Date.now() - started };
    saveState();
    log(res.status, `${stage.id}: ${res.detail || ''}`);
    if (res.status === 'FAIL') { worst = 'FAIL'; break; }
    if (res.status === 'BLOCKED' && worst === 'PASS') worst = 'BLOCKED';
  }

  if (opts.dryRun) {
    log('INFO', 'dry run complete — nothing was written, started or modified');
    return worst === 'FAIL' ? 1 : 0;
  }

  try { stopDb(); } catch (err) { log('WARN', `could not stop the database cleanly: ${err.message}`); }
  await stageReport(ctx);
  saveState();

  const statuses = Object.entries(run.results).map(([k, v]) => `${k}=${v.status}`).join(' ');
  log('INFO', `stages: ${statuses}`);
  const exit = worst === 'FAIL' ? 1 : worst === 'BLOCKED' ? 2 : 0;
  log(exit === 0 ? 'OK' : exit === 1 ? 'FAIL' : 'BLOCKED', `release finished with status ${worst} (exit ${exit})`);
  return exit;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(redact(`\n✗ release orchestrator crashed: ${err.message}`));
    if (!opts.dryRun) { try { stopDb(); } catch { /* ignore */ } }
    process.exit(1);
  });
