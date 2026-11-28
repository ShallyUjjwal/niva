// =====================================================================
//  NIVA — migration registry (the single source of migration ORDER)
// =====================================================================
//  The runner (./runner.mjs) applies exactly this list, top to bottom.
//  Order is explicit and versioned here rather than derived from filenames,
//  because two migrations share the same day and one (the schema baseline)
//  is not a "migrate-*" file at all.
//
//  Adding a migration:
//    1. Add the file to database/migrations/ (or database/schema/).
//    2. Append an entry here with the next 00NN_ version.
//    3. Never edit an entry that has already been applied anywhere shared:
//       the runner treats a changed checksum as a hard failure (that is the
//       point — it catches edits that were never applied).
//
//  kind:
//    'sql'    → executed by the runner inside a single transaction
//    'script' → executed as `node <file>` (its own statements autocommit)
//
//  transactional is recorded in the ledger for every row, so an operator can
//  see which migrations could not be rolled back automatically.
// =====================================================================

import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATIONS_DIR = dirname(fileURLToPath(import.meta.url));
export const SCHEMA_DIR = resolve(MIGRATIONS_DIR, '..', 'schema');

/**
 * Ordered migrations. `file` is relative to database/migrations/ unless it
 * starts with ".." (the schema baseline lives in database/schema/).
 */
export const MIGRATIONS = [
  {
    id: '0001_schema_baseline',
    file: '../schema/schema.sql',
    kind: 'sql',
    transactional: true,
    description: 'Full NIVA schema: enums, tables, indexes, functions, triggers, base plant categories',
  },
  {
    id: '0002_reviews_and_installers',
    file: 'migrate-installers.mjs',
    kind: 'script',
    transactional: false,
    description: 'reviews.plant_id, plant rating trigger, vendor_installers',
  },
  {
    id: '0003_garden_generations',
    file: 'migrate-garden-generations.mjs',
    kind: 'script',
    transactional: false,
    description: 'AI garden builder history table and indexes',
  },
  {
    id: '0004_vendor_services',
    file: 'migrate-vendor-services.mjs',
    kind: 'script',
    transactional: false,
    description: 'booking_status lifecycle, vendor_services, service areas, service bookings and reviews',
    note: 'ALTER TYPE ... ADD VALUE cannot run inside a transaction block',
  },
  {
    id: '0005_orders_fulfilment',
    file: 'migrate-orders.mjs',
    kind: 'script',
    transactional: false,
    description: 'order_events, delivery_slot, idempotency key, fee breakdown, event backfill',
  },
  {
    id: '0006_booking_events',
    file: 'migrate-booking-events.mjs',
    kind: 'script',
    transactional: false,
    description: 'booking status history table plus honest backfill',
  },
  {
    id: '0007_payment_test_state',
    file: 'migrate-payment-test-state.mjs',
    kind: 'script',
    transactional: false,
    description: "payment_status 'test' and conversion of pre-gateway fake-paid rows",
    note: 'ALTER TYPE ... ADD VALUE cannot run inside a transaction block',
  },
  {
    id: '0008_waitlist',
    file: 'migrate-waitlist.mjs',
    kind: 'script',
    transactional: false,
    description: 'waitlist_signups for areas outside vendor coverage',
  },
  {
    id: '0009_lend_borrow',
    file: 'migrate-lend-borrow.mjs',
    kind: 'script',
    transactional: false,
    description: 'users.society_id, lend listings, requests, conversations and messages',
  },
  {
    id: '0010_shop_categories',
    file: 'migrate-shop-categories.mjs',
    kind: 'script',
    transactional: false,
    description: 'Seeds and Pots & Supplies categories (idempotent inserts)',
  },
  {
    id: '0011_admin_safety',
    file: 'migrate-admin-safety.mjs',
    kind: 'script',
    transactional: false,
    description: 'plants archive columns, append-only admin_audit, archived-aware vendors_for_plant_name',
  },
  {
    id: '0012_nearby_vendor_counts',
    file: 'migrate-nearby-vendor-counts.mjs',
    kind: 'script',
    transactional: false,
    description: 'nearby_vendors() counts active (non-archived) listings only, same signature',
  },
  {
    id: '0013_garden_history',
    file: 'migrate-garden-history.mjs',
    kind: 'script',
    transactional: false,
    description: 'garden_generations.model + answers jsonb, backfill, (user_id, created_at desc) index',
  },
  {
    id: '0014_token_revocation',
    file: 'migrate-token-revocation.mjs',
    kind: 'script',
    transactional: false,
    description: 'users.token_version for server-side JWT revocation (logout-all, password change)',
  },
  {
    id: '0015_commerce_operations',
    file: '0015_commerce_operations.sql',
    kind: 'sql',
    transactional: true,
    description: 'email tokens, payment/refund/webhook tables, commission financials, immutable vendor ledger and payouts',
  },
];

/** sha256 of a migration's text, with CRLF normalised so Windows checkouts match. */
export function checksumOf(absPath) {
  const text = readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Resolve the registry into runnable descriptors (absolute paths + checksums).
 * NIVA_MIGRATIONS_REGISTRY may point at a JSON array to override the list —
 * used by the self-test to exercise failure paths without touching real files.
 */
export function loadRegistry({ registryPath = process.env.NIVA_MIGRATIONS_REGISTRY, baseDir = MIGRATIONS_DIR } = {}) {
  let entries = MIGRATIONS;
  if (registryPath) {
    const raw = JSON.parse(readFileSync(registryPath, 'utf8'));
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new Error(`Migration registry override ${registryPath} must be a non-empty JSON array.`);
    }
    entries = raw;
  }

  const seen = new Set();
  return entries.map((entry) => {
    if (!entry?.id || !entry?.file) {
      throw new Error('Every migration needs an `id` and a `file`.');
    }
    if (seen.has(entry.id)) throw new Error(`Duplicate migration id: ${entry.id}`);
    seen.add(entry.id);

    const absolute = isAbsolute(entry.file) ? entry.file : resolve(baseDir, entry.file);
    if (!existsSync(absolute)) {
      throw new Error(`Migration ${entry.id} is missing on disk: ${absolute}`);
    }
    const kind = entry.kind ?? (absolute.endsWith('.sql') ? 'sql' : 'script');
    return {
      id: entry.id,
      file: absolute,
      // Keep the registry's own relative spelling for human-readable output.
      label: entry.file,
      kind,
      transactional: kind === 'sql' ? entry.transactional !== false : false,
      description: entry.description ?? '',
      note: entry.note ?? null,
      checksum: checksumOf(absolute),
    };
  });
}

export const LEDGER_TABLE = 'public.schema_migrations';

export function ledgerSql() {
  return `
    create table if not exists public.schema_migrations (
      migration_id   text primary key,
      filename       text not null,
      checksum       text not null,
      applied_at     timestamptz not null default now(),
      duration_ms    integer,
      transactional  boolean not null,
      runner_version text not null
    );
    comment on table public.schema_migrations is
      'Applied NIVA migrations. Written only by database/migrations/runner.mjs after a migration exits successfully.';
  `;
}
