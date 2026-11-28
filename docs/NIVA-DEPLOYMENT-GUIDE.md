# NIVA — Deployment Guide

**Prepared:** 2026-11-12
**Status:** deployment-ready configuration, **not deployed**. No provider resource has been created, no migration has run against a hosted database, and no credentials are stored in the repository.
**Audience:** someone who has not used Docker, Render or Vercel before. Follow the steps in order; do not skip the backup gate.

Provider detail lives in:

- `docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md` — every variable and dashboard field
- `docs/NIVA-RENDER-DEPLOYMENT.md`
- `docs/NIVA-VERCEL-DEPLOYMENT.md`
- `docs/NIVA-DATABASE-DEPLOYMENT.md`
- `docs/STORAGE.md`
- `docs/NIVA-ROLLBACK-GUIDE.md`
- `docs/NIVA-DEPLOYMENT-HANDOFF.md` — Git plan and acceptance checklist
- `docs/NIVA-PRODUCTION-READINESS.md`

---

## 1. What you are building

```text
Browser
  ├── Vercel: React/Vite static SPA
  └── Render: Docker web service
        ├── Express REST API
        ├── /uploads image streaming
        ├── Socket.IO realtime
        └── PostgreSQL (Render, internal URL)
              └── images actually live in a private S3-compatible bucket
```

There are two supported topologies:

| Topology | When to use | Key settings |
|---|---|---|
| **Split origin (this guide)** | Frontend on Vercel, API on Render | `VITE_API_URL` on Vercel; exact `ALLOWED_ORIGIN` on Render |
| Single origin | Smallest surface; Render serves the SPA too | `VITE_API_URL` unset; `ALLOWED_ORIGIN` = Render origin |

Do not mix them. If Vercel hosts the frontend, it must call the Render API explicitly.

**Pilot rule:** COD is the default. Keep `PAYMENTS_LIVE=false` until provider credentials and the owner's approval are in place. The Razorpay, Resend, vendor-ledger and backup code paths are implemented, but the external provider, email-delivery, bucket and scheduled-backup integrations are **not externally verified** in this environment. See `docs/NIVA-FINAL-PRODUCTION-READINESS.md`.

---

## 2. What you need before starting

- [ ] A GitHub account and permission to push the repository.
- [ ] A Render account (paid Starter service and PostgreSQL; free instances are not suitable for an always-on pilot).
- [ ] A private S3-compatible bucket: Cloudflare R2, AWS S3, MinIO or Backblaze B2.
- [ ] A Vercel account.
- [ ] A password manager or secret manager for `JWT_SECRET`, database URLs, S3 keys and the admin password.
- [ ] A local machine with Node.js 22+, npm and (for the image check) Docker Desktop.
- [ ] Optional: a domain name. Do not add it until the provider URLs work.

---

## 3. Step 1 — GitHub

The current tree is intentionally uncommitted. Read `docs/NIVA-DEPLOYMENT-HANDOFF.md` Section 3 before running anything.

1. Inspect what changed:

```bash
git status --short
git diff --stat
```

2. Create a release branch:

```bash
git switch -c release/production-handoff
```

3. Stage only the intended application and deployment files. **Do not use `git add -A` or `git add .`.**

```bash
git add backend/src backend/test backend/scripts \
  backend/package.json backend/package-lock.json backend/.env.example backend/README.md \
  database frontend/src frontend/public frontend/package.json frontend/.env.example \
  frontend/vite.config.js package.json package-lock.json scripts e2e .github
git commit -m "feat: complete NIVA marketplace implementation and verification"

git add render.yaml backend/Dockerfile backend/.dockerignore .dockerignore \
  frontend/vercel.json docs README.md
git commit -m "docs: prepare production deployment handoff"
```

4. Verify no forbidden path is staged:

```bash
git diff --cached --name-only
git diff --cached --check
```

You must not see `.env`, `.backups/`, `*.dump`, `node_modules`, `frontend/dist`, `backend/uploads`, `backend/.pgdata` or `qa/`.

5. Push after the owner approves:

```bash
git push -u origin release/production-handoff
```

If you deploy from `master`, merge through your normal pull-request process first. Nothing in this guide pushes for you.

---

## 4. Step 2 — Create Render PostgreSQL

1. Render Dashboard → **New → PostgreSQL**.
2. Name it (e.g. `niva-db`), choose the **same region** you will use for the web service, and a paid plan with backups.
3. Wait until status is **Available**.
4. Open **Connections** and copy:
   - **Internal Database URL** — goes into the Render web service.
   - **External Database URL** — used only by you for migrations/backups.

**Do not** put the external URL in the web service. **Do not** append TLS parameters to the internal URL.

### Understanding the two URLs

| URL | Used by | TLS |
|---|---|---|
| Internal | Render web service | No TLS; private network. `DATABASE_SSL=false`/unset. |
| External | Your machine / one-off migration job | Append `?sslmode=require`. |

The migration runner does not read `DATABASE_SSL`; it passes the URL directly to `pg`. That is why the external URL needs the query parameter.

---

## 5. Step 3 — Prepare the database

Choose **one** path.

### Path A — Fresh empty database (recommended for the first production deployment)

Run from the repository root. Use the **external** URL:

```bash
export DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
cd backend

npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
```

Expected:

- `15 applied · 0 pending · 0 drifted · 0 unknown`
- schema verify **21 passed, 1 warning (PostGIS), 0 failed**

Do **not** run `npm run seed`, `apply-schema` or a demo seed.

Create the first administrator interactively:

```bash
cd ..
DATABASE_URL="$DATABASE_URL" node backend/scripts/create-admin.mjs admin@example.com --create
```

The script prompts for a password (minimum 12 characters). Store it in your password manager. Do not put it in Render or Git.

### Path B — Restore existing NIVA data

Only if you genuinely want the existing data. The local development database contains test/demo accounts and orders.

1. Take a fresh custom-format dump and verify its table of contents:

```bash
export SOURCE_URL='postgres://…'
pg_dump --format=custom --no-owner --no-privileges \
  --file "niva-$(date +%Y%m%d-%H%M%S).dump" "$SOURCE_URL"
pg_restore --list "niva-….dump" >/tmp/niva-toc.txt
sha256sum "niva-….dump"
```

2. Create a **new empty** Render PostgreSQL instance. Never restore over the live/pilot database.
3. Restore with TLS:

```bash
export TARGET_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
pg_restore --no-owner --no-privileges --dbname="$TARGET_URL" "niva-….dump"
```

4. Apply only later pending migrations and verify:

```bash
cd backend
DATABASE_URL="$TARGET_URL" npm run db:migrate:status
DATABASE_URL="$TARGET_URL" npm run db:migrate -- --dry-run
DATABASE_URL="$TARGET_URL" npm run db:migrate
DATABASE_URL="$TARGET_URL" npm run db:migrate:verify
```

5. Compare row counts and run the integrity queries in `docs/NIVA-DATABASE-DEPLOYMENT.md` before cutover.

A backup that has only been listed is not a tested backup. Keep the source database and dump until the new one has passed acceptance.

---

## 6. Step 4 — Create the private bucket

Follow `docs/STORAGE.md`. In the provider console:

1. Create a bucket/container. Example names: `niva-images-private`.
2. Block **all** public access. Do not attach a public custom domain.
3. Enable server-side encryption.
4. Create an access key limited to that bucket.
5. Grant only `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `arn:aws:s3:::niva-images-private/*`.
6. Do **not** grant `ListBucket`, `s3:*`, bucket-policy write, or public read.
7. Record the bucket name, region, endpoint (if not AWS), access key ID and secret key in your secret manager.

Examples:

| Provider | `S3_REGION` | `S3_ENDPOINT` | `S3_FORCE_PATH_STYLE` |
|---|---|---|---|
| AWS S3 | Your region, e.g. `ap-south-1` | Omit, or a regional S3 endpoint | `false` |
| Cloudflare R2 | `auto` | `https://<account>.r2.cloudflarestorage.com` | `false` |
| MinIO | Your region | Your MinIO HTTPS endpoint | often `true` |

Do not claim cloud storage works until the deployed upload test in Section 10 passes. The adapter’s tests used a fake bucket.

---

## 7. Step 5 — Create the Render backend

**Recommended order:** database migrated and bucket created first. A Blueprint can trigger an initial deploy immediately; do not apply it until the database and bucket are ready.

### Option A — Blueprint

1. Render → **New → Blueprint**.
2. Select the repository and the branch you pushed.
3. Render reads `render.yaml` and proposes the `niva` Docker service.
4. Confirm:
   - Runtime **Docker**
   - Dockerfile `backend/Dockerfile`
   - Build context `.`
   - Health check `/health`
   - **No disk**
   - Auto-deploy **Off**
5. Fill every `sync: false` value from Section 8. Do not commit values.
6. Apply and wait for the first deploy.

### Option B — Manual

| Field | Value |
|---|---|
| Type | Web Service |
| Runtime | Docker |
| Repository | your NIVA repository |
| Branch | your release branch / `master` |
| Root Directory | blank |
| Dockerfile Path | `backend/Dockerfile` |
| Docker Build Context | `.` |
| Docker Command | blank |
| Health Check Path | `/health` |
| Auto-Deploy | Off |
| Instance Type | Starter |
| Persistent Disk | None |

The Docker image builds the frontend, installs production backend dependencies, runs as the non-root `node` user, and starts with `node backend/src/index.js`. Do not override the command.

---

## 8. Step 6 — Configure backend variables

Set these in Render → service → **Environment**. The full table is in `docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md`.

### Must set

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | **Internal** Render PostgreSQL URL (secret) |
| `DATABASE_SSL` | `false` (internal URL; do not set true) |
| `JWT_SECRET` | Render “Generate” or `openssl rand -hex 32` (secret, ≥ 32 chars) |
| `ALLOWED_ORIGIN` | Exact Vercel origin, e.g. `https://niva.vercel.app` (no trailing slash) |
| `TRUST_PROXY_HOPS` | `1` |
| `PAYMENTS_LIVE` | `false` |
| `STORAGE_DRIVER` | `s3` |
| `S3_BUCKET` | Private bucket name |
| `S3_REGION` | Provider region / `auto` for R2 |
| `S3_ENDPOINT` | R2/MinIO endpoint; may be omitted for AWS |
| `S3_FORCE_PATH_STYLE` | `false` (R2/AWS) |
| `S3_ACCESS_KEY_ID` | Least-privilege key (secret) |
| `S3_SECRET_ACCESS_KEY` | Least-privilege secret (secret) |

### Recommended

`DATABASE_POOL_MAX=10`, `JWT_EXPIRES_IN=7d`, `UPLOAD_DIR=/tmp/niva-uploads`.

### Optional

`GARDEN_IMAGE_SIGNING_SECRET`, `HF_TOKEN`, `LEONARDO_API_KEY`, rate-limit overrides. AI is optional; leave the keys unset for the honest “not configured” state.

### Never set

`ENABLE_DEMO_ACCOUNTS`, `DEMO_ACCOUNT_PASSWORD`, `ADMIN_PASSWORD`.

### Circular dependency: CORS and the Vercel URL

Render needs the Vercel origin; Vercel needs the Render URL. Break the loop in this order:

1. Create the Vercel project **without deploying** so its production domain is assigned.
2. Put that exact domain in Render `ALLOWED_ORIGIN`.
3. Deploy Render and confirm `/health`.
4. Set Vercel `VITE_API_URL` to the Render URL and deploy Vercel.
5. If the Vercel domain differs from what you used, update `ALLOWED_ORIGIN` and redeploy Render.

---

## 9. Step 7 — Deploy the Render backend

1. Click **Manual Deploy → Deploy latest commit**.
2. Watch the build logs. A build failure before the server starts is usually a missing file, a Docker context problem, or a package/lock mismatch.
3. Wait for `/health`:

```bash
BASE='https://<render-service>.onrender.com'
curl -fsS "$BASE/health"
```

Expected: `200` and `{"ok":true,"db":"up"}`.

4. Check Render logs for `startup` with `env=production` and no secret values.
5. If the app refuses to start, read the variable name in the error and fix that variable. Do not disable the guard.

---

## 10. Step 8 — Deploy the Vercel frontend

1. Vercel → **Add New → Project** → import the repository.
2. Set:

| Field | Value |
|---|---|
| Framework Preset | Vite |
| Root Directory | `frontend` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |
| Node.js Version | 22.x |

3. Add environment variable for **Production**:

```text
VITE_API_URL=https://<render-service>.onrender.com
```

No trailing slash. Never add server secrets.

4. Deploy and open the Vercel URL.
5. If the catalogue is empty or requests go to `localhost:5173`, `VITE_API_URL` was missing at build time — set it and **redeploy**.
6. If the browser reports CORS, `ALLOWED_ORIGIN` on Render does not exactly match the Vercel origin. Fix it and redeploy Render.

`frontend/vercel.json` supplies the SPA rewrite. Do not add a second lockfile.

---

## 11. Step 9 — Connect and verify

### Quick smoke

| Check | Expected |
|---|---|
| `GET /health` | 200, `db: up` |
| Vercel homepage | 200, catalogue from Render API, no console errors |
| `GET /api/auth/me` anonymous | 401 |
| Signup → `/me` | 201 then 200 |
| `logout-all` → old token `/me` | 200 then 401 |
| Product image upload | 201, `/uploads/...` 200, the Vercel page loads it from the Render host, object in private bucket |
| COD order | Persisted; appears in My Orders; survives Render redeploy |
| `PAYMENTS_LIVE=false` | Online checkout shows test-mode notice |

### Full acceptance

Run every row in `docs/NIVA-DEPLOYMENT-HANDOFF.md` Section 8. That is the release gate, including vendor/admin flows, private images, error handling, CORS and persistence. Do not invite users before it passes.

---

## 12. Step 10 — Roll back if deployment fails

Full procedure: `docs/NIVA-ROLLBACK-GUIDE.md`.

### Backend code only

1. Render → service → **Deploys**.
2. Select the last known-good deploy → **Redeploy**.
3. Wait for `/health` 200.
4. Re-run the smoke checks.

### Frontend only

1. Vercel → **Deployments**.
2. Previous production deployment → **Promote to Production**.
3. Keep `VITE_API_URL` unchanged; if it changed, redeploying the old deployment restores its old value.

### Database changed

Migrations are forward-only. Do **not** reset or restore over the live database.

1. Stop new traffic / scale the service down.
2. Locate the pre-migration dump and verify its SHA-256.
3. Create a **new** PostgreSQL instance/database.
4. Restore the dump into it with `pg_restore --no-owner --no-privileges`.
5. Run `db:migrate:verify` and the integrity queries.
6. Point `DATABASE_URL` at the restored database and redeploy the previous image.
7. Keep the old database intact and read-only until the incident is closed.

### Storage

Rotate back to the previous bucket credentials if they were the cause. Never make the bucket public. Objects are immutable; rolling back the database does not roll back images.

### DNS

Re-point the DNS record to the previous target; keep TTL low during the window. Do not enable HSTS permanently until HTTPS has worked on the final domain.

---

## 13. Common beginner mistakes

| Mistake | Result | Fix |
|---|---|---|
| Setting `DATABASE_SSL=true` with the internal URL | TLS/certificate failure | Set `false`/unset |
| Forgetting `?sslmode=require` on the external URL | Migration TLS failure | Append it |
| Setting `ALLOWED_ORIGIN=*` | Production refuses to start | Exact origin(s) only |
| Using `VITE_API_URL` with a trailing slash | Double-slash API paths | Remove the slash and redeploy |
| Setting `VITE_API_URL` after build without redeploying | Bundle still calls the old host | Redeploy Vercel |
| Adding a Render disk | Unnecessary cost; not used | No disk; use S3 |
| Making the bucket public to “fix” images | Data exposure | Fix credentials; keep it private |
| Running `npm run seed` on Render | Demo data in production | Never seed production |
| Committing `.env` “just for the deploy” | Secret leak | Use the dashboard; rotate if leaked |
| Deploying from a partial dirty tree | Missing or unexpected code | Review staged files, commit, deploy the commit |

---

## 14. What is still not production-ready

- Online payments, refunds and the provider webhook are implemented but have **not** been exercised against a real Razorpay account. `PAYMENTS_LIVE=false` remains mandatory until the owner approves a test-mode acceptance run.
- Verification/recovery flows are implemented and locally tested with a file email adapter; **no real Resend delivery** has occurred.
- Vendor commission and settlement records are implemented and tested locally; **no bank transfer is performed** and no live payout provider is integrated.
- The backup utility, verification and restore procedure exist, but **no scheduled off-host backup job or uptime alert** is provisioned.
- S3 is not verified against a real private bucket until the upload test in `docs/STORAGE.md` passes.
- Docker, Render and Vercel deployment/build checks are not verified from this environment.
- Single-instance in-memory rate limits and Socket.IO rooms remain; horizontal scaling is untested.
- Vercel-hosted HTML does not receive the API’s security headers.
- Production browser console/CORS errors cannot be known until deployment.

Record these as accepted limitations for a controlled COD pilot, or close them before a public paid launch. The authoritative status is `docs/NIVA-FINAL-PRODUCTION-READINESS.md`.
