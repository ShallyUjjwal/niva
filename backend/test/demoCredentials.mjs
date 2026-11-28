// Shared demo-vendor login for the API suites.
//
// The seeded demo vendor's password is deliberately NOT in the repository.
// `database/seeds/demoAccounts.mjs` reads it from DEMO_ACCOUNT_PASSWORD, so the
// suites that log in as that vendor read the same variable. When it is missing
// they stop with a clear message instead of falling back to a published
// default (a fallback would both hide the missing configuration and keep
// authenticating with a password that used to be documented in the README).
//
// Reading backend/.env lets a developer keep DEMO_ACCOUNT_PASSWORD next to the
// rest of the local config (the same file the seed reads); exporting it in the
// shell works too. `quiet` keeps the suites' output clean.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export const DEMO_VENDOR_EMAIL = process.env.DEMO_VENDOR_EMAIL || 'greenleaf@niva.com';

/**
 * Admin credentials for the suites that restock inventory or approve a store
 * through the admin API. The email is configuration, the password is a secret:
 * both come from the environment, never from a literal in this repository.
 * @param {string} suite name shown in the failure message
 */
export function requireAdminCredentials(suite) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    console.error(`\n✗ ${suite}: ADMIN_PASSWORD is not set.`);
    console.error('  This suite performs an admin-only action (inventory restock or vendor');
    console.error('  approval) and the admin password is not stored in the repository.');
    console.error('  Provision an administrator, then export its credentials:');
    console.error('    ADMIN_PASSWORD=<password> node backend/scripts/create-admin.mjs <email> --create');
    console.error('    ADMIN_EMAIL=<email> ADMIN_PASSWORD=<password> npm run test:all\n');
    process.exit(1);
  }
  return { email: process.env.ADMIN_EMAIL || 'admin@niva.com', password };
}

/**
 * Return the demo vendor password, or exit non-zero with instructions.
 * @param {string} suite name shown in the failure message
 */
export function requireDemoPassword(suite) {
  const password = process.env.DEMO_ACCOUNT_PASSWORD;
  if (!password) {
    console.error(`\n✗ ${suite}: DEMO_ACCOUNT_PASSWORD is not set.`);
    console.error('  This suite signs in as the seeded demo vendor, whose password is not');
    console.error('  stored in the repository. Seed a development database with it once:');
    console.error('    DEMO_ACCOUNT_PASSWORD=<your password> npm run seed');
    console.error('  then run the suites with the same value (backend/.env or the shell):');
    console.error('    DEMO_ACCOUNT_PASSWORD=<your password> npm run test:all\n');
    process.exit(1);
  }
  return password;
}
