#!/usr/bin/env node
// =====================================================================
//  NIVA — operator-controlled ADMIN bootstrap
//
//  Public signup can no longer create admins (see auth.routes.js). This
//  script is the ONE supported way to provision an administrator:
//
//    DATABASE_URL=postgres://… node backend/scripts/create-admin.mjs <email>
//
//  Behaviour:
//    • Promotes an EXISTING user to the admin role.
//    • With --create, also creates the account (password is prompted
//      interactively or taken from ADMIN_PASSWORD — never argv, never logged).
//    • Refuses to run when NODE_ENV=production AND no DATABASE_URL is set
//      (it never falls back to the embedded dev database by accident).
//    • Prints only the email + new role; never prints password hashes.
//
//  This is a deployment-time operator action, not an HTTP endpoint.
// =====================================================================
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

// argv[0] is the node binary and argv[1] is THIS SCRIPT PATH — searching all
// of argv matched the script name first, so every invocation printed usage
// and exited 1. Only the user-supplied arguments (argv[2:]) count.
const args = process.argv.slice(2);
const emailArg = args.find((a) => !a.startsWith('--'));
const wantCreate = args.includes('--create');

if (!emailArg || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailArg)) {
  console.error('Usage: node backend/scripts/create-admin.mjs <email> [--create]');
  process.exit(1);
}

// Batch I2d: never fall back to the embedded development database — not in
// production, and not silently in development either. The operator names the
// database this script is allowed to modify.
if (!process.env.DATABASE_URL) {
  console.error('✗ DATABASE_URL is required — Batch I2d removed the silent localhost fallback (see database/README.md).');
  process.exit(1);
}

const { pool } = await import('../src/db.js');

const email = emailArg.toLowerCase();
const { rows: existing } = await pool.query('select id, role from users where email = $1', [email]);

let password = process.env.ADMIN_PASSWORD;
if (!existing[0] && !wantCreate) {
  console.error(`No user ${email}. Re-run with --create to create the account.`);
  await pool.end();
  process.exit(1);
}
if (!existing[0] && wantCreate && !password) {
  const rl = readline.createInterface({ input, output });
  password = await rl.question('Password for the new admin (min 12 chars): ');
  rl.close();
}
if (!existing[0] && (!password || password.length < 12)) {
  console.error('Admin passwords must be at least 12 characters (or set ADMIN_PASSWORD).');
  await pool.end();
  process.exit(1);
}

if (existing[0]) {
  await pool.query("update users set role = 'admin' where id = $1", [existing[0].id]);
  console.log(`✓ ${email} is now an admin (was: ${existing[0].role}).`);
} else {
  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `insert into users (email, password_hash, role, full_name) values ($1, $2, 'admin', $3)`,
    [email, hash, email.split('@')[0]],
  );
  console.log(`✓ admin account created for ${email}.`);
}

await pool.end();
