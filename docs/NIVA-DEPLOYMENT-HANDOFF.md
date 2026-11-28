# NIVA — Deployment Handoff

> **Current status note (2026-11-13):** payment, vendor-ledger, email/recovery and backup code is now implemented; see `docs/NIVA-FINAL-PRODUCTION-READINESS.md` for the current classifications and the remaining owner-gated provider checks. This handoff's operational sequence remains valid.

**Prepared:** 2026-11-12
**Baseline:** `master` @ `718318b42e3b496ceef570b4eae7e85e07586d66`
**Status:** configuration and verification are complete enough for a controlled pilot; **nothing has been committed, pushed, deployed or provisioned**.
**Verdict:** **READY FOR CONTROLLED PILOT** — COD only, `PAYMENTS_LIVE=false`, invitation-sized cohort.

This is the handoff you execute. Detailed provider steps live in the linked guides. Do not skip the backup and verification gates.

---

## 1. What was verified in the current tree

| Check | Current result |
|---|---|
| Branch / HEAD | `master` / `718318b42e3b496ceef570b4eae7e85e07586d66` |
| Working tree | **85 modified, 141 untracked files, 1 deleted** (227 paths; status collapses untracked directories); intentionally uncommitted |
| Migration ledger | **14 applied, 0 pending, 0 drifted, 0 unknown** |
| Schema verification | **21 passed, 1 warning (PostGIS absent locally), 0 failed**; ledger checksums match |
| Backend suites | 25/25 suites, 0 failed |
| Browser suites | 27 passed, 1 opt-in skip, 0 failed; re-run after the split-origin image URL fix |
| Lint / build | 0 lint errors (123 warnings); Vite build 1911 modules, exit 0 |
| Dependency audit | 0 vulnerabilities (all and production-only) at audit time |
| Docker image | Builds; non-root; `/health` 200, SPA 200, signup 201, `/me` 200, logout-all 200, revoked `/me` 401 |
| Database restore drill | Counts matched; schema verify 21/1/0 |
| S3 adapter | Unit-tested against a fake; **not tested against a real bucket** |
| Render / Vercel | Configuration prepared; **not deployed** |
| Full release pipeline | Not executed end-to-end; Docker stage manually verified |

The one schema warning is the optional PostGIS extension. NIVA has a haversine fallback, so it is not a failure. Install PostGIS in production only if exact geo behaviour is required; the current schema must not be changed just to silence the warning.

---

## 2. Ready vs not ready

### Completely ready

- PostgreSQL schema (34 tables, 54 FKs, 106 indexes), 14 checksum-guarded migrations, verified backup and restore drill.
- Express API, JWT auth with server-side revocation, role and row ownership checks, CORS/Helmet, health probe, graceful `SIGTERM`.
- React/Vite SPA, hash routing, SPA rewrite config, production build; split-origin image refs resolved through `assetUrl()` so `/uploads/...` calls the Render API rather than Vercel.
- Docker image: root build context, non-root user, production-only dependencies, start command `node backend/src/index.js`, health check.
- Render Blueprint: Docker runtime, `/health`, external database, private S3 configuration, no disk, auto-deploy off.
- Vercel project settings and `frontend/vercel.json`.
- Local and fake-S3 storage tests, private image signing, migration utility.
- COD checkout, orders, tracking, vendor/admin flows, service bookings and the rest of the marketplace core.
- Rollback procedures for app, frontend, database and storage.

### Not ready / owner actions

| Gap | Impact | Required action |
|---|---|---|
| No payment gateway | Online payment is simulated; `PAYMENTS_LIVE=true` refuses to boot | Keep COD-only and `PAYMENTS_LIVE=false` |
| No email provider | No verification or password reset; recovery is manual | Add provider and token flows before public launch |
| No vendor commission/payout ledger | Cannot settle vendor money | Design and implement before paying vendors |
| No automated off-host backups | A manual dump is the only recovery point | Schedule dumps + retention/alerting; test restore quarterly |
| S3 not tested on a real bucket | Cloud image storage is unverified | Create private bucket and run the upload/read test in `docs/STORAGE.md` |
| Render/Vercel resources absent | Nothing is live | Provision after reading this handoff |
| No production browser console check | Production-only CSP/CORS errors are unknown | Check DevTools immediately after deploy |
| Full release pipeline not run end-to-end | A stage could still fail in a new environment | Run the acceptance gate, not just `/health` |

---

## 3. GitHub handoff

### 3.1 Current state and classification

Run these read-only commands first:

```bash
git status --short
git status --porcelain --untracked-files=all | awk '{print $1}' | sort | uniq -c
git diff --stat
git log --oneline -5
```

The working tree is large because earlier audit work was intentionally left uncommitted. Do **not** use `git add -A` or `git add .`; both can sweep in local evidence and artifacts.

| Category | Examples in this tree | Handoff decision |
|---|---|---|
| Required application changes | `backend/src/**`, `backend/test/**`, `backend/scripts/**`, `frontend/src/**`, `frontend/public/**`, `database/**`, root/backend manifests | Commit as the application baseline |
| Deployment configuration | `render.yaml`, `backend/Dockerfile`, `.dockerignore`, `backend/.dockerignore`, `frontend/vercel.json` | Commit in the deployment/docs commit |
| Test/release tooling | `.github/**`, `scripts/niva-release.mjs`, `e2e/**` | Commit in the application baseline commit |
| Documentation | `docs/**`, `README.md`; root audit reports are historical | Commit `docs/` and `README.md`; review root reports separately |
| Backups | `.backups/niva-audit-20261112-210251.dump` (ignored), `*.dump`, root `.zip` | **Never commit**; keep the verified dump and its hash |
| Temporary test artifacts | `qa/*.mjs`, `qa/*.png`, `qa/*.log`, `e2e/report`, `test-results` | Ignore/leave local; `qa/*.mjs` and `qa/*.png` are now ignored |
| Generated build output | `frontend/dist`, `node_modules`, `backend/uploads`, `backend/.pgdata` | Ignored; never commit |
| Historical / stale material | `DEPLOYMENT-RUNBOOK.md` (marked superseded), `NIVA-CREDENTIAL-ROTATION-PLAN.md` and older root reports | Do not include in the deployment commit until reviewed; they contain stale statements |
| Intentional deletion | `frontend/src/components/services/GardenerTracker.jsx` | No references remain; include the deletion in the application baseline commit |

### 3.2 Secret and data audit (already verified)

- `git ls-files` contains only `backend/.env.example` and `frontend/.env.example`; no real `.env` is tracked.
- `backend/.env`, `.env.local`, `backend/.pgdata`, `frontend/dist`, `backend/uploads`, `.backups/`, `*.dump` and `*.zip` are ignored.
- The verified backup is 400 KB at `.backups/niva-audit-20261112-210251.dump`, SHA-256 `49d9e927906af29e3a3676fdff759e6f0da51967a05d2798b13fab9fbc8afd0c`; it is local-only and must stay that way.
- No `node_modules`, PostgreSQL data directory, dump or production `DATABASE_URL` is tracked.
- The root `raw/` archive may contain its own `.env`; it is ignored. Never add it.

Re-run the name-only audit before committing:

```bash
git diff --cached --name-only | grep -Ei '(^|/)\.env($|\.)|node_modules|\.pgdata|\.dump$|\.backups|frontend/dist|backend/uploads' \
  && echo 'STOP: forbidden path staged' || echo 'No forbidden paths staged'
```

Do not print a full `git diff` into a shared terminal or chat if your environment contains real secrets. Inspect it locally.

### 3.3 Recommended commit plan (not executed)

Use a release branch so `master` stays stable:

```bash
git switch -c release/production-handoff
```

**Commit 1 — application baseline.** This is the existing marketplace implementation and its tests. It is large because it includes the earlier uncommitted work.

```bash
git add backend/src backend/test backend/scripts \
  backend/package.json backend/package-lock.json backend/.env.example backend/README.md \
  database frontend/src frontend/public frontend/package.json frontend/.env.example \
  frontend/vite.config.js package.json package-lock.json scripts e2e .github
git diff --cached --stat
git commit -m "$(cat <<'EOF'
feat: complete NIVA marketplace implementation and verification
EOF
)"
```

**Commit 2 — deployment configuration and handoff documentation.**

```bash
git add render.yaml backend/Dockerfile backend/.dockerignore .dockerignore \
  frontend/vercel.json docs README.md
git diff --cached --stat
git commit -m "$(cat <<'EOF'
docs: prepare production deployment handoff
EOF
)"
```

**Optional commit 3 — historical reports.** Only after reviewing them for stale claims and secrets. Do not include `DEPLOYMENT-RUNBOOK.md` unless you keep its superseded banner.

```bash
git add LAUNCH-READINESS.md NIVA-PROJECT-COMPLETION-REPORT.md NIVA-PHASE-STATUS-MATRIX.md \
  NIVA-DEV-DATABASE-REMEDIATION-PLAN.md PRIVACY-READINESS.md
git diff --cached --stat
git commit -m "$(cat <<'EOF'
docs: archive pre-deployment audit reports
EOF
)"
```

Do **not** commit `qa/`, `.backups/`, `raw/`, root `.zip`, `node_modules`, `frontend/dist`, `backend/uploads`, `backend/.pgdata`, or any real `.env`.

Before pushing, confirm the staged set:

```bash
git status --short
git diff --cached --name-only
git diff --cached --check
```

Push only after the owner approves:

```bash
git push -u origin release/production-handoff
```

If you prefer to deploy from `master`, merge the reviewed branch through your normal pull-request process. No push is performed by this handoff.

---

## 4. Deployment order

Do these in order. Do not let the frontend call an API that has not passed `/health` and migrations.

1. **GitHub:** review, commit, push the release branch.
2. **PostgreSQL:** create Render PostgreSQL; record internal/external URLs.
3. **Database:** back up if restoring; apply migrations to the **external** URL; verify; create the first admin.
4. **Storage:** create the private bucket, least-privilege key, and verify an upload/read against the real bucket.
5. **Render backend:** create the Docker web service; set environment; deploy; verify `/health`.
6. **Vercel frontend:** import, set root/build/output and `VITE_API_URL`; deploy.
7. **CORS:** set Render `ALLOWED_ORIGIN` to the exact Vercel origin; redeploy Render.
8. **Acceptance:** run the full checklist in Section 8.
9. **Only then:** invite pilot users; keep payments off and backups manual until the remaining blockers close.

---

## 5. Exact commands

### 5.1 Local preflight (before pushing)

Run from the repository root:

```bash
npm ci
npm run build
npm run lint
npm run test:e2e-safety
bash backend/test/run-isolated.sh
docker build -f backend/Dockerfile -t niva-backend:handoff .
```

Optional local container smoke (create an untracked `.env.production.local` from the checklist; never commit it):

```bash
docker run --rm -p 4000:4000 --env-file .env.production.local niva-backend:handoff
curl -fsS http://127.0.0.1:4000/health
```

The final audit already ran the suites and container smoke. Re-run them whenever code changes after this handoff.

### 5.2 Fresh Render PostgreSQL (recommended first deployment)

Run from the repository root on a trusted machine. Use the **External Database URL** and require TLS:

```bash
export DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
cd backend

npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
```

Expected: 14 applied, 0 failed; the only allowed warning is PostGIS. Do **not** run `npm run seed`, `apply-schema` or a demo seed.

Create the first administrator interactively. The script prompts for the password; do not pass it in argv or store it in Render:

```bash
cd ..
DATABASE_URL="$DATABASE_URL" node backend/scripts/create-admin.mjs admin@example.com --create
```

If the user already exists, omit `--create` to promote it.

If your machine cannot reach the external URL, run the migration from a Render **one-off job** built from the same image, with the web service’s internal `DATABASE_URL` present:

```bash
node database/migrations/runner.mjs status
node database/migrations/runner.mjs apply
node database/migrations/runner.mjs verify
```

### 5.3 Restore existing NIVA data into a new production database

Only if the existing data is genuinely wanted. The local development database contains test/demo accounts and orders.

1. Take and verify a fresh dump from the source:

```bash
export SOURCE_URL='postgres://…?sslmode=require'
pg_dump --format=custom --no-owner --no-privileges \
  --file "niva-$(date +%Y%m%d-%H%M%S).dump" "$SOURCE_URL"
pg_restore --list "niva-….dump" >/tmp/niva-toc.txt
sha256sum "niva-….dump"
```

2. Create a **new empty** Render PostgreSQL instance. Never restore over the live database.
3. Restore using the external URL with TLS:

```bash
export TARGET_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
pg_restore --no-owner --no-privileges --dbname="$TARGET_URL" "niva-….dump"
```

4. Apply only migrations added after the dump, then verify:

```bash
cd backend
DATABASE_URL="$TARGET_URL" npm run db:migrate:status
DATABASE_URL="$TARGET_URL" npm run db:migrate -- --dry-run
DATABASE_URL="$TARGET_URL" npm run db:migrate
DATABASE_URL="$TARGET_URL" npm run db:migrate:verify
```

5. Compare row counts and run the integrity queries in `docs/NIVA-DATABASE-DEPLOYMENT.md` before cutover. Keep the source database and dump intact until acceptance passes.

### 5.4 Render backend

Use the dashboard or the Blueprint. Exact settings are in Section 6 and in `docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md`.

After the first deploy:

```bash
BASE='https://<render-service>.onrender.com'
curl -fsS "$BASE/health"
curl -fsS "$BASE/api/categories" | head -c 200
curl -fsS "$BASE/api/plants" | head -c 200
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/auth/me"       # 401
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/uploads/missing.png" # 404
```

### 5.5 Vercel frontend

Use the dashboard; no Vercel CLI is required. Set the exact values in Section 7, deploy, then update Render:

```text
ALLOWED_ORIGIN=https://<vercel-project>.vercel.app
```

Redeploy Render after changing `ALLOWED_ORIGIN`. Open the Vercel URL and confirm requests go to the Render host, not `localhost`.

---

## 6. Exact Render dashboard settings

| Setting | Value |
|---|---|
| Service type | Web Service |
| Source | GitHub repository |
| Name | `niva` |
| Region | Same as PostgreSQL |
| Branch | `release/production-handoff` or `master` after merge |
| Root Directory | blank |
| Runtime | Docker |
| Dockerfile Path | `backend/Dockerfile` |
| Docker Build Context | `.` |
| Docker Command | blank |
| Health Check Path | `/health` |
| Auto-Deploy | Off |
| Instance Type | Starter |
| Persistent Disk | None |

**Required environment:** `NODE_ENV=production`, `DATABASE_URL` (internal), `DATABASE_SSL=false`, `JWT_SECRET` (generated, ≥ 32 chars), `ALLOWED_ORIGIN` (exact Vercel origin), `TRUST_PROXY_HOPS=1`, `PAYMENTS_LIVE=false`, `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (if applicable), `S3_FORCE_PATH_STYLE=false`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.

**Recommended:** `DATABASE_POOL_MAX=10`, `JWT_EXPIRES_IN=7d`, `UPLOAD_DIR=/tmp/niva-uploads`. **Never:** `ENABLE_DEMO_ACCOUNTS`, `ADMIN_PASSWORD`, `DEMO_ACCOUNT_PASSWORD`.

`DATABASE_SSL=true` against Render’s **internal** URL is a common failure. The internal URL is private networking and does not need TLS; leave it false/unset. External migration commands use `?sslmode=require` instead.

---

## 7. Exact Vercel dashboard settings

| Setting | Value |
|---|---|
| Project | Import the same GitHub repository |
| Framework Preset | Vite |
| Root Directory | `frontend` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |
| Node.js Version | 22.x |
| `VITE_API_URL` | `https://<render-service>.onrender.com` (Production; no trailing slash) |

`frontend/vercel.json` already supplies the SPA rewrite. Do not add a second lockfile just to satisfy the dashboard. Do not set server secrets here; `VITE_*` is public.

---

## 8. Production acceptance checklist

Run every row against the deployed pilot, with a real browser and the DevTools Network/Console panels open. Record the actual result; do not mark a row passed because the page “looked fine”.

| # | Check | Expected |
|---|---|---|
| 1 | Homepage | Loads over HTTPS, no console errors, catalogue data comes from the Render API |
| 2 | Signup | New account created; signed in; survives refresh |
| 3 | Login | Valid credentials work; wrong password returns a safe 401 |
| 4 | Logout | Token removed; protected page redirects or shows signed-out state |
| 5 | Token revocation | `logout-all`, then reuse the old token → 401; a fresh login works |
| 6 | Catalogue | Search, category, filter, sort and pagination return server data; no localhost URLs |
| 7 | Product detail | Correct price, stock, vendor and image; missing/archived product shows a safe error |
| 8 | Cart | Add/update/remove; guest cart merges after login; totals update |
| 9 | Checkout quote | Server quote returns shipping/installation/total; no client-trusted total |
| 10 | COD order | Order is created, stock decrements, confirmation shows COD (not “paid”) |
| 11 | Order history | Order appears for the customer only; another account cannot read it |
| 12 | Tracking | Timeline reflects vendor status changes; refresh preserves it |
| 13 | Vendor login | Approved vendor signs in; pending/suspended vendor is handled correctly |
| 14 | Vendor orders | Vendor sees only its orders; status update creates an event; other vendor denied |
| 15 | Vendor services/bookings | Service CRUD works; booking lifecycle and vendor queue work |
| 16 | Admin dashboard | Admin sees stats/users/vendors/orders; non-admin gets 403 |
| 17 | Admin vendor approval | Approval/suspension changes visibility; action is audited |
| 18 | Image upload | Allowed image uploads; returned `/uploads/...` serves 200; the rendered Vercel image loads from the Render host; object exists in the private bucket |
| 19 | Private image | No signature → 403; owner signed link → 200; another user denied |
| 20 | Database persistence | Create an order, restart/redeploy Render, order is still present |
| 21 | Error handling | Invalid input gives 4xx with a safe message; forced 500 has request id and no stack/secret |
| 22 | CORS | Foreign origin is rejected/allowed exactly per `ALLOWED_ORIGIN`; no wildcard |
| 23 | Auth expiry/revocation | Expired/tampered token → 401; revoked token → 401 |
| 24 | Payments | `PAYMENTS_LIVE=false`; online checkout shows test-mode notice and never claims a charge |
| 25 | Logs | No passwords, JWTs, database URLs, bucket keys or provider tokens in Render logs |

---

## 9. Risks you must understand

1. **COD only.** No real online money can be accepted. Do not tell users otherwise.
2. **No automated backups.** Render’s managed backups (if your plan includes them) plus a manual logical dump are both required. A dump you have only listed is not a tested recovery.
3. **S3 is unverified in the cloud.** Unit tests use a fake. The first real upload is a required acceptance step; until then, do not claim cloud storage works.
4. **Single instance.** In-memory rate limits and Socket.IO rooms are per process. Do not scale Render horizontally without a shared limiter and Socket.IO adapter.
5. **Vercel HTML lacks the API’s security headers.** Helmet/CSP is served by Render. The Vercel static HTML does not inherit it; add equivalent headers in Vercel if the split-origin topology is used.
6. **No email verification/reset.** Account recovery is manual; this is not suitable for an untrusted public launch.
7. **No vendor payouts/commission.** Do not onboard paying vendors under a marketplace promise you cannot settle.
8. **Migration SSL trap.** The migration runner passes `DATABASE_URL` straight to `pg`; it does not read `DATABASE_SSL`. Always append `?sslmode=require` for the external URL. The app’s internal URL must not use TLS.
9. **Dirty tree.** 227 paths are uncommitted; do not deploy a partial or accidental tree. Review the staged set before push.
10. **Historical reports may be stale.** Trust the current code and this handoff over older root reports and `DEPLOYMENT-RUNBOOK.md`.
11. **No automated production console check.** CORS/CSP errors can appear only after Vercel and Render are connected; check DevTools. Relative image refs are resolved in the SPA, but the first deployed image request must still be verified in the Network tab.
12. **Backup/restore is manual.** Rehearse it in staging before a real-user cutover.

---

## 10. Manual deployment checklist

- [ ] Read `docs/NIVA-PRODUCTION-READINESS.md`, this handoff, and the Render/Vercel/database/storage guides.
- [ ] Review `git diff` and stage only the intended files; confirm no `.env`, dump, data directory, `node_modules`, `dist` or uploads are staged.
- [ ] Run local preflight (Section 5.1) and resolve any failure.
- [ ] Commit and push the reviewed release branch (owner action).
- [ ] Create Render PostgreSQL in the web service’s region; store both URLs in a secret manager.
- [ ] Decide fresh database vs restore; take and verify a backup before either.
- [ ] Apply migrations with the external URL + `?sslmode=require`; verify 14/14 and 0 failures.
- [ ] Create the first administrator interactively; store the password in a secret manager.
- [ ] Create the private bucket, block public access, apply least-privilege credentials, enable encryption.
- [ ] Create the Render Docker service with the exact settings; set environment; deploy.
- [ ] Confirm `/health` is 200 with `db: up`; inspect startup logs for `env=production` and no secrets.
- [ ] Create the Vercel project with root `frontend`, Vite, `dist`, Node 22, `VITE_API_URL`.
- [ ] Set Render `ALLOWED_ORIGIN` to the exact Vercel origin; redeploy Render.
- [ ] Run the full acceptance checklist (Section 8) with two accounts and a real upload.
- [ ] Verify a COD order survives a Render redeploy.
- [ ] Record the release commit, migration IDs/checksums, backup hash, deployed URLs and acceptance results.
- [ ] Keep the old deployment, database and dump until the pilot window closes.
- [ ] Keep `PAYMENTS_LIVE=false`; schedule the payment, email, payout and backup work before public launch.

**No deploy, push, commit or cloud resource creation has been performed by this handoff.**
