# NIVA — Embedded Development Database Remediation Plan (Batch I4A)

**Date:** 2026-11-05
**Baseline:** `master` @ `718318b`, 0 staged
**Scope:** investigation only. **Nothing has been executed against any database.**
**Target:** `postgres://niva:niva@localhost:5433/niva` — the embedded cluster in `backend/.pgdata`

---

## 1. Recommendation (read this first)

The database is **recoverable and worth keeping**. It can be brought up to date by
**recording history, not by rewriting it**: adopt the ten migrations whose objects are
already present, then apply the two that are genuinely missing (`0011`, `0012`), both of
which are **purely additive**.

Proposed sequence, in order, each step gated:

1. **Back up** the stopped cluster (byte copy) **and** take a logical `pg_dump`.
2. Run the documented **read-only** `db:migrate:verify` to produce the authoritative gap list.
3. Apply the one missing object from `0002` with `npm run migrate:installers` (idempotent).
4. **Baseline** `0001`–`0010` (`--through 0010_shop_categories --confirm`) — records checksums only, executes no SQL.
5. Run `npm run db:migrate` — this executes **only `0011_admin_safety` and `0012_nearby_vendor_counts`**.
6. `db:migrate:verify` must report **0 failed**; `GET /api/plants` must return 200.

No table is dropped, truncated, recreated or rewritten by steps 3–5. The only value-level
rewrites in the whole registry (`0004`, `0007`) belong to migrations that are **baselined, not
re-run**. See §9.

**Do not** run `apply-schema.mjs` against this database (it is not idempotent and will abort
on `type user_role already exists`), and **do not** hand-add `archived_at` (§11).

---

## 2. Root cause

Four facts combine; no single one is a bug on its own.

| # | Fact | Evidence |
|---|---|---|
| 1 | `backend/dev-db.mjs` creates the embedded cluster and applies **`database/schema/schema.sql` only**, guarded by “does `users` exist?”. It never runs the migration chain and never creates the ledger. | `dev-db.mjs` lines 82–95: `if (rows[0].n === 0) { … applySchema … }` |
| 2 | The remaining schema arrived through **hand-run `npm run migrate:*` scripts**, which record nothing. They were written for “a live dev database” by design. | `migrate-*.mjs` headers; `backend/package.json` `migrate:*` scripts |
| 3 | The **ledger + runner** that would have recorded those runs were added later, in Batch C (docs dated 2026-11-03). | `database/migrations/runner.mjs`, `registry.mjs`; `database/README.md` “Since Batch C there is a real migration ledger” |
| 4 | The cluster was **created 2026-10-10 17:14**, i.e. before the ledger existed. | `backend/.pgdata/PG_VERSION` mtime |

So the database is a legitimate pre-ledger database: all ten early migrations' objects were
applied by hand, none of it was recorded, and everything added after that (`0011`, `0012`)
was never applied because nothing runs migrations automatically.

The application then deployed (in its source) queries that require `plants.archived_at`
(14 references in `admin.routes.js`, 6 in `plant-admin.routes.js`, plus
`catalog/plantLifecycle.js`, `account.routes.js`, `plants.routes.js`, `orders.routes.js`,
`vendors.routes.js`, `categories.routes.js`), which is why `GET /api/plants` fails with
`42703 column p.archived_at does not exist`.

> Contributing documentation defect: `database/README.md` describes the local database as
> having “all 32 tables … missing exactly one object that `0002` creates”. That was true in
> Batch C; it is now stale — `0011` and `0012` have been added since, and `expected-schema`
> requires **33** tables.

---

## 3. Current state (observed)

| Property | Value | Source |
|---|---|---|
| Cluster | PostgreSQL **18**, `backend/.pgdata`, ~513 MB, persistent | `PG_VERSION`, directory size |
| Created | 2026-10-10 17:14 | `PG_VERSION` mtime |
| Last running | 2026-11-04 21:37 (clean shutdown at the end of Batch I3-A) | `global/pg_control` mtime |
| Currently | **stopped** — nothing listening on 4000 or 5433 | `netstat` |
| Ledger `public.schema_migrations` | **absent** | I3-A query of `information_schema` |
| Tables | **32** of the expected 33 (`admin_audit` missing) | Batch C `verify` note + `0011` |
| `plants.archived_at` | **absent** | I3-A query |
| `plants` rows | **28** | I3-A query |
| `users` | present; at least one `admin` row | I3-A query |
| `GET /api/plants` | **500**, `42703 column p.archived_at does not exist` | I3-A live check |
| Preserved from all of this | `JWT_SECRET` rotation, `backend/.env`, uploads | untouched |

---

## 4. Expected state

`database/migrations/registry.mjs` defines **12** migrations. `expected-schema.mjs` is the
checklist a fully migrated database must satisfy:

| Object class | Expected | Baseline `schema.sql` (0001) |
|---|---|---|
| Tables | 33 | 32 (`schema.sql` has 32 `create table`) |
| Migration-added columns | 16 | — |
| Indexes | 55 | 42 |
| Foreign keys | 22 | — |
| Functions | 8 | 5 |
| Triggers | 19 | 16 |
| Categories | 10 | 8 (0010 adds `seeds`, `pots`) |

`schema.sql` contains **zero** occurrences of `archived_at` — the archive column family exists
**only** in `0011_admin_safety`. That is the precise reason a database bootstrapped from
`schema.sql` alone cannot serve the current API.

---

## 5. Complete schema differences

### 5.1 Confirmed absent (object evidence + live error)

| Object | Created by | Consequence today |
|---|---|---|
| `plants.archived_at timestamptz` | `0011_admin_safety` | `GET /api/plants` 500 (`42703`) |
| `plants.archived_by uuid` + FK `plants_archived_by_fkey → users(id)` | `0011` | admin archive/restore paths error |
| `plants.archive_reason text` | `0011` | same |
| `idx_plants_active_created`, `idx_plants_active_vendor` (partial, `where archived_at is null`) | `0011` | missing (perf only) |
| `admin_audit` table | `0011` | audit writes fail; no admin audit trail |
| `idx_admin_audit_{time,entity,admin,action,request}` (5) | `0011` | missing |
| `admin_audit_immutable()`, `admin_audit_no_truncate()` + `trg_admin_audit_immutable`, `trg_admin_audit_no_truncate` | `0011` | append-only guarantee absent |
| `vendors_for_plant_name()` archived-aware body | `0011` (`create or replace`) | function exists but advertises archived listings |
| `nearby_vendors()` active-only `plants_listed` body | `0012_nearby_vendor_counts` | storefront cards count archived listings |
| `public.schema_migrations` (ledger) | runner | no history; runner refuses to apply anything |

### 5.2 Confirmed absent by prior measurement (Batch C, still applicable)

| Object | Created by | Note |
|---|---|---|
| `idx_reviews_store_review` (unique, `customer_id, vendor_id, coalesce(plant_id, …)`) | `0002_reviews_and_installers` | `db:migrate:verify` reported exactly **1 failure** for it; it was added to `migrate-installers.mjs` after that script had already run here |

### 5.3 Present but stale in body

| Object | Expected body | Current |
|---|---|---|
| `vendors_for_plant_name` | includes `p.archived_at is null` | pre-0011 body |
| `nearby_vendors` | counts `archived_at is null` rows | pre-0012 body |

`verify` checks both **bodies** (`ARCHIVED_AWARE_FUNCTIONS`), so it will flag these even
though both function **names** exist.

### 5.4 Migrations not applied

| Id | State |
|---|---|
| `0001`–`0010` | objects present (except `0002`'s index), **unrecorded** — “applied but not in a ledger” |
| `0011_admin_safety` | **not applied** (verified absent) |
| `0012_nearby_vendor_counts` | **not applied** (function body is pre-0012) |

The exact residual gap (index/column counts, any 0003–0010 object that a hand-run script
skipped) is confirmed by Step 0 `verify`, which is why the sequence below pauses after it.

---

## 6. Data safety

| Question | Answer |
|---|---|
| Does the embedded DB contain valuable data? | **Yes, assume so.** 28 plants, a real `users` table with at least one admin account, plus whatever orders/bookings/reviews the dev sessions created. Demo data can be reseeded; a hand-created admin account and order history cannot be reconstructed. |
| Is there a database backup today? | **No.** The only backups are *worktree* zips (code, not data): `niva-evidence/2026-11-04/backups/niva-worktree-backup-20261104-718318b.zip` (6,711,576 B) and `niva-worktree-backup-20261030-718318b.zip` (6,890,314 B). Verified by listing the 2026-11-04 archive: **6 entries**, no `backend/.pgdata`, no `PG_VERSION`, no `pg_control`, no `postgresql.conf`, and no `backend/.env`. Nothing in this workspace is a database backup. |
| Can a backup be verified? | The byte copy is verified by **restoring it**: start the copy on a spare port and run `select count(*) from plants`. A logical dump is verified by `pg_restore --list` (reads the archive, touches no database). |
| Can it be restored? | Yes — two independent routes: (a) stop the cluster, swap `backend/.pgdata` for the copy; (b) `pg_restore` the dump into a fresh `niva` database. `pg_dump`/`pg_restore` **18.6** are available at `C:\Program Files\PostgreSQL\18\bin`. |
| Anything written during this batch? | No. No connection was opened; the cluster is stopped. |

---

## 7. Why the ledger is absent

The ledger is created only by `runner.mjs` (`ensureLedger()`), and the runner is an explicit,
operator-invoked command — “Nothing runs automatically at server start”
(`runner.mjs` header). The embedded launcher never calls it, and this cluster was created
before the runner existed. Every schema change since then was made by running
`database/migrations/migrate-*.mjs` directly, which has no ledger awareness.

**Not a defect in the runner:** `applyMigrations()` detects “schema present, ledger absent”
and refuses with `ADOPTION_REQUIRED` rather than guessing what already ran.

---

## 8. Does the migration system support safe adoption of this database?

**Yes.** Verified by reading the runner:

| Rule | Behaviour | Relevance here |
|---|---|---|
| Order | `registry.mjs`, never filename sorting | deterministic |
| Already applied + same checksum | skipped | re-runs are cheap and safe |
| Already applied + changed checksum | hard failure `CHECKSUM_MISMATCH` | catches edits; we change no historical file |
| Schema present, ledger absent | **refuses** (`ADOPTION_REQUIRED`) | cannot accidentally double-apply |
| `baseline` | records checksums only, **executes no SQL**; refuses without `--confirm`, refuses if the ledger has rows, refuses unless `verify` (ledger-agnostic) passes | exactly the adoption tool needed |
| `--through=<id>` | baselines only up to an id | lets us adopt 0001–0010 and leave 0011–0012 pending |
| SQL migrations (`0001` only) | single transaction, ledger row in the same transaction | n/a (baselined) |
| Script migrations (`0002`–`0012`) | run as `node <file>`, recorded **only after exit 0**, marked `transactional=false`, written to be idempotent | a failure is never recorded as success |
| Checksums | sha256 over CRLF-normalised text | Windows checkout safe |
| Self-test | `npm run db:migrate:test` — 60 checks on a throwaway cluster | proves the semantics without touching this DB |

Adoption preconditions, all satisfied: `users` exists; the ledger is absent; no migration
file will be edited.

---

## 9. Destructive / data-transforming operations in the registry

| Migration | Operation | Classification | Risk here |
|---|---|---|---|
| `0001` | plain `create type/table/index` | none | baselined, never re-run |
| `0002` | `add column if not exists`, `create index if not exists`, **`drop constraint reviews_customer_id_vendor_id_key`** (only if present), replaced by a unique index | one **constraint drop** (intent: widen uniqueness to include `plant_id`) | executes in Step 3; drops nothing else. Its unique index can fail on duplicate rows — §10 R2 |
| `0003` | `create table` guarded by `to_regclass` | additive | baselined |
| `0004` | enum `add value if not exists`; tables; **inserts 5 demo services × 4 demo vendors**, **inserts demo service areas**, **`update vendors set offering_type='both'`** for 4 demo slugs | additive + **demo-row writes** | baselined |
| `0005` | tables/columns + **`insert … select` backfill** of `order_events` for pre-existing orders | additive + **derived inserts** | baselined |
| `0006` | table + **backfill** one/two events per pre-existing booking | additive + **derived inserts** | baselined |
| `0007` | enum value + **`update orders set payment_status='test'`** where `payment_reference like 'test\_%'` and status in (`paid`,`refunded`) | **value rewrite** | baselined; would only touch `test_`-prefixed references |
| `0008` | `create table if not exists` + indexes/trigger | additive | baselined |
| `0009` | `add column if not exists`, `create table if not exists`, indexes; **no update/delete** | additive | baselined |
| `0010` | two `insert … on conflict do nothing` category rows | additive | baselined |
| `0011` | 3 `add column if not exists`, conditional FK, 2 partial indexes, `create table if not exists admin_audit`, 5 indexes, 2 functions, 2 triggers (`drop trigger if exists` then `create`), `create or replace function vendors_for_plant_name` | **additive** | **actually executed**; no row changes |
| `0012` | `create or replace function nearby_vendors` + postcondition check | **additive** (function replace) | **actually executed**; no row changes |

**No** `drop table`, `drop column`, `truncate`, `delete`, `create index concurrently`, or
data migration on user rows exists anywhere in the registry. The two executed migrations
touch no rows at all.

---

## 10. Safe migration sequence

Run from `backend/`. `DATABASE_URL` must be supplied explicitly (`backend/.env` has none):
`export DATABASE_URL='postgres://niva:niva@localhost:5433/niva'`.

**Step 0 — backup (mandatory, before anything else).** Cluster is already stopped.

```bash
# byte-exact copy of the cluster (primary rollback artefact)
mkdir -p /c/Users/arjit/niva-evidence/2026-11-05
cp -a backend/.pgdata /c/Users/arjit/niva-evidence/2026-11-05/pgdata-copy-$(date +%Y%m%d-%H%M)

# logical dump (start the cluster read-only, dump, stop it)
"/c/Program Files/PostgreSQL/18/bin/pg_dump" --format=custom \
  --file=/c/Users/arjit/niva-evidence/2026-11-05/niva-$(date +%Y%m%d-%H%M).dump "$DATABASE_URL"
"/c/Program Files/PostgreSQL/18/bin/pg_restore" --list <the dump> | wc -l   # verifies the archive, touches nothing
```

**Step 1 — read-only gap report.**

```bash
npm run db:migrate:verify     # expect FAILs: admin_audit, archive columns, indexes, stale bodies, ledger
npm run db:migrate:status     # expect "No ledger table … It DOES contain the NIVA schema"
```

**GATE:** if `verify` reports any missing object **other than** the list in §5, stop and
re-plan; do not baseline a database that is worse than documented.

**Step 2 — close the `0002` gap (idempotent, creates one index).**
Pre-check for rows that would violate the new unique index (read-only):

```sql
select customer_id, vendor_id, coalesce(plant_id, '00000000-0000-0000-0000-000000000000'::uuid) as p, count(*)
from reviews group by 1,2,3 having count(*) > 1;
```

Empty result → `npm run migrate:installers`. **GATE:** any row returned means a uniqueness
conflict exists and deduplication is a product decision — stop.

**Step 3 — adopt 0001–0010 (writes ledger rows only).**

```bash
npm run db:migrate:baseline -- --through 0010_shop_categories --confirm
npm run db:migrate:status      # 10 APPLIED, 2 PENDING, 0 DRIFT
```

**Step 4 — apply the two real migrations (additive DDL only).**

```bash
npm run db:migrate -- --dry-run   # must list exactly 0011 and 0012 as "would apply"
npm run db:migrate
```

**Step 5 — verify.**

```bash
npm run db:migrate:verify         # must end "0 failed"
npm start                         # then: curl -i http://127.0.0.1:4000/api/plants → 200
```

---

## 11. Risks and mitigations

| # | Risk | Mitigation |
|---|---|---|
| R1 | Byte-copy backup is not proven restorable | Start the **copy** on port 5434 and run `select count(*) from plants` (=28) before touching the original |
| R2 | `0002`'s unique index fails on duplicate reviews | read-only duplicate query in Step 2; stop if non-empty |
| R3 | `baseline` with the wrong `--through` silently marks 0011/0012 as done | `status` immediately after must show exactly 2 PENDING; `verify` checks body predicates |
| R4 | Script migrations are non-transactional; a failure leaves partial DDL | all scripts are `if not exists`-guarded and re-runnable; re-run after fixing the cause, then `verify` |
| R5 | `dev-db.mjs` will not repair this in future — a rebuilt cluster starts from `schema.sql` again | after remediation, `schema_migrations` records the truth; a *new* cluster must be initialised with `npm run db:migrate` (follow-up recommendation, §14) |
| R6 | Hand-adding `archived_at` would leave the DB unadoptable and hide the missing `admin_audit`/indexes | **prohibited** — `0011` is the only sanctioned source, and `verify` asserts the full object set |
| R7 | Running `apply-schema.mjs` here | **prohibited** — not idempotent; aborts on existing types |
| R8 | API started against a half-migrated DB | sequence keeps the API stopped until Step 5 |

---

## 12. Rollback strategy

The registry has **no down-migrations**, and none is needed: steps 3–4 are additive.

| Failure point | Rollback |
|---|---|
| After Step 2 or 3 | Nothing structural changed except one index and ledger rows. `drop index if exists idx_reviews_store_review` and `drop table schema_migrations` restore the prior state exactly (optional — both are harmless). |
| After Step 4 (`0011`/`0012`) | Restore-forward: re-run the two scripts (idempotent). No data was rewritten. |
| Anything worse | Stop the API, stop the cluster, `mv backend/.pgdata backend/.pgdata.broken`, restore the Step-0 copy to `backend/.pgdata`, start. Cluster-level restore is always possible because the whole cluster was copied. |
| Hosted/production equivalent | `createdb niva_restore` + `pg_restore`, repoint `DATABASE_URL`. Out of scope here. |

---

## 13. Expected verification queries

```sql
-- ledger
select count(*) as applied, min(applied_at), max(applied_at) from public.schema_migrations;   -- 12
select migration_id, checksum is not null from public.schema_migrations order by migration_id;

-- archive column family
select column_name, data_type, is_nullable from information_schema.columns
 where table_name = 'plants' and column_name in ('archived_at','archived_by','archive_reason');

-- audit table + guards
select to_regclass('public.admin_audit') is not null as admin_audit;
select tgname from pg_trigger where tgname like 'trg_admin_audit%';                          -- 2
select indexname from pg_indexes where schemaname='public' and indexname like 'idx_admin_audit%'; -- 5

-- indexes the API depends on
select indexname from pg_indexes where schemaname='public'
 and indexname in ('idx_reviews_store_review','idx_plants_active_created','idx_plants_active_vendor'); -- 3

-- archived-aware function bodies
select p.proname,
       pg_get_functiondef(p.oid) like '%archived_at is null%' as archived_aware
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname='public' and p.proname in ('vendors_for_plant_name','nearby_vendors');        -- both true

-- data preserved
select count(*) from plants;                    -- still 28 (0011/0012 touch no rows)
select count(*) from users;                     -- unchanged
```

Runner-level and HTTP-level proof:

```
npm run db:migrate:status   → 12 APPLIED, 0 pending, 0 drifted
npm run db:migrate:verify   → 0 failed
GET /api/plants             → 200 with plant rows
GET /api/vendors/nearby     → 200 (exercises nearby_vendors)
```

---

## 14. Structural follow-up (not part of remediation)

The launcher is the reason this recurs. Recommended separately, after this batch:

1. `dev-db.mjs` should, after a first-run `applySchema()`, run the same code path as
   `db:migrate` (or refuse to start with a message pointing at it) so a fresh embedded
   cluster is ledgered from birth.
2. `database/README.md` §“Current local development database” must be refreshed — it still
   claims “missing exactly one object” from Batch C.

Neither is required to fix `/api/plants`, and neither is proposed for execution here.

---

## 15. Approval requirements

This batch executed **nothing**. Each of the following needs explicit approval:

| Id | Action | Writes |
|---|---|---|
| A1 | Start the embedded cluster (already stopped) to take a `pg_dump` and run read-only `verify`/`status` | **no** (dump is a file outside the DB) |
| A2 | `npm run migrate:installers` — creates `idx_reviews_store_review` (+ pre-existing no-ops) | index only |
| A3 | `npm run db:migrate:baseline -- --through 0010_shop_categories --confirm` | ledger rows only |
| A4 | `npm run db:migrate` — applies `0011`, `0012` | additive DDL |
| A5 | `npm start` + HTTP check of `/api/plants` | no |

Not requested, and not to be done: `apply-schema.mjs`, manual `archived_at`, any
`drop`/`truncate`, editing any historical migration, touching `backend/.env` or Git history.

---

## 16. Open items the live run will settle

Items 1 and 2 were **settled by A1** — see §17 (the verified gap is exactly §5.1 + §5.2, with no surprises).

3. ~~Row counts for `orders`, `vendor_service_bookings`, `reviews`~~ — **settled by A2 pre-check (§18):** 757 / 275 / 29.
4. ~~Whether any duplicate review rows block `idx_reviews_store_review`~~ — **settled by A2 pre-check (§18): 0 duplicate groups.** The Step 2 gate is clear.

---

## 17. A1 execution record (2026-11-05) — backup + read-only verification

A1 ran to completion. **No schema or data change was made**: no migration, no installer, no ledger, no baseline.

### 17.1 Backups (both outside the project directory)

| Artefact | Location | Size | Integrity |
|---|---|---|---|
| Byte-level cluster copy | `C:/Users/arjit/niva-evidence/2026-11-05/pgdata-copy-20261105-150326` | 532,540,499 B · 22,517 files | manifest SHA-256 **`66e4fbefdc7041ea2dad8f9928c1d5aaa0e58b3b855eecb7edf8025a3a34bb79`** — **identical** to the source manifest (per-file sha256 over sorted relative paths) |
| Logical dump (custom format) | `C:/Users/arjit/niva-evidence/2026-11-05/niva-logical-20261105-150833.dump` | 399,134 B | SHA-256 **`3d2bc4c14ce33cf5b7448c383b5c2d8faa0c0f3c15ca86128f48edf18112ae6a`**; `pg_restore --list` exit **0**, **247 TOC entries**, **32 TABLE public entries** |

The copy was taken while the cluster was **stopped but not cleanly shut down** — it inherited the crash state from I3-A (see §17.7). “Stopped” here means *no process was running*, not *clean shutdown*. The dump was taken from the running instance, after crash recovery completed.

> The copy is a snapshot of the **pre-A1** state. The original cluster has since undergone crash recovery and a shutdown checkpoint, so re-hashing the live directory will no longer match — by design. A rollback would return the database to this pre-A1 state.

**Not done:** a full restore drill (`pg_restore` into a scratch database). A1 authorised `pg_restore --list` only. The archive is proven readable and complete at the TOC level, not proven restorable end-to-end.

### 17.2 Cluster identity confirmed on the running instance

```
database niva | port 5433 | PostgreSQL 18.6 | public tables 32 | plants 28
```

Port 5433 had no listener beforehand; the unrelated system PostgreSQL service on **5432** (postmaster PID 10860) was never touched.

### 17.3 Incident handled during A1

The I3-A shutdown was **abrupt** (launcher killed), so `pg_controldata` reported *“in production”* and an orphaned embedded postmaster (**PID 9728**, parent 8232 dead, image `node_modules/@embedded-postgres/windows-x64/native/bin/postgres.exe`) still held the shared-memory block. `pg_ctl` therefore refused to start with *“pre-existing shared memory block is still in use”*.

Resolution: the orphan was identified by image path and dead parent, force-terminated (`taskkill /F`) at ≈15:19, and the cluster then started normally (crash recovery replayed WAL).

**The orphan post-dates the backup.** It was an `io_worker` child of postmaster **8232**, which was created by the interrupted *later* run at ≈15:08 — four minutes after the copy finished. It therefore cannot have influenced the copy, and it existed while the dump was taken (§17.7).

Final state, verified: `pg_ctl stop -m fast` → **“Database cluster state: shut down”**, port 5433 closed, `postmaster.pid` removed. This is *better* than the state A1 inherited.

### 17.4 `db:migrate:verify` — exact result (read-only)

Target: `127.0.0.1:5433/niva (user niva, password redacted)` · runner 1.0.0 · registry 12 migrations.

**12 passed · 1 warning · 9 failed** — exit code 1.

| Check | Status | Detail |
|---|---|---|
| extension pgcrypto / pg_trgm | PASS | installed |
| extension postgis | WARN | not installed; haversine fallback |
| required tables (33) | **FAIL** | missing: `admin_audit` |
| ledger `public.schema_migrations` | **FAIL** | missing |
| migration-added columns (16) | **FAIL** | missing: `plants.archived_at`, `plants.archived_by`, `plants.archive_reason`, `admin_audit.outcome`, `admin_audit.before_state`, `admin_audit.after_state` |
| enums (9 of 9) | PASS | user_role, verification_status, availability_status, enquiry_status, contact_method, order_status, delivery_type, payment_status, booking_status |
| required indexes (55) | **FAIL** | missing 8: `idx_reviews_store_review`, `idx_plants_active_created`, `idx_plants_active_vendor`, `idx_admin_audit_time`, `idx_admin_audit_entity`, `idx_admin_audit_admin`, `idx_admin_audit_action`, `idx_admin_audit_request` |
| foreign keys (22) | **FAIL** | missing: `plants.archived_by → users.id`, `admin_audit.admin_user_id → users.id` |
| functions (8) | **FAIL** | missing: `admin_audit_immutable`, `admin_audit_no_truncate` |
| archived-aware functions (2) | **FAIL** | stale bodies: `vendors_for_plant_name`, `nearby_vendors` |
| triggers (19) | **FAIL** | missing: `trg_admin_audit_immutable`, `trg_admin_audit_no_truncate` |
| shop categories (10) | PASS | 10 rows, no duplicates |
| ledger coverage | **FAIL** | no `schema_migrations` table |

### 17.5 What this proves

- The measured gap is **exactly** the set predicted in §5.1 and §5.2 — nothing missing beyond it. The **Step 1 gate is satisfied**.
- Everything `0003`–`0010` creates is **present** (32 of 33 tables, all 9 enums, all 10 categories, 47 of 55 indexes), confirming those migrations were applied by hand and need **adoption, not re-execution**.
- `0002` is complete **except** `idx_reviews_store_review` — matching the Batch C note. Step 2 (`migrate:installers`) is the only 0002 gap.
- Both archived-aware functions exist by name with **pre-0011/pre-0012 bodies**, so `0011` and `0012` must actually run (a baseline alone would leave the stale bodies and fail `verify`).

### 17.6 Still open after A1

1. Duplicate-review pre-check before Step 2 (uniqueness risk R2).
2. Row counts for `orders`, `vendor_service_bookings`, `reviews` (how much history a rollback would cost).
3. A full restore drill, if wanted.

**No further action taken. Awaiting approval for A2.**

### 17.7 Backup-consistency review (evidence-only, 2026-11-05)

Reconstructed from NTFS timestamps, the artefacts themselves, the two server logs and the process records. **No PostgreSQL instance was started, no process was touched, nothing was connected to, and neither backup was modified** (both were re-hashed: unchanged).

#### Timeline (local time, IST)

| Time | Event | Evidence |
|---|---|---|
| 2026-11-04 21:37:14 | last write to `global/pg_control`; I3-A stopped the launcher abruptly | `pg_control` mtime, live and inside the copy |
| 15:03:27.028 | byte-copy destination directory created (**copy start**) | NTFS `CreationTime` of `pgdata-copy-20261105-150326` |
| 15:04:24.749 | last file written to the copy (**copy complete**, ≈58 s) | latest file `CreationTime`; 0 files created ≥10 min after the directory |
| 15:04:25 – ~15:05 | manifest hashing of source and copy → identical digests | A1 output |
| ~15:08:33 | second launcher run starts embedded Postgres (postmaster **8232**) | dump name stamp `150833`; `postmaster.pid` observed as 8232 in A1's state check; `pg-server-a1.log` at 15:14:35 requires a prior start |
| 15:08:33 – 15:09:13.051 | `pg_dump` runs | dump `CreationTime` 15:09:12.527 / `LastWriteTime` 15:09:13.051 |
| ~15:13 | that run is killed by the tool timeout; postmaster 8232 dies, child **9728** (`--forkchild="io_worker"`) survives | 9728's recorded parent was 8232; `postmaster.pid` absent but its shared-memory block still in use |
| 15:14:35 | `pg_ctl start` refuses: *pre-existing shared memory block is still in use* | `pg-server-a1.log` |
| ≈15:19 | orphan 9728 force-terminated | command record |
| 15:20:17 – 15:20:28 | clean start (recovery logged) → verify → `pg_ctl stop -m fast` → *shut down* | `pg-server-a1b.log` |

#### 1. Byte-copy consistency

- **Window:** start 15:03:27.028, completion 15:04:24.749.
- **No PostgreSQL process was alive for this data dir during the copy.** The copy proves it internally: it contains `postmaster.pid` naming **PID 17520** (the dead I3-A pid, confirmed absent from `tasklist`) and `global/pg_control` frozen at **2026-11-04 21:37:14**, state *in production*. A running postmaster rewrites both at startup, so either would have been newer/renamed had the server been up.
- **The orphan was terminated long after the copy** — it did not exist during it. 9728 was an `io_worker` child of postmaster 8232, created by the 15:08 run; it was killed at ≈15:19.
- **Paths:** source `C:/Users/arjit/Desktop/react/niva/backend/.pgdata` → destination `C:/Users/arjit/niva-evidence/2026-11-05/pgdata-copy-20261105-150326`.
- **No modification after A1:** re-hashing the copy reproduces `66e4fbef…a3a34bb79` exactly; no file in it was created after 15:04:24.749; the live cluster has since diverged (`907bc0dd…`) because of recovery and a shutdown checkpoint — expected, and precisely why the copy is the rollback artefact.
- **What the identical manifests prove:** at hash time the copy held exactly the same set of relative paths and byte-identical contents as the source — no file missing, extra or altered.
- **What they do not prove:** that the source was transactionally clean (it was crash state); that the copy can be restored (no drill); that NTFS metadata beyond content survived (ACLs, alternate data streams, sparse/compressed attributes, hard links are not covered by `cp -a` on this platform); or that PostgreSQL will open the copy successfully.

#### 2. Logical dump

- **Ran 15:08:33 – 15:09:13** against `127.0.0.1:5433/niva`, served by postmaster **8232** (the only cluster on 5433; the 5432 service is unrelated).
- **Taken after crash recovery of that instance and before orphan termination.** A dump requires an accepting server, and PG performs recovery before accepting connections; the 15:20 run's log records the same recovery explicitly.
- **Caveat:** the 15:08 run's server log went to the lost run output (the tool timeout discarded it), so *that* instance's recovery is inferred from a successful connection plus a complete dump, not from a captured log line.
- **Archive unchanged and readable:** SHA-256 `3d2bc4c14ce33cf5b7448c383b5c2d8faa0c0f3c15ca86128f48edf18112ae6a` (identical to A1), `pg_restore --list` exit **0**, 247 TOC entries, 32 `TABLE public` entries.
- **Readability ≠ restore test:** listing proves the archive is a well-formed, complete custom-format archive whose TOC can be enumerated. It does not prove that `pg_restore` reproduces the database, that objects restore in dependency order on a target, or that the data matches — none of which was attempted.

#### 3. Suitability

| Backup | Classification | Suitable for |
|---|---|---|
| Byte copy | **Consistent as a byte-for-byte copy; source was in crash state** | Rollback to the pre-A1 state — requires crash recovery on restore. **Not restore-tested.** |
| Logical dump | **Complete and readable archive from a recovered instance** | Data-level restore / object-level recovery into a fresh database. **Not restore-tested.** |

Neither backup should be described as “verified restorable”.

#### 4. A2 prerequisites (unchanged)

These still require a running PostgreSQL and were **not** executed:

1. Duplicate-review pre-check before `idx_reviews_store_review` is created (risk R2).
2. Row counts for `orders`, `vendor_service_bookings`, `reviews` (sizing what a rollback would cost).

#### 5. Conclusion

The A1 timeline is coherent and fully evidenced: the copy is a faithful image of a quiescent-but-crashed cluster at 15:04, the orphan belongs to a later run and cannot have contaminated it, and the dump is a valid archive produced after that run recovered the database. §17.1's “stopped” needed the crash-state clarification now recorded here; no other A1 claim required correction.

---

## 18. A2 pre-check execution record (2026-11-05) — read-only

Authorization: **A2 pre-check only**. Start the embedded cluster on 5433, confirm identity, read-only counts, duplicate pre-check, clean stop. Installer, ledger, baseline, `0011`/`0012`, any DML/DDL, API/frontend and both backups were out of scope and untouched.

### 18.1 Start and identity (before any query)

| Check | Result |
|---|---|
| Server | embedded PostgreSQL **18.6**, started 16:44:54 on port **5433**, `backend/.pgdata` |
| Prior state | clean — log: *database system was shut down at 2026-11-05 15:20:28* → **no crash recovery** this run |
| `current_database` / user / port | `niva` / `niva` / `5433` |
| `current_setting('data_directory')` | `C:/Users/arjit/Desktop/react/niva/backend/.pgdata` |
| `system_identifier` online | **7695003835792022508** |
| `system_identifier` from `pg_controldata` on that dir | **7695003835792022508** — **match** |

The identity is confirmed: the instance answering on 5433 is the cluster in `backend/.pgdata`, not some other server.

**Operational note:** `pg_ctl -w start` in this shell keeps the tool's stdout pipe open (the postgres child inherits it), so the call hits the tool timeout even though the server reached *ready to accept connections*. The postmaster (**11560**) was unaffected, kept running with a full child set, and was used as-is. No second start and no process cleanup was needed; nothing was killed.

### 18.2 Row counts (read-only)

Queried with `default_transaction_read_only=on`; all counts are plain `count(*)`.

| Table | Rows |
|---|---|
| `orders` | **757** |
| `vendor_service_bookings` | **275** |
| `reviews` | **29** |

Sizing implication: a rollback would discard 757 orders and 275 bookings — small enough that the byte copy plus dump remain a proportionate safety net.

### 18.3 Duplicate-review pre-check (risk R2)

The unique index keys on `(customer_id, vendor_id, coalesce(plant_id, '0000…0'))`, so the check groups by exactly that expression:

```sql
select customer_id, vendor_id,
       coalesce(plant_id, '00000000-0000-0000-0000-000000000000'::uuid) as plant_key,
       count(*) as n
from reviews
group by 1,2,3
having count(*) > 1;
```

**Result: 0 rows** (group count also `0`). **The Step 2 gate is clear** — `create unique index … idx_reviews_store_review` cannot fail on existing data.

Boundary facts that matter for the same statement:

| Fact | Value | Consequence |
|---|---|---|
| `reviews.customer_id is null` | 0 | No NULL-key rows; unique indexes ignore NULLs, so nothing hides there |
| `reviews.vendor_id is null` | 0 | as above |
| `reviews.plant_id is null` | 25 | Store-level reviews; the `coalesce` maps them to the zero UUID exactly as the index will |
| `reviews.plant_id` column present | 1 | `add column if not exists` in `0002` is a no-op |
| `reviews_customer_id_vendor_id_key` present | 0 | Already gone; the `do $$ … drop constraint … $$` block is a no-op |
| `idx_reviews_store_review` present | 0 | Matches `verify`; this is the only 0002 gap |

So `migrate:installers` would, in practice, execute **one structural change** (the unique index) plus idempotent re-creations of the plant rating trigger/function and `vendor_installers`. That remains **not yet run**.

### 18.4 Shutdown and containment

| Check | Result |
|---|---|
| `pg_ctl -m fast -w stop` | exit **0**, *server stopped* |
| `pg_controldata` state | **shut down** (pg_control last modified 16:50:14) |
| `postmaster.pid` | removed |
| postgres processes for `backend/.pgdata` | **0** |
| connect to 5433 | **Connection refused (10061)** — no listener |
| unrelated 5432 service | postmaster **10860** alive, child set unchanged — **not touched** |
| backups | dump SHA-256 still `3d2bc4c1…`; byte copy untouched |
| Git | HEAD `718318b`, 0 staged; no commit, no push |
| writes performed | **none** — every session ran read-only; no DDL, no DML, `schema_migrations` never referenced |

**A2 pre-check complete. Awaiting separate approval for the installer stage (`npm run migrate:installers`).**
