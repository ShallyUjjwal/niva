// Demo-account guard test — Batch B (credential hygiene).
//
// Proves the policy that keeps seeded demo logins out of every environment
// except an explicitly-configured development database:
//
//   A. Disabled by default; only ENABLE_DEMO_ACCOUNTS=true enables it.
//   B. NODE_ENV=production refuses it even when the flag is set.
//   C. Opting in without a usable DEMO_ACCOUNT_PASSWORD fails loudly and
//      writes nothing (no fallback to a published default).
//   D. When enabled, the seeding helpers hash the environment password and
//      write role-correct accounts; when disabled they issue no query.
//   E. The seed scripts, seed documentation and operator tooling contain no
//      published password literal and no code path that prints one.
//
// This test touches NO database: the seeding helpers take an injected pool,
// and every assertion runs against a recorder stub.
//
// Run: node backend/test/demo-seed-guard.test.mjs
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import {
  demoAccountPolicy, DemoConfigError, DEMO_MIN_PASSWORD_LENGTH,
  DEMO_VENDOR_EMAILS, DEMO_CUSTOMER_ACCOUNTS, DEMO_ACCOUNT_EMAILS,
  describeDemoAccounts, demoAccountSummaryLines,
  upsertDemoVendorUsers, upsertDemoCustomers,
} from '../../database/seeds/demoAccounts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const read = (rel) => readFileSync(path.join(repo, rel), 'utf8');

let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};
const throws = (fn) => {
  try { fn(); return null; } catch (err) { return err; }
};
// A password may be *named* in output ("password = DEMO_ACCOUNT_PASSWORD"),
// never interpolated as a value. This flags any `${...}` expression that
// references a password or hash.
const interpolations = (src) => [...src.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
const printsSecretValue = (src) => interpolations(src).some((expr) => /password|hash/i.test(expr));

// Generated per run: the fixture only has to satisfy the length rule, and a
// literal here would be exactly the kind of stored password this batch removes.
const STRONG = randomBytes(12).toString('hex');
const DEV_ENABLED = { ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: STRONG };

function recorderPool() {
  const queries = [];
  return {
    queries,
    async query(sql, params) {
      queries.push({ sql, params });
      if (/returning id/i.test(sql)) return { rows: [{ id: `user-${queries.length}` }] };
      return { rows: [] };
    },
  };
}

// ==================================================================== A
console.log('== A. Disabled by default ==');
{
  const p = demoAccountPolicy({});
  ok('no env at all → disabled', p.enabled === false, JSON.stringify(p));
  ok('reason explains the default', /disabled by default/i.test(p.reason || ''), p.reason);
  ok('no password is carried when disabled', p.password === null, String(p.password));
}
{
  const p = demoAccountPolicy({ ENABLE_DEMO_ACCOUNTS: 'false', DEMO_ACCOUNT_PASSWORD: STRONG });
  ok('ENABLE_DEMO_ACCOUNTS=false → disabled', p.enabled === false);
}
{
  const p = demoAccountPolicy({ ENABLE_DEMO_ACCOUNTS: 'yes', DEMO_ACCOUNT_PASSWORD: STRONG });
  ok('ambiguous flag value ("yes") is not treated as true', p.enabled === false);
}
{
  const pool = recorderPool();
  const ids = await upsertDemoVendorUsers(pool, [{ jsId: 'x', email: 'x@niva.com' }], demoAccountPolicy({}));
  ok('disabled vendor seeding issues no query', pool.queries.length === 0, `${pool.queries.length} queries`);
  ok('disabled vendor seeding returns no ids', Object.keys(ids).length === 0);
}
{
  const pool = recorderPool();
  const ids = await upsertDemoCustomers(pool, DEMO_CUSTOMER_ACCOUNTS, demoAccountPolicy({}));
  ok('disabled customer seeding issues no query', pool.queries.length === 0, `${pool.queries.length} queries`);
  ok('disabled customer seeding returns no ids', Object.keys(ids).length === 0);
}

// ==================================================================== B
console.log('== B. Production refuses demo accounts ==');
{
  const p = demoAccountPolicy({ NODE_ENV: 'production', ...DEV_ENABLED });
  ok('production + flag on → disabled', p.enabled === false, JSON.stringify(p));
  ok('production is reported explicitly', p.production === true);
  ok('production reason names production', /production/i.test(p.reason || ''), p.reason);
  ok('production never exposes a password', p.password === null);
}
{
  const p = demoAccountPolicy({ NODE_ENV: 'Production ', ...DEV_ENABLED });
  ok('production check is case/whitespace tolerant', p.enabled === false && p.production === true);
}

// ==================================================================== C
console.log('== C. Opt-in is validated before anything is written ==');
{
  const err = throws(() => demoAccountPolicy({ ENABLE_DEMO_ACCOUNTS: 'true' }));
  ok('flag without password throws DemoConfigError', err instanceof DemoConfigError, String(err));
  ok('message names the required variable', /DEMO_ACCOUNT_PASSWORD/.test(err?.message || ''), err?.message);
}
{
  const short = 'x'.repeat(DEMO_MIN_PASSWORD_LENGTH - 1);
  const err = throws(() => demoAccountPolicy({ ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: short }));
  ok(`password shorter than ${DEMO_MIN_PASSWORD_LENGTH} throws`, err instanceof DemoConfigError);
}
{
  const blank = throws(() => demoAccountPolicy({ ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: '' }));
  ok('empty password throws instead of defaulting', blank instanceof DemoConfigError);
}
{
  const p = demoAccountPolicy({ ENABLE_DEMO_ACCOUNTS: '1', DEMO_ACCOUNT_PASSWORD: STRONG });
  ok('flag "1" is accepted as true', p.enabled === true);
  ok('password comes from the environment', p.password === STRONG);
}

// ================================================================= C2
// Batch F: a flag that only exists in backend/.env is not an opt-in.
// `shellKeys` is what the caller saw BEFORE dotenv merged the file.
console.log('== C2. Opt-in must come from the run, not from backend/.env ==');
{
  const fromEnvFile = demoAccountPolicy(
    { ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: STRONG },
    { shellKeys: new Set(['PATH', 'DEMO_ACCOUNT_PASSWORD']) },
  );
  ok('flag present only via .env → disabled', fromEnvFile.enabled === false, JSON.stringify(fromEnvFile));
  ok('the refusal names backend/.env', /backend\/\.env/.test(fromEnvFile.reason || ''), fromEnvFile.reason);
  ok('no password is carried when refused this way', fromEnvFile.password === null);
  ok('the request is still reported (so the caller can warn)', fromEnvFile.requested === true);
}
{
  const fromShell = demoAccountPolicy(
    { ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: STRONG },
    { shellKeys: new Set(['PATH', 'ENABLE_DEMO_ACCOUNTS', 'DEMO_ACCOUNT_PASSWORD']) },
  );
  ok('flag exported in the shell → enabled', fromShell.enabled === true, JSON.stringify(fromShell));
  ok('the shell path still enforces the password rule', fromShell.password === STRONG);
}
{
  const prodShell = demoAccountPolicy(
    { NODE_ENV: 'production', ENABLE_DEMO_ACCOUNTS: 'true', DEMO_ACCOUNT_PASSWORD: STRONG },
    { shellKeys: new Set(['NODE_ENV', 'ENABLE_DEMO_ACCOUNTS', 'DEMO_ACCOUNT_PASSWORD']) },
  );
  ok('production refuses even an explicit shell opt-in', prodShell.enabled === false && prodShell.production === true);
  ok('production reports the attempt so the seed can exit non-zero', prodShell.requested === true);
}
{
  const missingPassword = throws(() => demoAccountPolicy(
    { ENABLE_DEMO_ACCOUNTS: 'true' },
    { shellKeys: new Set(['ENABLE_DEMO_ACCOUNTS']) },
  ));
  ok('shell opt-in without a password fails closed', missingPassword instanceof DemoConfigError);
}
{
  // A .env carrying the flag must not rescue a missing shell flag, and must
  // not be allowed to seed on its own either.
  const envOnly = demoAccountPolicy(
    { ENABLE_DEMO_ACCOUNTS: 'false' },
    { shellKeys: new Set(['PATH']) },
  );
  ok('flag explicitly false stays disabled', envOnly.enabled === false && envOnly.requested === false);
}

// ==================================================================== D
console.log('== D. Enabled seeding writes hashed, role-correct accounts ==');
{
  const policy = demoAccountPolicy(DEV_ENABLED);
  const pool = recorderPool();
  const accounts = Object.entries(DEMO_VENDOR_EMAILS).map(([jsId, email]) => ({
    jsId, email, fullName: `Owner ${jsId}`, phone: null,
  }));
  const ids = await upsertDemoVendorUsers(pool, accounts, policy);

  ok('one insert per demo vendor (4)', pool.queries.length === 4, `${pool.queries.length}`);
  ok('ids are returned per jsId', Object.keys(ids).length === 4);
  ok('inserts users as role vendor', pool.queries.every((q) => /'vendor'/.test(q.sql)));
  ok('insert is an upsert on email', pool.queries.every((q) => /on conflict \(email\) do update/i.test(q.sql)));

  const hash = pool.queries[0].params[1];
  ok('stored value is a bcrypt hash, not the password', /^\$2[aby]\$/.test(String(hash)), String(hash).slice(0, 7));
  ok('hash verifies against the environment password', await bcrypt.compare(STRONG, hash));
  ok('hash does not verify against a guessed default', !(await bcrypt.compare('guess-the-demo-password', hash)));
  ok('no query parameter contains the plaintext password',
    pool.queries.every((q) => !q.params.includes(STRONG)));
  ok('every account uses the environment password',
    (await Promise.all(pool.queries.map((q) => bcrypt.compare(STRONG, q.params[1])))).every(Boolean));
}
{
  const policy = demoAccountPolicy(DEV_ENABLED);
  const pool = recorderPool();
  const ids = await upsertDemoCustomers(pool, DEMO_CUSTOMER_ACCOUNTS, policy);

  ok('one insert per demo customer (3)', pool.queries.length === 3, `${pool.queries.length}`);
  ok('ids are returned per email', Object.keys(ids).length === 3);
  ok('customers are never given a privileged role',
    pool.queries.every((q) => /'customer'/.test(q.sql) && !/'vendor'|'admin'/.test(q.sql)));
  ok('customer hash verifies against the environment password',
    await bcrypt.compare(STRONG, pool.queries[0].params[1]));
}

// ==================================================================== E
console.log('== E. No published password in seeds, docs or tooling ==');
// Assembled rather than written out, so this file does not itself carry the
// credential it is looking for (a plain-text scan of the repo would find it).
const PUBLISHED = new RegExp(["demo", "1234"].join("") + "|" + ["admin", "1234"].join(""));
{
  const seed = read('database/seeds/seed.mjs');
  ok('seed.mjs contains no demo password literal', !PUBLISHED.test(seed));
  ok('seed.mjs has no hardcoded credential table', !/VENDOR_CREDENTIALS/.test(seed));
  // Batch F: the policy is resolved with the PRE-dotenv shell key set, so a
  // flag that only exists in backend/.env cannot enable demo accounts.
  ok('seed.mjs resolves the shared policy with the shell env snapshot',
    /demoAccountPolicy\(process\.env, \{ shellKeys: SHELL_ENV_KEYS \}\)/.test(seed)
    && /from '\.\/demoAccounts\.mjs'/.test(seed));
  ok('the shell snapshot is taken before .env is loaded',
    seed.indexOf('const SHELL_ENV_KEYS') < seed.indexOf('dotenv.config('));
  ok('policy is resolved before vendors are seeded',
    seed.indexOf('demoAccountPolicy(process.env') < seed.indexOf('await seedVendors(policy)'));
  ok('vendor seeding is gated on the policy', /async function seedVendors\(policy\)[\s\S]{0,220}if \(!policy\.enabled\)/.test(seed));
  ok('reviewer seeding is gated on the policy', /async function seedPlantReviews\(policy\)[\s\S]{0,220}if \(!policy\.enabled\)/.test(seed));
  ok('no output interpolates a password or hash value', !printsSecretValue(seed));
  ok('misconfiguration aborts before writing', /catch \(err\)[\s\S]{0,120}process\.exit\(1\)/.test(seed));
}
{
  const legacy = read('database/seeds/legacy-supabase-seed.mjs');
  ok('legacy seed has no password literal', !PUBLISHED.test(legacy));
  ok('legacy seed imports the shared policy', /demoAccountPolicy/.test(legacy));
  ok('legacy seed no longer defines its own credential table', !/VENDOR_CREDENTIALS/.test(legacy));
  ok('legacy seed prints no password', !/\$\{c\.password\}|creds\.password/.test(legacy));
}
{
  const compliance = read('database/seeds/demoAccounts.mjs');
  ok('policy module contains no password literal', !PUBLISHED.test(compliance));
  ok('policy module only accepts the flag value "true"/"1"', /\['true', '1'\]/.test(compliance));
  // Production must short-circuit BEFORE any enabling path, including the new
  // shell-only opt-in gate. (The flag is still read once above the branch, to
  // report whether the operator attempted it.)
  ok('policy module refuses production before any enabling gate',
    compliance.indexOf("nodeEnv === 'production'")
      < compliance.indexOf('if (requested && shellKeys')
    && compliance.indexOf("nodeEnv === 'production'") < compliance.indexOf('const password ='));
}
{
  const rootReadme = read('README.md');
  const backendReadme = read('backend/README.md');
  ok('README publishes no demo password', !PUBLISHED.test(rootReadme));
  ok('backend README publishes no demo password', !PUBLISHED.test(backendReadme));
  ok('README documents the opt-in variable', /ENABLE_DEMO_ACCOUNTS/.test(rootReadme) && /DEMO_ACCOUNT_PASSWORD/.test(rootReadme));
  ok('backend README documents the opt-in variable', /ENABLE_DEMO_ACCOUNTS/.test(backendReadme));
  ok('backend README no longer claims the first signup becomes admin',
    !/First account on an empty DB becomes admin/i.test(backendReadme));
}
{
  const tool = read('backend/scripts/demo-accounts.mjs');
  ok('operator tool offers list/rotate/disable', ['list', 'rotate', 'disable'].every((a) => new RegExp(`'${a}'`).test(tool)));
  ok('operator tool requires confirmation unless --yes', /Type "\$\{phrase\}" to confirm/.test(tool));
  ok('operator tool refuses admin accounts', /refuseAdmins/.test(tool) && /create-admin\.mjs/.test(tool));
  ok('operator tool never accepts the password on argv', !/argv[\s\S]{0,80}password/i.test(tool) && /DEMO_NEW_PASSWORD/.test(tool));
  ok('operator tool never interpolates a password or hash value', !printsSecretValue(tool));
}
{
  const envExample = read('backend/.env.example');
  ok('.env.example documents the demo variables', /ENABLE_DEMO_ACCOUNTS/.test(envExample) && /DEMO_ACCOUNT_PASSWORD/.test(envExample));
  ok('.env.example enables nothing by default', /ENABLE_DEMO_ACCOUNTS=\s*$/m.test(envExample) || /ENABLE_DEMO_ACCOUNTS=\n/.test(envExample) || /#\s*ENABLE_DEMO_ACCOUNTS/.test(envExample));
}

// ==================================================================== F
console.log('== F. Read-only reporting helpers ==');
// The API suites and the e2e script sign in as the seeded demo vendor. They
// must read that password from the environment only — a literal or a `||`
// fallback would quietly restore a published default (and hide a missing
// configuration). `${DEMO_ACCOUNT_PASSWORD:-}` in the shell is an empty-check,
// not a default, so only a non-empty fallback is flagged.
{
  const clients = [
    'backend/test/auth-security.test.mjs', 'backend/test/orders-api.test.mjs',
    'backend/test/services-api.test.mjs', 'backend/test/tracking-api.test.mjs',
    'backend/test/demoCredentials.mjs', 'backend/e2e_test.sh',
  ];
  const sources = clients.map((f) => read(f));
  ok('API suites and e2e contain no published password literal',
    sources.every((s) => !PUBLISHED.test(s)));
  const fallback = /(?:DEMO_ACCOUNT|ADMIN)_PASSWORD\s*(?:\|\||:-)\s*[^}\s]/;
  ok('API suites and e2e define no password fallback',
    sources.every((s) => !fallback.test(s)),
    clients.filter((f, i) => fallback.test(sources[i])).join(', '));
}

{
  const described = describeDemoAccounts();
  ok('describeDemoAccounts lists 7 logins', described.length === 7, `${described.length}`);
  ok('descriptions carry no password field', described.every((d) => !('password' in d)));
  ok('email list matches the described accounts', DEMO_ACCOUNT_EMAILS.length === 7);
  const lines = demoAccountSummaryLines();
  ok('summary lines mention the variable, not a value', lines.every((l) => /DEMO_ACCOUNT_PASSWORD/.test(l) && !PUBLISHED.test(l)));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
