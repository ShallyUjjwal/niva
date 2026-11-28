# NIVA — PostgreSQL Audit & Render Deployment

> **Current status note (2026-11-13):** this page's object counts are the historical pre-0015 snapshot. The current database has **15 applied migrations** (0015 adds commerce operations) and **42 base tables**. Use `db:migrate:status` and `db:migrate:verify` for live counts; see `docs/NIVA-FINAL-PRODUCTION-READINESS.md`.

**Date:** 2026-11-12
**Scope:** keep the existing schema and migration history; do not reset, replace or reseed the database. This document prepares a controlled migration to a Render PostgreSQL instance.

---

## 1. Current database audit

The audit was run against the local development database on `127.0.0.1:5433/niva`.

| Object | Count | Notes |
|---|---|---|
| Tables (public) | 34 | `users`, `vendors`, `plants`, `orders`, `order_items`, `service_bookings`, `vendor_services`, `garden_generations`, `community_posts`, `lend_*`, `waitlist_signups`, `admin_audit`, … |
| Foreign keys | 54 | All relationships verified present |
| Indexes | 106 | Includes unique email/slug constraints and search indexes |
| Triggers | 19 | `updated_at` triggers, rating aggregates, audit append-only guard |
| Functions | 76 | Includes `nearby_vendors()`, `vendors_for_plant_name()`, search helpers |
| Extensions | `pgcrypto`, `pg_trgm` | PostGIS is optional; local cluster uses the haversine fallback |
| Applied migrations | 15 (`0001`–`0015`) | Checksums recorded in `schema_migrations` |
| Migration verification | **21 passed, 1 warning, 0 failed** | Warning: PostGIS not installed locally |

### Data snapshot (development)

| Table | Rows |
|---|---|
| users | 561 |
| vendors | 30 |
| plants | 28 |
| orders | 757 |
| order_items | 769 |
| vendor_services | 21 |
| service_bookings | 0 |
| garden_generations | 1 |

### Integrity checks

| Check | Result |
|---|---|
| Orphan `order_items` (no order) | 0 |
| Orders with missing customer | 0 |
| Orders with missing vendor | 0 |
| Negative plant quantity | 0 |
| Duplicate user emails (case-insensitive) | 0 |
| Duplicate vendor slugs | 0 |
| Duplicate reviews per customer/vendor/plant | 0 |
| Order `subtotal` vs sum of line items | 0 mismatches |
| Duplicate plant slugs | 5 groups — **intentional**: the same catalogue slug can be listed by multiple vendors; ordering by slug is refused as ambiguous |

> No orphan records were found. No data was changed by this audit. No seed or migration was run.

---

## 2. Migration model (already in place)

- `database/migrations/registry.mjs` is the single source of order; **append** new entries, never edit applied ones.
- `schema_migrations` stores `migration_id`, filename, SHA-256 checksum, duration, transactional flag and runner version.
- The runner refuses to proceed when an applied checksum differs (`CHECKSUM_MISMATCH`).
- Script migrations are non-transactional (they contain `ALTER TYPE … ADD VALUE`); SQL migrations run in a transaction.
- There is no automatic down-migration. Recovery is **restore from a verified backup** or a reviewed forward fix.

Commands (run from `backend/`):

```bash
DATABASE_URL='postgres://…' npm run db:migrate:status
DATABASE_URL='postgres://…' npm run db:migrate -- --dry-run
DATABASE_URL='postgres://…' npm run db:migrate
DATABASE_URL='postgres://…' npm run db:migrate:verify
```

Never run `npm run seed` or any `seed:*` script against Render production.

---

## 3. Backups — verified before any migration

A verified logical backup was produced during this audit:

| Item | Value |
|---|---|
| File | `.backups/niva-audit-20261112-210251.dump` (git-ignored, local only) |
| Format | PostgreSQL custom (`pg_dump --format=custom --no-owner --no-privileges`) |
| Size | 400 KB |
| SHA-256 | `49d9e927906af29e3a3676fdff759e6f0da51967a05d2798b13fab9fbc8afd0c` |
| TOC entries | 269 |
| Tables in archive | 34 |
| Verification | `pg_restore --list` exit 0 |

### Backup command

```bash
# For a remote/hosted database, require TLS (do not put the password in history):
export PGSSLMODE=require
export PGPASSWORD='…'
pg_dump \
  --format=custom --no-owner --no-privileges \
  --file "niva-$(date +%Y%m%d-%H%M%S).dump" \
  -h <host> -p <port> -U <user> -d <database>

pg_restore --list <file> > /tmp/toc.txt   # must exit 0 and list TABLE entries
sha256sum <file>                          # record the hash
```

Store the dump **off the application host**, encrypted, with at least daily retention. A dump that has only ever been listed is not a recovery plan — restore it (Section 5).

---

## 4. Render PostgreSQL setup

1. In Render, create a **PostgreSQL** instance (same region as the web service). Choose a paid plan with backups for anything beyond a pilot; the free plan expires and has no managed backups.
2. Copy the **External Database URL** (for migrations from your machine) and the **Internal Database URL** (for the Render web service).
3. Use TLS correctly:
   - The web service uses the **Internal Database URL** on Render's private network. Do not add TLS parameters to that URL and leave `DATABASE_SSL` unset/false.
   - Migrations run from your machine against the **External Database URL** and must append `?sslmode=require`. The migration runner passes the URL directly to `pg`; it does **not** read `DATABASE_SSL`.
   - `DATABASE_SSL=true` on the app verifies the server certificate; `no-verify` encrypts without verification. Use either only for an external app connection, with a documented reason.
4. Set on the backend service:
   - `DATABASE_URL` = internal URL (secret)
   - `DATABASE_SSL=false` (or omit)
   - `DATABASE_POOL_MAX=10` (raise only with database connection headroom)
   - `NODE_ENV=production`
   - `JWT_SECRET` (Render can generate; ≥ 32 chars)
   - `ALLOWED_ORIGIN` = the exact frontend origin
   - `TRUST_PROXY_HOPS=1`
   - `PAYMENTS_LIVE=false`
   - `STORAGE_DRIVER=s3` and the S3 variables from `docs/STORAGE.md`
5. Do **not** point a local development `.env` at the Render database.

### 4.0 Extensions and permissions

The schema baseline creates the required extensions. Verify them after migration:

```sql
select extname from pg_extension order by 1;
-- required: pgcrypto, pg_trgm; postgis is optional
select name, default_version, installed_version
  from pg_available_extensions
 where name in ('pgcrypto', 'pg_trgm', 'postgis');
```

- `pgcrypto` and `pg_trgm` are **required** and are trusted extensions; the database owner can create them from the migration.
- `postgis` is **optional**. The schema creates it only when available and otherwise uses the haversine fallback; the single verify warning is acceptable.
- Render’s provided database user owns the database and can run the schema/migrations. The application currently uses that same role at runtime; there is no separate least-privilege runtime role. Keep the URL server-side only.
- If a provider forbids extension creation for the migration role, stop and fix the role/permissions or enable the extension in the provider panel. Do not edit the schema to skip a required extension.

### 4.1 Fresh empty database (recommended first deployment)

Use this when production starts clean. Do **not** seed demo data.

```bash
# Run from the repository root. Use the EXTERNAL URL and quote it.
export DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'

cd backend
npm run db:migrate:status        # expect 15 pending, 0 applied
npm run db:migrate -- --dry-run # review the ordered plan
npm run db:migrate               # applies 0001–0015
npm run db:migrate:verify        # expect 0 failed; PostGIS warning allowed
```

Then create the first administrator on a trusted machine (it will prompt for a password; do not put the password in shell history):

```bash
cd ..
DATABASE_URL="$DATABASE_URL" node backend/scripts/create-admin.mjs admin@example.com
```

Never run `npm run seed`, `apply-schema` or a demo seed against this database.

### 4.2 Restoring existing NIVA data into a new production database

Use this only when the existing data is genuinely wanted in production. The local development data contains test/demo accounts and orders; do not restore it unless that is an explicit decision.

1. Take a fresh, verified dump from the source database (Section 3).
2. Create a **new, empty** Render PostgreSQL database. Do not restore into the live/pilot database.
3. Restore using the **external** URL, with TLS required:

```bash
export TARGET_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
pg_restore --no-owner --no-privileges --dbname="$TARGET_URL" /path/to/niva.dump
```

4. Apply only migrations added after the dump was taken:

```bash
cd backend
DATABASE_URL="$TARGET_URL" npm run db:migrate:status
DATABASE_URL="$TARGET_URL" npm run db:migrate -- --dry-run
DATABASE_URL="$TARGET_URL" npm run db:migrate
DATABASE_URL="$TARGET_URL" npm run db:migrate:verify
```

5. Compare row counts and run the integrity queries in Section 7 before pointing the service at it.
6. Keep the source database and dump untouched until the restore has served a full acceptance run.

`pg_restore` may print harmless "already exists" notices; any error that aborts the restore must be investigated, not ignored. If the dump contains PostGIS objects and the Render database does not have the extension available, stop and resolve that before cutover.

---

## 5. Restore drill (executed)

The audit backup was restored into a scratch database, then verified:

```bash
createdb -h 127.0.0.1 -p 5433 -U niva niva_restore_drill_20261112
pg_restore --no-owner --no-privileges \
  -h 127.0.0.1 -p 5433 -U niva -d niva_restore_drill_20261112 \
  .backups/niva-audit-20261112-210251.dump

psql "postgres://…/niva_restore_drill_20261112" \
  -c "select count(*) from users; select count(*) from orders; select count(*) from order_items;"
```

| Object | Original | Restored |
|---|---|---|
| users | 561 | 561 |
| orders | 757 | 757 |
| order_items | 769 | 769 |
| plants | 28 | 28 |
| vendors | 30 | 30 |
| migrations | 13 at drill time (0014 verified later) | 13 |

`runner.mjs verify` against the restored database: **21 passed, 1 warning (PostGIS), 0 failed**.

The scratch database is intentionally left in place for inspection; it is not used by the application and can be dropped after review.

### Restoring a Render backup

1. Create a **new** Render PostgreSQL instance (never restore over the live database).
2. Restore with `pg_restore --no-owner --no-privileges -d <new-url> <dump>`; use the external URL from a trusted network.
3. Run `npm run db:migrate:verify` against the new database.
4. Run the smoke queries in Section 7.
5. Switch the web service's `DATABASE_URL` only after verification, then redeploy. Keep the old database intact until the new one has served traffic successfully.

---

## 6. Production migration procedure

1. **Freeze writes** (put the service in maintenance mode or scale to zero) if the migration changes data used by live requests.
2. **Back up and verify** the current Render database with the commands in Section 3; record SHA-256 and TOC count.
3. Export the **external** URL with TLS and run the read-only plan first:

```bash
export DATABASE_URL='postgres://…?sslmode=require'
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run   # review pending IDs
```

4. Run `npm run db:migrate`. The runner applies only unimplemented migrations, in registry order.
5. Run `npm run db:migrate:verify`. It must report 0 failures; the only allowed warning is the PostGIS fallback.
6. Run integrity queries (Section 7).
7. Deploy the new backend image. Health check must return `200` with `db: "up"`.
8. Keep the pre-migration dump for at least the rollback window.

**Never** run `apply-schema` against an existing production database, and never edit an applied migration.

---

## 7. Post-migration verification queries

```sql
select count(*) from schema_migrations;                     -- 15+ rows
select count(*) from users;
select count(*) from orders;
select count(*) from order_items;
select count(*) from plants where quantity < 0;              -- must be 0
select count(*) from order_items oi
  left join orders o on o.id = oi.order_id where o.id is null; -- must be 0
select count(*) from orders o
  left join users u on u.id = o.customer_id where u.id is null; -- must be 0
select extname from pg_extension order by 1;                 -- pgcrypto, pg_trgm, postgis
```

---

## 8. Rollback

There is no down-migration. Roll back by:

1. Stopping the new deployment (do not delete data).
2. Restoring the pre-migration dump into a **new** database.
3. Pointing `DATABASE_URL` at the restored database.
4. Re-running `db:migrate:verify` and the smoke checks.
5. Redeploying the previous image.

Record the incident, the dump hash and the exact time of the switch. Never restore over the live database in place.

---

## 9. Remaining database risks

- The local cluster has no PostGIS; the production schema should install it for exact geo queries.
- Dev data (757 orders) is test/demo data; do not migrate it to production unless explicitly intended. A production database should start from the schema + migrations and real seed data only.
- `admin_audit` is append-only but has no read API/UI.
- No automated off-host backup is configured; Render's managed backups plus an independent logical dump are both required.
- The database is a single trusted service account; authorization remains in the API, so a compromised API credential has full database access. Keep credentials in Render secrets only.
