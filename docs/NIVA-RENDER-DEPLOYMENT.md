# NIVA — Render Deployment

**Prepared:** 2026-11-12
**Status:** configuration prepared; **nothing has been deployed or provisioned**.

The prepared topology is a **single-origin Docker web service**: Express serves the API, `/uploads`, Socket.IO and the built Vite SPA on one HTTPS origin. PostgreSQL is a separately managed Render database. Images live in a private external S3-compatible bucket — never on the container filesystem.

Use `docs/NIVA-DEPLOYMENT-HANDOFF.md` for the order of work and the Git plan. This document is the Render-specific procedure.

---

## 1. What already exists in the repository

| File | Purpose |
|---|---|
| `render.yaml` | Blueprint: Docker web service, health check `/health`, external DB, S3 env names, `autoDeployTrigger: "off"` |
| `backend/Dockerfile` | Multi-stage image: Vite build → backend production deps → non-root runtime |
| `backend/.dockerignore`, `.dockerignore` | Exclude `.env`, local database, uploads, tests and artifacts |
| `docs/STORAGE.md` | Private bucket policy, credentials, lifecycle and upload test |
| `docs/NIVA-DATABASE-DEPLOYMENT.md` | Backup, fresh migration, restore and verification |
| `docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md` | Every variable, source, secret/restart status |

---

## 2. Create the PostgreSQL database

1. Render Dashboard → **New → PostgreSQL**.
2. Choose the **same region** as the web service. Use a paid plan with managed backups for anything beyond a pilot.
3. After creation, copy both URLs from the database’s **Connections** panel:
   - **Internal Database URL** → the web service’s `DATABASE_URL`.
   - **External Database URL** → used only from your machine or a one-off job for migrations.
4. Do not run the application against the database until the migration in Section 6 has been verified.

### TLS rule (important)

- The **internal** URL is on Render’s private network and does **not** need TLS. Leave `DATABASE_SSL=false` (or unset). Setting `DATABASE_SSL=true` against the internal URL can fail certificate validation.
- The **external** URL is used for migrations and must require TLS: append `?sslmode=require`.
- The migration runner and migration scripts pass `DATABASE_URL` directly to `pg`; they do **not** read `DATABASE_SSL`. The query parameter is what enables TLS for those commands.

### Fresh database vs restoring data

- **Fresh** (recommended for the first production deployment): create an empty database, apply all 15 migrations, create the first admin, do not seed.
- **Restore**: use a verified dump from the source, restore into a **new empty** database, apply only later pending migrations, then verify. Do not restore over the live database.

Exact commands for both paths are in `docs/NIVA-DATABASE-DEPLOYMENT.md` Section 4.1/4.2. The short version:

```bash
# fresh, from the repository root
export DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
```

Expected: **15 applied, 0 pending, 0 drifted**, schema verify **0 failed** (PostGIS warning allowed).

Never run `npm run seed`, `apply-schema` or a demo seed against Render.

---

## 3. Create the private object bucket

Follow `docs/STORAGE.md`. The bucket must:

- block all public access;
- have no public read policy or public custom domain;
- allow only `PutObject`, `GetObject`, `DeleteObject` for the NIVA key;
- use server-side encryption;
- keep CORS disabled (the browser never talks to the bucket).

Set `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (if the provider needs one), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE=false` in Render. These are server-side secrets; never put them in Vercel or Git.

**Do not claim storage is working until** an upload has been stored and read back through the deployed API. The adapter has only been tested against a fake bucket so far.

---

## 4. Create the web service

### Option A — Blueprint (recommended)

1. Push the reviewed repository to GitHub (owner action; not performed here).
2. Render → **New → Blueprint** → select the repository.
3. Render reads `render.yaml` and creates the `niva` Docker service.
4. Fill every `sync: false` variable in the dashboard. Never commit values.
5. Confirm **Auto-Deploy is Off** and there is **no disk**.

### Option B — Manual

| Dashboard field | Exact value |
|---|---|
| Type | **Web Service** |
| Runtime | **Docker** |
| Repository | your NIVA repository |
| Name | `niva` |
| Region | Same as the PostgreSQL instance |
| Branch | `master` or the reviewed release branch |
| Root Directory | **blank** (repository root) |
| Dockerfile Path | `backend/Dockerfile` |
| Docker Build Context Directory | `.` (repository root) |
| Docker Command | **blank** — use the image `CMD` |
| Health Check Path | `/health` |
| Auto-Deploy | **Off** |
| Instance Type | **Starter** |
| Persistent Disk | **None** (uploads are in object storage) |
| Port | leave unset; Render injects `PORT` |

Do not set a custom start command. The image’s `CMD` is `node backend/src/index.js`; the app binds `0.0.0.0` in production and reads Render’s `PORT`.

---

## 5. Environment variables

The canonical table with purpose, source, secret status and restart behaviour is `docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md`. At minimum:

| Variable | Required | Value |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `DATABASE_URL` | yes | **Internal** Render URL (secret) |
| `DATABASE_SSL` | no | `false`/unset for internal; **do not set true** |
| `DATABASE_POOL_MAX` | no | `10` |
| `JWT_SECRET` | yes | Render-generated or ≥ 32 random chars (secret) |
| `JWT_EXPIRES_IN` | no | `7d` |
| `ALLOWED_ORIGIN` | yes | Exact frontend origin(s), comma-separated, no wildcard/path |
| `TRUST_PROXY_HOPS` | yes | `1` behind Render |
| `PAYMENTS_LIVE` | yes | `false` until a gateway is integrated and verified |
| `STORAGE_DRIVER` | yes | `s3` |
| `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | yes for S3 | Private bucket values (last two secret) |
| `S3_ENDPOINT` | conditional | R2/MinIO endpoint; AWS may omit |
| `S3_FORCE_PATH_STYLE` | no | `false` for R2/AWS; `true` for some MinIO |
| `UPLOAD_DIR` | no | `/tmp/niva-uploads` (fallback only) |
| `GARDEN_IMAGE_SIGNING_SECRET` | no | Separate HMAC key; falls back to `JWT_SECRET` (secret) |
| `HF_TOKEN` / `LEONARDO_API_KEY` | no | Optional AI providers (secret) |
| `ENABLE_HSTS` | no | Leave unset in production; HSTS defaults on once HTTPS works |

**Never** set `ENABLE_DEMO_ACCOUNTS`, `DEMO_ACCOUNT_PASSWORD` or `ADMIN_PASSWORD` on Render.

---

## 6. Run migrations

Migrations are **not** run automatically by the image. From a trusted machine, using the external URL:

```bash
export DATABASE_URL='<Render EXTERNAL database URL>?sslmode=require'
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
```

Before the first production migration, take and verify a backup (see `docs/NIVA-DATABASE-DEPLOYMENT.md`). Never run `npm run seed` against Render.

If Render private networking is unavailable from your machine, use a Render **one-off job** built from the same image and run:

```bash
node database/migrations/runner.mjs status
node database/migrations/runner.mjs apply
node database/migrations/runner.mjs verify
```

The job must have the service’s `DATABASE_URL` (internal) present. Do not use a one-off job to run seeds.

### First administrator

There is no default admin and public signup cannot create one. On a trusted machine:

```bash
export DATABASE_URL='<external URL with ?sslmode=require>'
node backend/scripts/create-admin.mjs admin@example.com --create
```

The script prompts for the password (minimum 12 characters). Do not put the password in argv, Render environment, a log or Git. Omit `--create` to promote an existing user.

---

## 7. Deploy and verify

1. Trigger a manual deploy.
2. Wait for the health check: `GET /health` must return `200` with `{"ok":true,"db":"up"}`.
3. Verify the built SPA is served at `/`.
4. Run the smoke sequence:

```bash
BASE=https://<service>.onrender.com
curl -fsS "$BASE/health"
curl -fsS "$BASE/api/categories" | head -c 200
curl -fsS "$BASE/api/plants" | head -c 200
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/auth/me"       # 401
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/uploads/missing.png" # 404
```

5. Sign up a real test customer and place a COD order; confirm it appears in My Orders.
6. Sign in as a vendor and advance the order; confirm tracking updates.
7. Upload a product image and confirm it is served from `/uploads/...` and exists in the private bucket.
8. Confirm `PAYMENTS_LIVE=false` and that online checkout shows the test-mode notice.
9. Check Render logs for `startup` with `env=production`, no secret values, and no repeated database errors.

A green health check is not acceptance. Run the full checklist in `docs/NIVA-DEPLOYMENT-HANDOFF.md`.

---

## 8. Operations

- **Graceful shutdown:** the production entrypoint handles `SIGTERM`, stops accepting connections, closes Socket.IO, drains HTTP and ends the pool (15 s hard limit). `render.yaml` allows a 30 s shutdown window.
- **Restart:** Render may restart the container at any time; the filesystem is ephemeral. Object storage is the only durable image store.
- **Scaling:** in-memory rate limits and Socket.IO rooms are per instance. Keep one instance until a shared limiter and Socket.IO adapter exist.
- **Backups:** Render managed backups (if the plan includes them) plus independent logical dumps. Test a restore quarterly.
- **Monitoring:** add an external uptime check against `/health` and an error tracker; neither is configured in code.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Deploy fails before listening with a TLS/certificate error | `DATABASE_SSL=true` while using the internal URL | Set `DATABASE_SSL=false`/unset; internal Render networking does not use TLS |
| `db:migrate` fails with “no pg_hba.conf entry … SSL off” | External URL lacks TLS | Append `?sslmode=require`; do not set `DATABASE_SSL` for the migration runner |
| App refuses to start: `ALLOWED_ORIGIN` | Missing/wildcard origin in production | Set the exact Vercel or Render origin; no `*`, path or trailing slash |
| App refuses to start: `JWT_SECRET` | Missing, too short, or the public dev placeholder | Set a random ≥ 32-character secret |
| App refuses to start: `PAYMENTS_LIVE` | `true` without a gateway | Set `false` |
| Health check fails | Database unreachable or migrations not applied | Check the internal URL, database status, and `db:migrate:verify` |
| Uploads return 503 | Bucket credentials/region/endpoint wrong, or public access blocked incorrectly | Verify the S3 values and the least-privilege policy; do not make the bucket public |
| Images disappear after redeploy | `STORAGE_DRIVER=local` or missing S3 config | Set `STORAGE_DRIVER=s3` and complete the bucket configuration |
| CORS errors in the browser | `ALLOWED_ORIGIN` is not the exact Vercel origin | Update it and redeploy Render |

---

## 10. Rollback

See `docs/NIVA-ROLLBACK-GUIDE.md`. In short: redeploy the previous image; if the database changed, restore the verified pre-migration dump into a **new** database and repoint `DATABASE_URL`. Never restore over the live database in place. Keep `PAYMENTS_LIVE=false` throughout.
