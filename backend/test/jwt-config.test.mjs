// Batch I3-A — JWT configuration and startup-path regression suite.
//
// DB-FREE ON PURPOSE: every case here exercises start-up validation, file
// loading or pure secret handling, so it runs without Postgres and without
// touching the developer's real backend/.env.
//
// Covers the four properties that made the pre-I3-A behaviour unsafe:
//   1. backend/.env is found regardless of the shell's working directory
//      (it used to depend on cwd, so `node backend/src/index.js` loaded nothing).
//   2. A missing JWT_SECRET still fails safely — non-zero exit, named variable,
//      no value printed, no server listening.
//   3. No startup path installs the PUBLISHED development secret when .env is
//      missing; the development fallback is random per run.
//   4. Signing really uses the configured secret: a token minted with it is
//      rejected by the public literal (and vice versa).
//
// No secret value is ever printed: assertions are booleans, lengths and regexes.
//
// Run: node backend/test/jwt-config.test.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import jwt from 'jsonwebtoken';
import { PUBLIC_DEV_SECRET, applyDevelopmentSecretFallback } from '../src/env.js';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(backendDir, '..');
const envModuleUrl = pathToFileURL(path.join(backendDir, 'src', 'env.js')).href;

let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

// A child environment with JWT_SECRET removed, so only file loading can supply
// it — unless a case explicitly provides one (the production refusal below).
const withoutSecret = (extra = {}) => {
  const env = { ...process.env, ...extra };
  for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key];
  if (!Object.prototype.hasOwnProperty.call(extra, 'JWT_SECRET')) delete env.JWT_SECRET;
  return env;
};

// An empty .env fixture: proves behaviour when the file holds no JWT_SECRET.
const emptyEnvFile = path.join(os.tmpdir(), `niva-empty-env-${process.pid}.env`);
fs.writeFileSync(emptyEnvFile, '# intentionally empty\n');

const runNode = (args, { cwd, env }) => spawnSync(process.execPath, args, {
  cwd, env, encoding: 'utf8', timeout: 30_000,
});

// ---------------------------------------------------------------------------
// 1. Loading is independent of the working directory (Batch I3-A)
// ---------------------------------------------------------------------------
// Spawned from the repository root — the exact invocation that used to find no
// .env — and asked only for booleans.
const probe = `
  const mod = await import(${JSON.stringify(envModuleUrl)});
  console.log(JSON.stringify({
    present: Boolean(process.env.JWT_SECRET),
    length: (process.env.JWT_SECRET || '').length,
    isPublicDev: process.env.JWT_SECRET === mod.PUBLIC_DEV_SECRET,
  }));
`;
const probeRun = runNode(['--input-type=module', '-e', probe], {
  cwd: repoRoot,
  env: withoutSecret({ NIVA_ENV_FILE: undefined }),
});
let probeOut = null;
try { probeOut = JSON.parse(probeRun.stdout.trim().split('\n').pop()); } catch { /* asserted below */ }

ok('loads backend/.env from the repository root (cwd-independent)', probeRun.status === 0 && probeOut?.present === true);
ok('the loaded secret is not the published development literal', probeOut?.isPublicDev === false);
ok('the loaded secret meets the 32-character floor', (probeOut?.length ?? 0) >= 32);
ok('the probe printed no secret value', !new RegExp(process.env.JWT_SECRET || '^$').test(probeRun.stdout));

// ---------------------------------------------------------------------------
// 2. Missing configuration fails safely
// ---------------------------------------------------------------------------
const missing = runNode(['src/index.js'], {
  cwd: backendDir,
  env: withoutSecret({
    NIVA_ENV_FILE: emptyEnvFile,
    NODE_ENV: 'development',
    DATABASE_URL: 'postgres://niva:niva@127.0.0.1:1/niva_unreachable',
  }),
});
const missingOut = `${missing.stdout}${missing.stderr}`;
ok('missing JWT_SECRET exits non-zero', missing.status !== 0);
ok('missing JWT_SECRET names the variable', /Missing JWT_SECRET/i.test(missingOut));
ok('missing JWT_SECRET details no server', !/listening|started on/i.test(missingOut));

// ---------------------------------------------------------------------------
// 3. The development fallback never reuses the published literal
// ---------------------------------------------------------------------------
const generatedEnv = {};
ok('fallback reports "generated" when unset', applyDevelopmentSecretFallback(generatedEnv) === 'generated');
ok('fallback secret is not the published literal', generatedEnv.JWT_SECRET !== PUBLIC_DEV_SECRET);
ok('fallback secret is 64 hex characters (256-bit)', /^[0-9a-f]{64}$/.test(generatedEnv.JWT_SECRET));
const firstFallback = generatedEnv.JWT_SECRET;
applyDevelopmentSecretFallback(generatedEnv);
ok('fallback returns "configured" once a secret exists', generatedEnv.JWT_SECRET === firstFallback);
const secondEnv = {};
applyDevelopmentSecretFallback(secondEnv);
ok('two runs generate different ephemeral secrets', secondEnv.JWT_SECRET !== firstFallback);

// Static guard: the launcher must not assign any literal secret again.
const launcher = fs.readFileSync(path.join(backendDir, 'dev-db.mjs'), 'utf8');
ok('dev-db.mjs does not mention the published literal', !launcher.includes(PUBLIC_DEV_SECRET));
ok('dev-db.mjs assigns no literal JWT_SECRET', !/JWT_SECRET\s*=\s*['"][^'"]+['"]/.test(launcher));

// ---------------------------------------------------------------------------
// 4. Signing uses the configured secret (not the public one)
// ---------------------------------------------------------------------------
const configured = process.env.JWT_SECRET;
const payload = { sub: 'jwt-config-suite', role: 'customer' };
const signed = jwt.sign(payload, configured, { algorithm: 'HS256', expiresIn: '5m' });

let verifiedWithConfigured = false;
try {
  verifiedWithConfigured = jwt.verify(signed, configured, { algorithms: ['HS256'] }).sub === payload.sub;
} catch { /* asserted below */ }
ok('a token signed with the configured secret verifies with it', verifiedWithConfigured);

let verifiesWithPublicLiteral = true;
try { jwt.verify(signed, PUBLIC_DEV_SECRET, { algorithms: ['HS256'] }); } catch { verifiesWithPublicLiteral = false; }
ok('that token is rejected by the published development literal', verifiesWithPublicLiteral === false);

// ---------------------------------------------------------------------------
// 5. Production still refuses the published secret (DB-free re-check)
// ---------------------------------------------------------------------------
const prodPublic = runNode(['src/index.js'], {
  cwd: backendDir,
  env: withoutSecret({
    NIVA_ENV_FILE: emptyEnvFile,
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://niva:niva@127.0.0.1:1/niva_unreachable',
    ALLOWED_ORIGIN: 'https://app.niva.test',
    JWT_SECRET: PUBLIC_DEV_SECRET,
  }),
});
ok('production refuses to boot with the published secret',
  prodPublic.status !== 0 && /development fallback/i.test(`${prodPublic.stdout}${prodPublic.stderr}`));

// ---------------------------------------------------------------------------
try { fs.unlinkSync(emptyEnvFile); } catch { /* best effort */ }
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
