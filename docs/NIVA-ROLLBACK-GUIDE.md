# NIVA — Rollback Guide

**Prepared:** 2026-11-12
**Rule:** rollback is a deliberate, recorded operation. Never reset a database, never restore over the live database, and never delete the previous image or dump until the new release has been stable for the agreed window.

---

## 1. When to roll back

Trigger a rollback when any of these is true after a release:

- `/health` does not return `200` with `db: "up"` for more than 5 minutes.
- Login, catalogue, checkout or order tracking fails for multiple users.
- A migration failed or the schema verification reports any failure.
- Uploads fail because the bucket/credentials are misconfigured.
- A security regression is discovered (tokens accepted after revocation, role escalation, data exposure).

Do **not** roll back automatically on a single request error; capture the request id and logs first.

---

## 2. Application rollback (no schema change)

1. Render → service → **Settings** → confirm auto-deploy is **Off**, so a rollback is not overwritten.
2. Render → service → **Deploys** → select the last known-good deploy → **Redeploy**.
3. Wait for `/health` to return 200.
4. Run the smoke checks:

```bash
BASE=https://<service>.onrender.com
curl -fsS "$BASE/health"
curl -fsS "$BASE/api/categories" | head -c 120
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/auth/me"   # 401
```

5. Confirm the SPA loads and a COD order can be placed.
6. Record the image tag/commit, time and reason.

The Docker image is immutable; the previous deploy remains available in Render. Rebuilds are not required.

**Do not** change `DATABASE_SSL` to “fix” a rollback. The internal URL stays `false`; external migrations use `?sslmode=require`.

---

## 3. Frontend rollback (Vercel)

1. Vercel → **Deployments** → previous production deployment → **Promote to Production**.
2. Keep `VITE_API_URL` unchanged. If it was changed, promoting the old deployment restores its old embedded value.
3. If the API contract changed, roll back the backend too.
4. Verify the catalogue and login against the API.

No database action is needed for a frontend-only rollback.

---

## 4. Database rollback

Migrations are forward-only. Roll back by restoring the **pre-migration** verified dump into a **new** database.

1. Put the service in maintenance mode (scale to zero or disable traffic).
2. Locate the pre-migration dump and its recorded SHA-256; verify the hash.
3. Create a **new** PostgreSQL instance/database — never restore over the live one.
4. Restore using the external URL with TLS:

```bash
export TARGET_URL='postgres://USER:PASSWORD@HOST:PORT/NEW_DB?sslmode=require'
pg_restore --no-owner --no-privileges --dbname="$TARGET_URL" <pre-migration.dump>
```

5. Verify:

```bash
cd backend
DATABASE_URL="$TARGET_URL" npm run db:migrate:status
DATABASE_URL="$TARGET_URL" npm run db:migrate:verify
```

Expected: 0 failures (the PostGIS fallback warning is acceptable). If the dump predates later migrations, apply only those pending migrations and re-verify.

6. Compare key row counts with the backup manifest.
7. Update the Render service `DATABASE_URL` to the restored database’s **internal** URL and redeploy the previous image. Keep `DATABASE_SSL=false` for the internal URL.
8. Run `/health`, catalogue, login and a COD order.
9. Keep the old database intact and read-only until the incident is closed.

### If the failure is data corruption without a schema change

Use the most recent verified dump, not the pre-migration one, and document the recovery point objective actually achieved.

---

## 5. Storage rollback

- Objects are stored under immutable, server-generated keys. Rolling back the database does not roll back objects; orphaned objects are harmless but should be reconciled later.
- If bucket credentials were rotated, restore the previous credentials in Render → Environment, then redeploy. Do not make the bucket public as a workaround.
- If the bucket itself is unavailable, switch `STORAGE_DRIVER=local` only as a temporary local-disk fallback, and only with a persistent disk — the Render container is otherwise ephemeral. This is not a production solution.
- If a migration copied objects, the source directory is preserved by design; the migration never deletes source files.
- Verify the rollback with the upload/read test in `docs/STORAGE.md`; `/health` does not probe storage.

---

## 6. DNS / domain rollback

1. Re-point the DNS record to the previous provider target.
2. Keep TTL low during the change window.
3. Do not enable HSTS permanently until the domain has served HTTPS successfully; HSTS is browser-cached and makes an HTTP fallback impossible.
4. Verify TLS, CORS (`ALLOWED_ORIGIN`) and Socket.IO after the switch. Update `ALLOWED_ORIGIN` if the hostname changed, then redeploy Render.

---

## 7. Post-rollback checks

- `/health` 200 and `db: up`.
- Sign-up/login; token revocation behaves (logout-all then old token → 401).
- Catalogue and one plant detail.
- Cart → COD checkout → order history.
- Vendor login → order status update.
- Upload a catalogue image; fetch it; confirm it is in the bucket.
- Private image without signature → 403; owner signed link → 200.
- No new 5xx spike in logs; request ids correlate.
- Record the rollback in the incident log with timestamps, image/commit, dump hash and data-loss window.

---

## 8. What not to do

- Do not run `DROP DATABASE`, `TRUNCATE`, `apply-schema` or seed scripts to “fix” a rollback.
- Do not edit an applied migration to make verification pass.
- Do not delete the failed image or dump before the post-mortem.
- Do not restore over the live database in place.
- Do not disable authentication, CORS or payment guards to restore service.
- Do not set `DATABASE_SSL=true` against Render’s internal URL, or omit `?sslmode=require` on the external migration URL.
- Do not make the bucket public to restore image delivery.
