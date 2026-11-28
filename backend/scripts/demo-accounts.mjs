#!/usr/bin/env node
// =====================================================================
//  NIVA — operator tool for seeded DEMO accounts
//
//  Demo accounts are created only when ENABLE_DEMO_ACCOUNTS=true (see
//  database/seeds/demoAccounts.mjs). Older databases may still hold the
//  accounts created with the previously published demo password. This
//  script is the supported way to retire or re-key them — it is an operator
//  action, not an HTTP endpoint, and it never prints a password or a hash.
//
//  Usage:
//    node backend/scripts/demo-accounts.mjs list
//    node backend/scripts/demo-accounts.mjs rotate <email> [--yes]
//    node backend/scripts/demo-accounts.mjs disable <email> [--yes]
//    node backend/scripts/demo-accounts.mjs disable --all [--yes]
//
//  `list` is read-only. `rotate` / `disable` change ONE user row each and
//  require an explicit confirmation (type the action + email, or pass --yes
//  for scripted runs). Neither deletes data: no order, booking, listing or
//  storefront row is touched.
//
//  Passwords:
//    • rotate takes the new password from DEMO_NEW_PASSWORD, or prompts for
//      it. It is never read from the command line, where argv would end up in
//      shell history and process listings.
//    • disable overwrites the hash with a random, discarded secret, so the
//      old (published) password can no longer sign in.
// =====================================================================
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { DEMO_ACCOUNT_EMAILS } from '../../database/seeds/demoAccounts.mjs';

const MIN_PASSWORD = 8;
const ADMIN_MIN_PASSWORD = 12;

const args = process.argv.slice(2);
const action = args.find((a) => !a.startsWith('--')) ?? '';
const wantAll = args.includes('--all');
const skipConfirm = args.includes('--yes');
const target = args.slice(1).find((a) => !a.startsWith('--')) ?? null;

function usage(code = 1) {
  const text = [
    'Usage:',
    '  node backend/scripts/demo-accounts.mjs list',
    '  node backend/scripts/demo-accounts.mjs rotate <email> [--yes]',
    '  node backend/scripts/demo-accounts.mjs disable <email> [--yes]',
    '  node backend/scripts/demo-accounts.mjs disable --all [--yes]',
  ].join('\n');
  (code === 0 ? console.log : console.error)(text);
  process.exit(code);
}

if (!['list', 'rotate', 'disable'].includes(action)) usage();
if (action !== 'list' && !wantAll && !target) usage();

// Same guardrail as create-admin.mjs: never fall back to the embedded
// development database — not in production, and not silently in development
// either. The operator names the database this script is allowed to modify.
if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL is required — Batch I2d removed the silent localhost fallback (see database/README.md).');
  process.exit(1);
}

const { pool } = await import('../src/db.js');

// Emails are shown as configured; they are not secrets (they are published
// demo addresses). Passwords and hashes never are.
const redact = (email) => {
  const [name, domain] = String(email).split('@');
  const head = name.slice(0, 2);
  return `${head}${'*'.repeat(Math.max(name.length - 2, 2))}@${domain}`;
};

async function loadUsers() {
  const { rows } = await pool.query(
    `select u.id, u.email, u.role, u.full_name, u.created_at,
            (select v.slug from vendors v where v.user_id = u.id) as vendor_slug
       from users u
      where u.email = any($1::text[])
      order by u.role, u.email`,
    [DEMO_ACCOUNT_EMAILS],
  );
  return rows;
}

async function list() {
  const rows = await loadUsers();
  const scanned = await pool.query(
    `select count(*)::int as n from users where email like '%@niva.com' or email like '%@example.com'`,
  );
  console.log('Seeded demo accounts (passwords never shown):');
  if (!rows.length) {
    console.log('  (none of the known demo addresses exist in this database)');
  } else {
    for (const r of rows) {
      const storefront = r.vendor_slug ? `  storefront: ${r.vendor_slug}` : '';
      console.log(`  ${r.role.padEnd(8)} ${r.email.padEnd(28)} created ${String(r.created_at).slice(0, 10)}${storefront}`);
    }
  }
  console.log(`\nKnown demo addresses: ${DEMO_ACCOUNT_EMAILS.length} · present here: ${rows.length}`);
  console.log(`All @niva.com / @example.com accounts in this database: ${scanned.rows[0].n}`);
  console.log('\nIf any of these accounts should not be usable, run:');
  console.log('  node backend/scripts/demo-accounts.mjs disable --all');
  console.log('No changes were made (list is read-only).');
}

async function confirm(question, phrase) {
  if (skipConfirm) return true;
  const rl = readline.createInterface({ input, output });
  const answer = await rl.question(`${question}\nType "${phrase}" to confirm: `);
  rl.close();
  return answer.trim() === phrase;
}

async function resolveTargets() {
  if (wantAll) {
    const rows = await loadUsers();
    if (!rows.length) {
      console.error('No known demo accounts exist in this database — nothing to do.');
      await pool.end();
      process.exit(0);
    }
    return rows;
  }
  const email = target.trim().toLowerCase();
  const { rows } = await pool.query(
    `select u.id, u.email, u.role,
            (select v.slug from vendors v where v.user_id = u.id) as vendor_slug
       from users u where u.email = $1`,
    [email],
  );
  if (!rows[0]) {
    console.error(`No user with email ${email}.`);
    await pool.end();
    process.exit(1);
  }
  return rows;
}

function refuseAdmins(rows) {
  const admins = rows.filter((r) => r.role === 'admin');
  if (admins.length) {
    console.error('Refusing to change administrator accounts with this tool:');
    for (const a of admins) console.error(`  ${a.email}`);
    console.error('Admin lifecycle is handled by backend/scripts/create-admin.mjs.');
    return true;
  }
  return false;
}

async function rotate() {
  const rows = await resolveTargets();
  if (refuseAdmins(rows)) { await pool.end(); process.exit(1); }

  const emails = rows.map((r) => r.email).join(', ');
  if (!(await confirm(`Rotate the password for: ${emails}`, `ROTATE ${wantAll ? '--all' : emails}`))) {
    console.log('Cancelled — nothing was changed.');
    await pool.end();
    return;
  }

  let password = process.env.DEMO_NEW_PASSWORD;
  if (!password) {
    const rl = readline.createInterface({ input, output });
    password = await rl.question('New password (min 8 chars): ');
    rl.close();
  }
  const minimum = rows.some((r) => r.role === 'admin') ? ADMIN_MIN_PASSWORD : MIN_PASSWORD;
  if (!password || password.length < minimum) {
    console.error(`Password must be at least ${minimum} characters. Nothing was changed.`);
    await pool.end();
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 10);
  for (const r of rows) {
    await pool.query('update users set password_hash = $1, updated_at = now() where id = $2', [hash, r.id]);
    console.log(`✓ password rotated for ${r.email}`);
  }
  console.log('New password: the value you supplied (never stored in this repo, never printed by this tool).');
}

async function disable() {
  const rows = await resolveTargets();
  if (refuseAdmins(rows)) { await pool.end(); process.exit(1); }

  const emails = rows.map((r) => r.email).join(', ');
  const vendorOwned = rows.filter((r) => r.vendor_slug);
  console.log(`About to make these accounts unable to sign in: ${emails}`);
  if (vendorOwned.length) {
    console.log('Their storefronts stay in place, but the accounts lose vendor access:');
    for (const r of vendorOwned) console.log(`  ${r.email} → storefront ${r.vendor_slug}`);
  }
  console.log('Effect per account: role → customer (never higher) and password_hash replaced by a random secret.');

  if (!(await confirm('Proceed?', `DISABLE ${wantAll ? '--all' : emails}`))) {
    console.log('Cancelled — nothing was changed.');
    await pool.end();
    return;
  }

  for (const r of rows) {
    // A 48-byte random secret that is generated, hashed and discarded: the
    // account keeps a valid bcrypt hash (no schema change, no NULL) but no
    // known password can ever match it.
    const discarded = randomBytes(48).toString('hex');
    const hash = await bcrypt.hash(discarded, 10);
    await pool.query(
      `update users set password_hash = $1, role = 'customer', updated_at = now() where id = $2`,
      [hash, r.id],
    );
    console.log(`✓ disabled ${r.email} (now: customer, password unusable)`);
  }
  console.log('\nRe-enable a vendor deliberately with POST /api/vendors or an admin action.');
  console.log('To give an account a usable password again: node backend/scripts/demo-accounts.mjs rotate <email>');
}

try {
  if (action === 'list') await list();
  else if (action === 'rotate') await rotate();
  else await disable();
} catch (err) {
  console.error('Failed:', err?.message || err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
