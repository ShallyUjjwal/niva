# NIVA — Backup and Restore Runbook

**Status:** backup utility verified locally; **no scheduled off-host job or alert endpoint is provisioned**.
**Applies to:** the PostgreSQL database. Images are backed up separately through bucket versioning/replication (`docs/STORAGE.md`).

## 1. Targets

| Metric | Target | How it is met |
|---|---|---|
| Recovery point objective (RPO) | **≤ 24 hours** | A scheduled daily logical dump copied off-host. A provider point-in-time-recovery add-on can reduce this; NIVA does not configure one. |
| Recovery time objective (RTO) | **≤ 2 hours** | Restore the latest verified dump into a fresh database, verify, then repoint the app. Practice quarterly. |
| Retention | **14 days by default** | Retention is opt-in (`--prune`); normal backups never delete anything. |
| Verification | **Every backup** | `pg_restore --list` + SHA-256 sidecar. A restore drill is additionally required before a migration and quarterly. |

These are operational targets, not a guarantee. A backup is not a recovery point until it is stored off the database host and has been restore-tested.

## 2. What the utility does

`backend/scripts/backup-db.mjs`:

1. Requires an explicit `DATABASE_URL` — it never falls back to a default database.
2. Runs `pg_dump --format=custom --no-owner --no-acl` into `BACKUP_DIR`.
3. Opens the archive with `pg_restore --list` to prove it is readable.
4. Writes `niva-<timestamp>.dump.json` with size, SHA-256, target host/database (no password) and `verified:true`.
5. Sends `backup.completed` or `backup.failed` to `OBSERVABILITY_WEBHOOK_URL` when configured.
6. Only deletes files when explicitly run with `--prune`; it matches only its own `niva-*.dump(.json)` names and only files older than `BACKUP_RETENTION_DAYS`.

It **never restores**, never drops a database and never prints the password.

## 3. Commands

Run from `backend/` (or use the root workspace command with an explicit path):

```bash
# Take and verify a backup
DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require' \
BACKUP_DIR=/var/backups/niva \
OBSERVABILITY_WEBHOOK_URL='https://alerts.example/hook' \
npm run db:backup

# Verify an existing archive without writing or deleting
DATABASE_URL='...' npm run db:backup:verify -- /var/backups/niva/niva-20261113T070833Z.dump

# Opt-in retention (only this tool's old files)
DATABASE_URL='...' BACKUP_RETENTION_DAYS=14 npm run db:backup -- --prune
```

Use the **external** Render database URL with `?sslmode=require` for an off-host backup. The app itself uses the internal URL on Render's private network.

The local verified dump from this pass is:

```text
.backups/niva-20261113T070833Z.dump
555,531 bytes
SHA-256 dd456769d66bb6cbef38fe93b4a95f25aa104b6a9ff102d3430cb8f236a38c2d
```

Do not delete it, move it into Git, or overwrite it with a later dump. `.backups/` is ignored by Git.

## 4. Schedule

No scheduler is created by this repository. Use one of:

- Render Cron Job: daily, `cd backend && npm run db:backup`, with `DATABASE_URL`, `BACKUP_DIR`, `BACKUP_RETENTION_DAYS` and `OBSERVABILITY_WEBHOOK_URL` supplied as secrets.
- An external scheduler on a trusted operator machine or CI secret store.
- A provider-native backup/PITR feature in addition to (not instead of) the logical dump.

Recommended schedule:

| Job | Cadence | Retention |
|---|---|---|
| Full logical dump + verification | Daily, off-peak | 14 days locally; 30–90 days off-host per policy |
| Copy to a second region/bucket | After every successful dump | Per provider lifecycle |
| Restore drill into a fresh database | Quarterly and before any migration | Delete the scratch DB after verification |
| Alert test | Monthly | Send a synthetic failure and confirm receipt |

`BACKUP_DIR` must be a persistent volume or a path synchronized off-host. A container-local `/tmp` path is not a backup.

## 5. Failure handling

A non-zero exit means the dump, archive check or metadata write failed. Treat it as an incident:

1. Do not delete any existing backup.
2. Check disk space, `pg_dump`/`pg_restore` availability and the database URL (without printing it).
3. Confirm the alert arrived; if not, fix the alert route separately.
4. Retry once. If it fails again, take a provider snapshot/PITR copy if available and escalate.
5. Do not run a destructive migration while the latest backup is unverified.

Common causes:

| Symptom | Likely cause | Action |
|---|---|---|
| `pg_dump: command not found` | Client tools not installed in the job image | Install the PostgreSQL client matching the server major version |
| `server version mismatch` | Old client tools | Use the provider's client version |
| `no matching host` / SSL error | External URL lacks `?sslmode=require` or firewall blocks it | Use the external URL with TLS; allow the scheduler egress |
| `permission denied` writing dump | `BACKUP_DIR` not writable by the job user | Use a persistent writable path |
| Empty/invalid archive | Disk full or interrupted process | Free space, retry, verify again |

## 6. Restore procedure (never over production)

The following is the only approved restore shape. **Never restore over an existing production database.** Restore into a new database, verify it, then promote by changing the app's `DATABASE_URL` after approval.

### 6.1 Prepare

```bash
export SRC='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'   # source of the dump, if needed
export ADMIN='postgres://USER:PASSWORD@HOST:PORT/postgres?sslmode=require'
export DUMP='/var/backups/niva/niva-20261113T070833Z.dump'
export TARGET_DB='niva_restore_20261113'
```

Confirm the archive first:

```bash
pg_restore --list "$DUMP" | head
sha256sum "$DUMP"
```

Compare the hash with the `.json` sidecar. Do not restore an archive with a mismatch.

### 6.2 Create a fresh target and restore

```bash
psql "$ADMIN" -c "create database $TARGET_DB"
pg_restore --no-owner --no-acl --dbname "postgres://USER:PASSWORD@HOST:PORT/$TARGET_DB?sslmode=require" "$DUMP"
```

If `pg_restore` reports individual object errors, stop and inspect them; do not use `--clean` against a database that already has data.

### 6.3 Verify before promotion

```bash
TARGET_URL="postgres://USER:PASSWORD@HOST:PORT/$TARGET_DB?sslmode=require"
DATABASE_URL="$TARGET_URL" npm run db:migrate:status
DATABASE_URL="$TARGET_URL" npm run db:migrate:verify
```

Minimum evidence:

- `schema_migrations` count matches the source (currently 15).
- `db:migrate:verify` reports 0 failed (PostGIS may be a warning).
- Row counts for `users`, `orders`, `order_items`, `order_financials` and `vendor_ledger_entries` match the source within the dump's point in time.
- `select count(*) from order_financials` equals `select count(*) from orders` for the migrated dataset.
- A reconciliation probe returns 0 discrepancies.
- The app's `/health` returns `{"ok":true,"db":"up"}` only after repointing a **staging** instance; never point production at the scratch database as a test.

### 6.4 Promote

1. Take a fresh backup of the current production DB.
2. Put the app in maintenance mode / stop writes if the product supports it.
3. Update the app's `DATABASE_URL` to the verified target.
4. Restart the service and run `/health`, login, catalogue, COD order and private-image checks.
5. Keep the old database intact for the rollback window. Do not drop it.
6. Record the restore timestamp, dump hash, verification output and operator in the incident log.

Rollback from a database promotion = repoint `DATABASE_URL` to the old database and redeploy the previous app version. Do not reverse-apply migrations.

## 7. Restore drill evidence (2026-11-13)

A fresh post-migration dump was restored into `niva_restore_verify_*` on the local PostgreSQL 18 cluster:

| Check | Result |
|---|---|
| Dump verification | `pg_restore --list` pass; 555,531 bytes; SHA-256 recorded |
| Restore | exit 0 into a fresh scratch database |
| Base tables | 42 |
| Applied migrations | 15 |
| Users | 561 |
| Orders | 757 |
| `order_financials` | 757 |
| Scratch database | dropped after verification |
| Development database | unchanged (the disposable-suite snapshot check also passed) |

This proves the dump format and restore path. It does **not** prove a hosted Render/R2 backup job or a production promotion; those remain owner actions.
