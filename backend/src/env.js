// Batch I3-A — the single place the backend loads its .env file.
//
// Previously both entrypoints used `import 'dotenv/config'`, which resolves
// `.env` against process.cwd(). That works through the npm scripts (npm runs a
// workspace script with cwd=backend/), but `node backend/src/index.js` from the
// repository root silently found no .env at all: the app failed on a missing
// secret (safe, but confusing) and the development launcher fell back to a
// PUBLICLY KNOWN signing secret instead (forgeable tokens).
//
// This module resolves the file relative to its own location, so every entry
// path — `npm start`, `npm run start:external-db`, `node src/index.js`,
// `node backend/src/index.js` — loads the same backend/.env.
//
// Importing this module has the side effect of loading the file, and it must be
// imported BEFORE any module that reads process.env at import time (app.js,
// db.js, middleware/auth.js). `dotenv` never overrides variables that are
// already set, so a shell-provided value still wins over the file.
import { config } from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The historical development secret. It is published in this repository's
// history, so it must never sign a real token. It is kept ONLY so start-up can
// recognise and refuse it; nothing may ever assign it to process.env.
export const PUBLIC_DEV_SECRET = 'niva-dev-secret-do-not-use-in-production';

// NIVA_ENV_FILE exists so the test suite can point the loader at a fixture
// (or at an empty file) instead of reading, and depending on, the developer's
// real backend/.env. It is a local-development escape hatch, never a
// production input.
export function loadBackendEnv() {
  const file = process.env.NIVA_ENV_FILE || path.join(BACKEND_ROOT, '.env');
  config({ path: file, quiet: true });
  return file;
}

loadBackendEnv();

/**
 * Development-only fallback for a missing JWT_SECRET.
 *
 * The embedded development launcher used to install the public literal here.
 * Any token signed with that string is forgeable by anyone who has read this
 * repository, so a missing .env now yields a random per-run secret instead:
 * zero-configuration local development still works, but a stolen token is
 * worthless the moment the process restarts.
 *
 * @returns {'configured'|'generated'}
 */
export function applyDevelopmentSecretFallback(env = process.env) {
  if (env.JWT_SECRET) return 'configured';
  env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  return 'generated';
}
