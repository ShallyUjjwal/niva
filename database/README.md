# NIVA Database — schema, migrations, tracking & seeds

Source-of-truth SQL and scripts for the NIVA PostgreSQL database.

Since Batch C there is a **real migration ledger** (`public.schema_migrations`) and a
runner that applies migrations in a fixed order, skips what already ran, and refuses to
re-run a file whose contents changed. Nothing runs automatically at server start.

---

## Layout

```text
database/
├── schema/
│   ├── schema.sql          # full schema (enums, tables, indexes, functions, triggers, base categories)
│   └── apply-schema.mjs    # raw apply of schema.sql — FRESH DATABASES ONLY (not idempotent, see below)
├── migrations/
│   ├── registry.mjs        # ordered list of migrations + checksums + ledger DDL
│   ├── runner.mjs          # apply / status / verify / baseline CLI (the only supported entry point)
│   ├── expected-schema.mjs # read-only checklist used by `runner verify`
│   ├── runner.test.mjs     # self-test on a disposable cluster (npm run db:migrate:test)
│   ├── migrate-installers.mjs          # 0002 reviews.plant_id, plant rating trigger, vendor_installers
│   ├── migrate-garden-generations.mjs  # 0003 AI garden generation tables
│   ├── migrate-vendor-services.mjs     # 0004 booking_status values, vendor_services, bookings, events
│   ├── migrate-orders.mjs              # 0005 order_events, delivery_slot, idempotency key, fees
│   ├── migrate-booking-events.mjs      # 0006 booking status history + backfill
│   ├── migrate-payment-test-state.mjs  # 0007 payment_status 'test' + pre-gateway fake-paid rows
│   ├── migrate-waitlist.mjs            # 0008 waitlist_signups
│   ├── migrate-lend-borrow.mjs         # 0009 users.society_id, lend listings/requests/conversations/messages
│   ├── migrate-shop-categories.mjs     # 0010 Seeds and Pots & Supplies categories
│   ├── migrate-admin-safety.mjs        # 0011 plant archival + append-only admin audit
│   ├── migrate-nearby-vendor-counts.mjs # 0012 archived-aware nearby counts
│   ├── migrate-garden-history.mjs      # 0013 garden history model/answers
│   ├── migrate-token-revocation.mjs    # 0014 users.token_version
│   └── 0015_commerce_operations.sql    # 0015 email tokens, payments, refunds, ledger, payouts
└── seeds/
    ├── seed.mjs            # main demo data (locations, vendors, plants, installers, reviews)
    ├── seed-seeds-pots.mjs # Seeds/Pots catalog rows (needs seed.mjs first)
    ├── seed-community.mjs  # community posts
    ├── seed-more-plants.mjs# extra per-vendor catalog for storefront demos
    ├── demoAccounts.mjs    # demo-account policy (flag + password rules, shared by every seeder)
    └── legacy-supabase-seed.mjs  # archived Supabase-era seeder (NOT used by the Express API)
```

---

## Commands (run from `backend/`)

| Command | What it does | Writes? |
|---|---|---|
| `npm run db:migrate:status` | applied / pending / drifted migrations, per id | no |
| `npm run db:migrate -- --dry-run` | print the plan, change nothing | no |
| `npm run db:migrate` | apply every pending migration in registry order | yes |
| `npm run db:migrate:verify` | assert tables, enums, columns, indexes, FKs, functions, triggers, categories, ledger coverage | no |
| `npm run db:migrate:baseline -- --through <id> --confirm` | adopt an existing database by recording checksums only | ledger only |
| `npm run db:migrate:test` | run the whole self-test against a throwaway cluster in the OS temp dir | temp only |

The runner needs a target: `DATABASE_URL` (from `backend/.env`) or `--url=postgres://…`.
It never falls back to the embedded development database implicitly, and it prints the
target host/port/database with the password redacted.

Extra flags: `--dry-run`, `--through=<migration id>`, `--confirm`, `--url=…`.

---

## Fresh database

```bash
cd backend
export DATABASE_URL=postgres://user:pass@host:5432/niva   # or set it in backend/.env
npm run db:migrate:verify   # tells you what is missing before anything runs
npm run db:migrate          # 0001 … 0015, recorded in schema_migrations
npm run db:migrate:verify   # must end with "0 failed"
npm run seed                # demo data only; see "Seeding" below
```

A fresh database receives the complete schema: **42 tables** (41 application tables plus
`public.schema_migrations`), the enums, the indexes and foreign keys, the PostGIS-aware
helper functions, and all ten shop categories (8 plant categories from `schema.sql` plus
`seeds` and `pots` from migration 0010).

### How tracking works

`public.schema_migrations` is created by the runner before the first migration:

```sql
migration_id   text primary key   -- e.g. 0009_lend_borrow
filename       text               -- migrate-lend-borrow.mjs
checksum       text               -- sha256 of the file (CRLF-normalised)
applied_at     timestamptz
duration_ms    integer
transactional  boolean            -- false for scripts that cannot run in a transaction
runner_version text
```

Rules the runner enforces:

1. **Order** comes from `registry.mjs`, never from filename sorting.
2. **Already applied + checksum matches** → skipped, reported as `already applied`.
3. **Already applied + checksum differs** → hard failure (`CHECKSUM_MISMATCH`). Edit an
   applied file and the runner stops instead of silently skipping your edit; add a new
   migration instead.
4. **Not applied** → executed. SQL migrations (`0001`) run inside one transaction with the
   ledger row written in the same transaction; a failure rolls everything back and records
   nothing. Script migrations (`0002`–`0014`) run as `node <file>` — they are marked
   `transactional = false` because `alter type … add value` and mixed autocommit DDL cannot
   run inside a block — and are recorded **only after exit code 0**.
5. **A failure is never recorded as success.** The runner exits non-zero and names the
   migration, the error and whether it was rolled back.
6. **Existing schema + no ledger** → the runner refuses to apply anything and tells you to
   verify and baseline. It never guesses what already ran.

### Migration execution order

| # | id | file | kind | adds |
|---|---|---|---|---|
| 1 | `0001_schema_baseline` | `schema/schema.sql` | sql (txn) | full schema, 8 plant categories |
| 2 | `0002_reviews_and_installers` | `migrate-installers.mjs` | script | `reviews.plant_id`, `idx_reviews_store_review`, plant rating trigger, `vendor_installers` |
| 3 | `0003_garden_generations` | `migrate-garden-generations.mjs` | script | `garden_generations` |
| 4 | `0004_vendor_services` | `migrate-vendor-services.mjs` | script | `booking_status` values, `vendor_services`, `service_areas`, `vendor_service_bookings`, `service_reviews` |
| 5 | `0005_orders_fulfilment` | `migrate-orders.mjs` | script | `order_events`, `delivery_slot`, `client_reference`, fee columns |
| 6 | `0006_booking_events` | `migrate-booking-events.mjs` | script | `vendor_service_booking_events` + backfill |
| 7 | `0007_payment_test_state` | `migrate-payment-test-state.mjs` | script | `payment_status 'test'`, converts pre-gateway fake paid rows |
| 8 | `0008_waitlist` | `migrate-waitlist.mjs` | script | `waitlist_signups` |
| 9 | `0009_lend_borrow` | `migrate-lend-borrow.mjs` | script | `users.society_id`, `lend_*` tables |
| 10 | `0010_shop_categories` | `migrate-shop-categories.mjs` | script | `seeds` + `pots` categories |
| 11 | `0011_admin_safety` | `migrate-admin-safety.mjs` | script | plant archival columns, append-only `admin_audit`, archived-aware lookup function |
| 12 | `0012_nearby_vendor_counts` | `migrate-nearby-vendor-counts.mjs` | script | `nearby_vendors()` counts active listings only |
| 13 | `0013_garden_history` | `migrate-garden-history.mjs` | script | garden model/answers and history index |
| 14 | `0014_token_revocation` | `migrate-token-revocation.mjs` | script | `users.token_version` for JWT revocation |
| 15 | `0015_commerce_operations` | `0015_commerce_operations.sql` | sql (txn) | email tokens, payments, refunds, webhooks, commission financials, vendor ledger and payouts |

Dependencies: every migration assumes the one before it (0004 needs `vendors`/`users`,
0005 needs `orders`, 0009 needs `societies`/`users`, 0010 needs the `categories` table from
0001). Never reorder the registry.

---

## Seeding (development / demo only)

Seeds are **not** migrations and are never required for the app to run.

```bash
npm run seed              # locations, vendors, plants, installers, reviews
npm run seed:seeds-pots   # Seeds + Pots products (needs seed.mjs first)
npm run seed:community    # community posts
npm run seed:more-plants  # extra per-vendor catalog for storefront demos
```

Demo accounts are **disabled by default**. Creating them requires both:

```bash
ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD='<at least 8 characters>' npm run seed
```

The flag must be set **for that run** — exported in the shell or prefixed on the command as
above. A value that lives only in `backend/.env` does not count as an opt-in and is reported
as refused, because a copied or stale `.env` would otherwise publish demo logins nobody
asked for.

`NODE_ENV=production` refuses demo seeding even when the flag is set (and `seed.mjs` exits
non-zero if it is set there, so a misconfigured deploy cannot pass silently). No seeder
contains a password literal, none prints one, and none silently falls back to a default. The admin
account is never seeded implicitly — use `backend/scripts/create-admin.mjs` with
`ADMIN_EMAIL` + `ADMIN_PASSWORD` (≥ 12 chars), or omit both to skip.

Every seeder uses `insert … on conflict … do nothing/update`, so running one twice never
duplicates categories, vendors or products.

---

## Existing database (adoption / baseline)

An existing database that already has the schema but no ledger is **never** migrated
automatically. Adopt it deliberately:

```bash
cd backend
npm run db:migrate:verify                      # read-only: what does this database actually contain?
# if verify reports missing objects, apply the specific migration that creates them first
npm run db:migrate:baseline -- --through 0015_commerce_operations --confirm
npm run db:migrate:verify                      # must end with "0 failed"
npm run db:migrate:status                      # all 15 APPLIED
```

`baseline` records checksums and **executes no SQL**. It refuses to run when verification
finds a gap, when a ledger already has rows, or without `--confirm`.

> **Local development databases are not production databases.** Run
> `npm run db:migrate:status` and `npm run db:migrate:verify` before adopting or
> changing one. Never baseline, reset, seed or restore over a shared database without
> a verified backup and explicit owner approval. Do not copy the development data to
> production.

---

## Backup and restore

Take a backup **before any schema change**, and keep it outside the repository.

```bash
# backup (custom format, compressed, parallel-safe)
pg_dump --format=custom --file=niva-$(date +%Y%m%d-%H%M).dump "$DATABASE_URL"

# restore into a scratch database to prove the file is good
createdb niva_restore_check
pg_restore --dbname=niva_restore_check niva-YYYYMMDD-HHMM.dump
```

For the embedded development database, stop the server first and copy `backend/.pgdata`
(zipped) — it is gitignored and must never be committed. Hosted providers (Supabase,
Render, Neon) also take their own snapshots; those do **not** include upload/image bytes,
so back up the persistent upload directory separately with the same timestamp.

---

## Safety: what is safe where

| Action | Development | Production / staging |
|---|---|---|
| `db:migrate:status`, `db:migrate:verify`, `db:migrate --dry-run` | safe | safe (read-only) |
| `db:migrate` | safe after a backup | **only** after backup + review, as an explicit release step |
| `db:migrate:baseline` | safe on an unledgered dev DB | only for a genuinely pre-ledger database, with `--confirm` |
| `npm run seed*` | safe (idempotent) | **never** — demo data and demo logins |
| `npm run apply-schema` | fresh embedded DB only | **never** — see below |
| `backend/.pgdata` | owned by `npm start` | not applicable; do not copy to production |

### `apply-schema` is NOT idempotent

`database/schema/schema.sql` uses plain `create type`, `create table` and `create index`
(no `if not exists` on the types), so running it twice against an existing database fails
with *"type user_role already exists"*. Earlier documentation described it as
"idempotent" / "no-op-safe" — that was wrong. It is a **first-run bootstrap for an empty
database only**, used by `backend/dev-db.mjs` when `users` does not exist.

`backend/dev-db.mjs` (the zero-setup embedded path) still applies `schema.sql` once, at
first run, before the API starts. Production uses `npm run start:external-db`, which never
touches the schema. The application server never runs migrations.

---

## Supabase / hosted PostgreSQL notes

*(assessed against Supabase docs in Oct 2026; no project was created and nothing was connected)*

* **PostgreSQL version:** the schema requires **14+** (it says so at the top of
  `schema.sql`); `alter type … add value` inside a transaction additionally needs **12+**.
  Supabase currently runs **15 and 17** (PG14 support ended 2026-07-01 and old projects are
  auto-upgraded), the local cluster is **18.x** — all satisfy the schema. Nothing in the
  schema relies on PG18 features, so a future Supabase upgrade to 18 is not a risk.
* **Extensions:** `pgcrypto` and `pg_trgm` are required and are *trusted* extensions, so the
  `postgres` role can create them from a migration with no dashboard step. `postgis` is
  **optional** — the schema installs it only if `pg_available_extensions` lists it and falls
  back to haversine distance in SQL otherwise.
  ⚠️ Supabase installs extensions into the **`extensions` schema, not `public`**, and PostGIS
  is non-relocatable once created. On Supabase, prefer enabling PostGIS from the dashboard
  (it lands correctly in `extensions`), or leave it uninstalled — the distance function
  degrades gracefully. Do not write `create extension … with version '…'`: Supabase ignores
  version clauses from 2026-08-05.
* **Connection:** plain `postgresql://…` URI with `pg`; set **`sslmode=require`** in
  `DATABASE_URL` (node-postgres will not encrypt otherwise). Free-tier **direct** connections
  (`db.<ref>.supabase.co:5432`) are **IPv6-only**, so an IPv4-only host such as Render must
  use the **session pooler** (`…pooler.supabase.com:5432`, username `postgres.<ref>`) rather
  than the transaction pooler (6543, which cannot host long-lived session state) — the app
  keeps a persistent `pg.Pool`, so session mode is the right choice.
* **DDL:** the Supabase `postgres` role is not a cluster superuser but may run everything
  this project's migrations use (`create table/index/function/trigger`, `alter type add
  value`, `do $$` blocks, trusted `create extension`). It may **not** run `copy … from
  program`, `alter user … with superuser`, or `alter system`. No migration here needs those.
* **Transactions:** no migration uses `create index concurrently`, so every SQL migration can
  run inside one transaction. `alter type … add value` (0004, 0007) is deliberately run as a
  non-transactional script migration, and no enum value is used in the same statement batch.
* **Free tier limits (Oct 2026):** pauses after ~1 week of inactivity, **no automatic
  backups**, 60 connections, 500 MB database, 2 active projects. Pro is US$25/month with
  daily backups (7 days). For anything real, use Pro (or another provider) and keep the
  `pg_dump` routine above — Supabase backups do **not** cover Storage objects.
* **No Supabase-specific features are used:** no `auth.users`, no RLS, no `storage` RPCs, no
  PostgREST. The Express app owns authentication and connects as one service role.

Sources: supabase.com/docs/guides/database/connecting-to-postgres, …/extensions,
…/extensions/postgis, …/postgres/roles, supabase.com/docs/guides/platform/free-project-pausing,
supabase.com/pricing (read 2026-10-30).

---

## Tests

```bash
cd backend
npm run db:migrate:test
```

Provisions a disposable PostgreSQL cluster in the OS temp directory (separate data dir,
free port, torn down afterwards) and asserts 63 checks: fresh install, re-run idempotency,
execution order, status/verify, category completeness, FK/index/enum presence, checksum
drift, rollback of a failed SQL migration, non-recording of failed script migrations,
refusal to migrate an unledgered database, baseline adoption, ledger tamper detection, and
seeding twice without duplicates. It never connects to `backend/.pgdata` or any other
project database.
