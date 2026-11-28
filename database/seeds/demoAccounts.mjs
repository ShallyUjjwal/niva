#!/usr/bin/env node
// =====================================================================
//  NIVA — demo-account policy (shared by every seed script)
// =====================================================================
//  Demo accounts are DEVELOPMENT data, and a published demo password used
//  to be seeded by every run — so anyone reading the repo could sign in as
//  a vendor (or, before Phase 12, as the platform admin) on any seeded
//  environment. This module is the single place that decides whether demo
//  accounts may be created at all:
//
//    • Disabled by default. Creating them requires ENABLE_DEMO_ACCOUNTS=true
//      set FOR THAT RUN (shell/command line) — a value that only exists in
//      backend/.env is refused, because a copied .env is not an opt-in.
//    • The password ALWAYS comes from DEMO_ACCOUNT_PASSWORD. There is no
//      default, no fallback and no literal in this file or any caller.
//    • NODE_ENV=production refuses creation even when the flag is set — a
//      copied .env or a leftover CI variable can never publish a demo login.
//    • Nothing here prints a password; callers log the email only.
//
//  Usage from a seed script:
//      const policy = demoAccountPolicy();      // never throws when disabled
//      if (!policy.enabled) { log(policy.reason); return; }
//      const ids = await upsertDemoVendorUsers(pool, accounts, policy);
// =====================================================================

import bcrypt from 'bcryptjs';

// Emails only — these are labels, not credentials. The password for every
// account is whatever the operator puts in DEMO_ACCOUNT_PASSWORD.
export const DEMO_VENDOR_EMAILS = {
  'green-leaf-nursery': 'greenleaf@niva.com',
  'urban-plants-co': 'urbanplants@niva.com',
  'garden-house': 'gardenhouse@niva.com',
  'the-potting-shed': 'pottingshed@niva.com',
};

export const DEMO_CUSTOMER_ACCOUNTS = [
  { email: 'asha@example.com', fullName: 'Asha Verma' },
  { email: 'karan@example.com', fullName: 'Karan Malhotra' },
  { email: 'meera@example.com', fullName: 'Meera Iyer' },
];

// Every address above, for operator tooling and read-only audits.
export const DEMO_ACCOUNT_EMAILS = [
  ...Object.values(DEMO_VENDOR_EMAILS),
  ...DEMO_CUSTOMER_ACCOUNTS.map((c) => c.email),
];

// Matches the auth API's minimum (POST /api/auth/signup rejects < 8 chars).
export const DEMO_MIN_PASSWORD_LENGTH = 8;

// Thrown only when the operator explicitly opted in but configured it
// wrongly. A missing flag is NOT an error — it is the normal, safe state.
export class DemoConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DemoConfigError';
  }
}

const isTrue = (value) => ['true', '1'].includes(String(value ?? '').trim().toLowerCase());

// Resolves the policy for a given environment. Pass an env object explicitly
// in tests; production callers use the process environment.
//
// `shellKeys`, when given, is the set of variable NAMES that were present in
// the operator's shell BEFORE backend/.env was merged in. Opting in through a
// .env file is not an action the operator took on this run, so it is reported
// as not-enabled — see the module header.
//
// Returns { enabled, production, requested, reason, password }:
//   enabled: false → create nothing; `reason` explains why (safe to log).
//   enabled: true  → `password` is the operator-supplied demo password.
export function demoAccountPolicy(env = process.env, { shellKeys = null } = {}) {
  const nodeEnv = String(env.NODE_ENV ?? '').trim().toLowerCase();
  const requested = isTrue(env.ENABLE_DEMO_ACCOUNTS);

  // Checked BEFORE the flag: an accidentally-enabled flag in production is
  // refused, not honoured. `requested` lets the caller exit non-zero on what
  // is a misconfiguration rather than a preference.
  if (nodeEnv === 'production') {
    return {
      enabled: false,
      production: true,
      requested,
      password: null,
      reason: 'NODE_ENV=production — demo account seeding is refused in production, '
        + 'even if ENABLE_DEMO_ACCOUNTS is set.',
    };
  }

  // A flag that only exists in backend/.env is NOT an explicit opt-in for
  // this run: .env files get copied, committed by mistake and left behind.
  if (requested && shellKeys && !shellKeys.has('ENABLE_DEMO_ACCOUNTS')) {
    return {
      enabled: false,
      production: false,
      requested: true,
      password: null,
      reason: 'ENABLE_DEMO_ACCOUNTS came from backend/.env — demo accounts must be '
        + 'enabled on the command line (or exported in the shell) for the run that creates them.',
    };
  }

  if (!requested) {
    return {
      enabled: false,
      production: false,
      requested: false,
      password: null,
      reason: 'demo accounts are disabled by default (ENABLE_DEMO_ACCOUNTS is not "true")',
    };
  }

  const password = typeof env.DEMO_ACCOUNT_PASSWORD === 'string' ? env.DEMO_ACCOUNT_PASSWORD : '';
  if (password.length < DEMO_MIN_PASSWORD_LENGTH) {
    // Opting in without a usable password is a configuration mistake: fail
    // loudly instead of silently seeding a guessable default.
    throw new DemoConfigError(
      `ENABLE_DEMO_ACCOUNTS=true requires DEMO_ACCOUNT_PASSWORD with at least `
      + `${DEMO_MIN_PASSWORD_LENGTH} characters. No default password is ever used.`,
    );
  }

  return { enabled: true, production: false, requested: true, password, reason: null };
}

// Accounts an operator can log in with once (and only once) demo seeding has
// been enabled. Passwords are never included, so this is safe to log.
export function describeDemoAccounts() {
  return [
    ...Object.entries(DEMO_VENDOR_EMAILS).map(([jsId, email]) => ({ email, role: 'vendor', jsId })),
    ...DEMO_CUSTOMER_ACCOUNTS.map((c) => ({ email: c.email, role: 'customer', jsId: null })),
  ];
}

// ---------------------------------------------------------------------------
// Seeding helpers. They take an explicit pool so tests can pass a recorder
// stub and assert behaviour without touching a real database.
// ---------------------------------------------------------------------------

// accounts: [{ jsId, email, fullName, phone? }]
// Returns { [jsId]: userId }.
export async function upsertDemoVendorUsers(pool, accounts, policy) {
  if (!policy?.enabled) return {};
  const passwordHash = await bcrypt.hash(policy.password, 10);
  const idsByJsId = {};

  for (const account of accounts) {
    const { rows } = await pool.query(
      `insert into users (email, password_hash, role, full_name, phone)
       values ($1, $2, 'vendor', $3, $4)
       on conflict (email) do update set full_name = excluded.full_name
       returning id`,
      [account.email, passwordHash, account.fullName ?? null, account.phone ?? null],
    );
    idsByJsId[account.jsId] = rows[0].id;
  }

  return idsByJsId;
}

// accounts: [{ email, fullName }]
// Returns { [email]: userId }.
export async function upsertDemoCustomers(pool, accounts, policy) {
  if (!policy?.enabled) return {};
  const passwordHash = await bcrypt.hash(policy.password, 10);
  const idsByEmail = {};

  for (const account of accounts) {
    const { rows } = await pool.query(
      `insert into users (email, password_hash, role, full_name)
       values ($1, $2, 'customer', $3)
       on conflict (email) do update set full_name = excluded.full_name
       returning id`,
      [account.email, passwordHash, account.fullName ?? null],
    );
    idsByEmail[account.email] = rows[0].id;
  }

  return idsByEmail;
}

// One-line, password-free summary for a seed script's closing output.
export function demoAccountSummaryLines() {
  return describeDemoAccounts().map(({ email, role }) =>
    `   ${role.padEnd(8)} ${email}   (password = DEMO_ACCOUNT_PASSWORD)`);
}
