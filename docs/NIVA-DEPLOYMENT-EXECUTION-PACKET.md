# NIVA — Deployment Execution Packet

**Date:** 2026-11-13
**Baseline:** `master` @ `718318b42e3b496ceef570b4eae7e85e07586d66`
**Rule:** this packet prepares execution. It does **not** provision resources, charge money, deploy, commit, push or initiate transactions.

**Companion evidence:** `docs/NIVA-RELEASE-MANIFEST.md` · `docs/NIVA-FINAL-PRODUCTION-READINESS.md` · `docs/NIVA-BACKUP-RESTORE.md` · `docs/STORAGE.md`

---

## Phase 1 — Docker acceptance

### 1.1 Current blocker (checked once)

```text
docker version:
  Client: 28.0.4 (windows/amd64)
  Server: error during connect
  open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.

docker info:
  Server section is empty; the Docker Desktop Linux engine is not running.
```

Docker Desktop is installed, but its backend is stopped. **No image size or container result is claimed.** Start Docker Desktop manually, wait for “Engine running”, then run this block once.

### 1.2 Disposable database and seed

Run from the repository root. The seed is **only** for this disposable container check; never use it for production. If a local PostgreSQL 14+ is not already listening on `5433`, start the embedded database with `cd backend && npm run dev` (that also starts the dev API on 4000), or adjust `ADMIN_URL`/`SCRATCH_URL` to any disposable cluster.

```bash
export ADMIN_URL='postgres://niva:niva@127.0.0.1:5433/niva'
export SCRATCH_DB="niva_container_verify_$(date +%s)"
export SCRATCH_URL="postgres://niva:niva@127.0.0.1:5433/$SCRATCH_DB"

psql "$ADMIN_URL" -c "create database $SCRATCH_DB"
cd backend
DATABASE_URL="$SCRATCH_URL" npm run db:migrate
DATABASE_URL="$SCRATCH_URL" npm run db:migrate:verify

export DEMO_PASSWORD="$(openssl rand -hex 12)"
DATABASE_URL="$SCRATCH_URL" NODE_ENV=development \
  ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD="$DEMO_PASSWORD" \
  ADMIN_EMAIL="container-admin-$(date +%s)@example.test" \
  ADMIN_PASSWORD="$(openssl rand -hex 12)" \
  npm run seed
cd ..
```

Expected: migration `15 applied, 0 failed`; verify `0 failed`; seed creates demo vendor storefronts and catalog. This scratch database is never production.

### 1.3 Build and run

```bash
docker build -f backend/Dockerfile -t niva-backend:deploy-check .
docker image inspect niva-backend:deploy-check --format 'image_bytes={{.Size}}'
docker image ls niva-backend:deploy-check

docker rm -f niva-deploy-check >/dev/null 2>&1 || true
docker run -d --name niva-deploy-check -p 4400:4000 \
  -e NODE_ENV=production \
  -e DATABASE_URL="postgres://niva:niva@host.docker.internal:5433/$SCRATCH_DB" \
  -e DATABASE_SSL=false \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  -e ALLOWED_ORIGIN='http://127.0.0.1:4400' \
  -e APP_PUBLIC_URL='http://127.0.0.1:4400' \
  -e TRUST_PROXY_HOPS=0 \
  -e PAYMENTS_LIVE=false \
  -e PAYMENT_PROVIDER=disabled \
  -e EMAIL_PROVIDER=disabled \
  -e STORAGE_DRIVER=local \
  -e UPLOAD_DIR=/tmp/niva-uploads \
  niva-backend:deploy-check

for i in $(seq 1 40); do
  curl -fsS http://127.0.0.1:4400/health && break
  sleep 1
done
docker logs --tail 30 niva-deploy-check
```

`host.docker.internal` is Docker Desktop’s host alias. If the engine is a Linux VM instead, add `--add-host=host.docker.internal:host-gateway`.

### 1.4 Application checks

```bash
BASE='http://127.0.0.1:4400'
EMAIL="container-$(date +%s)@example.test"

SIGNUP=$(curl -fsS -X POST "$BASE/api/auth/signup" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"container-test-password\",\"fullName\":\"Container Test\"}")
TOKEN=$(node -e "process.stdout.write(JSON.parse(process.argv[1]).token)" "$SIGNUP")

curl -fsS "$BASE/api/auth/me" -H "Authorization: Bearer $TOKEN"
curl -fsS "$BASE/api/plants?pageSize=1"
PLANT_ID=$(curl -fsS "$BASE/api/plants?pageSize=1" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.parse(s).plants[0].id))")

ORDER=$(curl -fsS -X POST "$BASE/api/orders" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"items\":[{\"plantId\":\"$PLANT_ID\",\"quantity\":1}],\"deliveryType\":\"pickup\",\"paymentMethod\":\"cod\",\"clientReference\":\"container-$EMAIL\"}")
ORDER_ID=$(node -e "process.stdout.write(JSON.parse(process.argv[1]).orders[0].id)" "$ORDER")

curl -fsS "$BASE/api/orders/mine" -H "Authorization: Bearer $TOKEN"
curl -fsS "$BASE/api/orders/$ORDER_ID" -H "Authorization: Bearer $TOKEN"

curl -fsS -X POST "$BASE/api/auth/logout-all" -H "Authorization: Bearer $TOKEN"
STATUS=$(curl -s -o /tmp/revoked.json -w '%{http_code}' "$BASE/api/auth/me" -H "Authorization: Bearer $TOKEN")
test "$STATUS" = 401 && echo 'revocation PASS' || { echo "revocation FAIL $STATUS"; exit 1; }

curl -fsS -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"container-test-password\"}"
```

Expected: health `200`; signup `201`; `/me` `200`; catalog has at least one plant; COD order `201`; `/orders/mine` contains it; logout-all `200`; the old token then returns **401**; login returns a new token.

Record:

```bash
docker image inspect niva-backend:deploy-check --format '{{.Size}} bytes'
docker stats --no-stream niva-deploy-check
```

### 1.5 Graceful shutdown

```bash
docker stop --time 20 niva-deploy-check
docker logs --tail 20 niva-deploy-check | grep -E 'Received SIGTERM|shutting down' || true
docker inspect niva-deploy-check --format 'exit={{.State.ExitCode}} status={{.State.Status}}'
```

Expected: log shows `Received SIGTERM — shutting down (draining connections)`; container exits cleanly within the grace period. Then:

```bash
docker rm -f niva-deploy-check
psql "$ADMIN_URL" -c "drop database $SCRATCH_DB"
```

Do not proceed to production if the image does not pass all checks.

---

## Phase 2 — Git release preparation

The complete categorized list is in **`docs/NIVA-RELEASE-MANIFEST.md`**. Summary:

- **166 short status entries → 246 actual files** before this packet/manifest: **86 modified, 159 untracked, 1 deleted**.
- No real `.env`, dump, `.pgdata`, backup, upload, `node_modules`, `dist`, screenshot or test-report path appears in the status list.
- Secret-like scan found only generated test values, placeholders and environment expressions; no real provider credential.
- `0015` file checksum `ab4ab321a4de1b2d3dd25f1f70ebc1ae9ad4afb4b338c8b7b5a8a1a088985a8a` matches the applied `schema_migrations` checksum.
- `git diff --check` passes (only LF→CRLF notices).
- No branch, staging, commit or push was performed.

Run the explicit staging commands in the manifest **only after approval**. Do not use `git add -A` or `git add .`. The root historical reports are deliberately excluded from the recommended staging set until reviewed.

---

## Phase 3 — Exact environment matrix

### 3.1 Render backend

Create the service only after the database and bucket exist. Values below are names; never paste values into chat, Git or docs.

| Variable | Required | Secret | Value / source |
|---|---|---|---|
| `NODE_ENV` | Yes | No | `production` |
| `DATABASE_URL` | Yes | Yes | Render PostgreSQL **Internal Database URL** |
| `DATABASE_SSL` | Optional | No | `false` for the Render internal URL |
| `DATABASE_POOL_MAX` | Optional | No | `10` |
| `DATABASE_CONNECT_TIMEOUT_MS` | Optional | No | `10000` |
| `DATABASE_IDLE_TIMEOUT_MS` | Optional | No | `30000` |
| `DATABASE_STATEMENT_TIMEOUT_MS` | Optional | No | `15000` |
| `DATABASE_QUERY_TIMEOUT_MS` | Optional | No | `20000` |
| `JWT_SECRET` | Yes | Yes | Generated ≥32 chars (`openssl rand -hex 32`); never the dev fallback |
| `JWT_EXPIRES_IN` | Optional | No | `7d` |
| `ALLOWED_ORIGIN` | Yes | No | Exact Vercel origin, no path/trailing slash; comma-separate extra origins |
| `TRUST_PROXY_HOPS` | Yes behind Render | No | `1` |
| `PAYMENTS_LIVE` | Yes | No | `false` until written approval; test-mode acceptance uses `true` only in the approved window |
| `PAYMENT_PROVIDER` | Conditional | No | `disabled` default; `razorpay` only for approved provider testing/live |
| `RAZORPAY_KEY_ID` | Conditional | Yes | Test or live server key; never frontend |
| `RAZORPAY_KEY_SECRET` | Conditional | Yes | Test or live server secret |
| `RAZORPAY_WEBHOOK_SECRET` | Conditional | Yes | Exact endpoint secret |
| `APP_PUBLIC_URL` | Yes for provider/email | No | Exact public app origin, no trailing slash |
| `EMAIL_PROVIDER` | Yes for delivery | No | `disabled` or `resend` |
| `RESEND_API_KEY` | Conditional | Yes | Resend server key |
| `EMAIL_FROM` | Conditional | No | Verified sender, e.g. `NIVA <no-reply@your-domain>` |
| `REQUIRE_EMAIL_VERIFICATION` | Optional | No | `false` initially; `true` only after real delivery passes |
| `EMAIL_VERIFICATION_TTL_MINUTES` | Optional | No | `1440` (max 10080) |
| `PASSWORD_RESET_TTL_MINUTES` | Optional | No | `60` (max 10080) |
| `OBSERVABILITY_WEBHOOK_URL` | Recommended | Yes | Alert webhook URL |
| `STORAGE_DRIVER` | Yes for hosted images | No | `s3` |
| `S3_BUCKET` | Yes for S3 | No | Private bucket name |
| `S3_REGION` | Yes for S3 | No | AWS region or `auto` for R2 |
| `S3_ENDPOINT` | Conditional | No | R2/MinIO endpoint; omit for AWS |
| `S3_FORCE_PATH_STYLE` | Optional | No | `false` for AWS/R2; `true` for some MinIO |
| `S3_ACCESS_KEY_ID` | Yes for S3 | Yes | Least-privilege key |
| `S3_SECRET_ACCESS_KEY` | Yes for S3 | Yes | Least-privilege secret |
| `UPLOAD_DIR` | Optional | No | `/tmp/niva-uploads` fallback only |
| `GARDEN_IMAGE_SIGNING_SECRET` | Optional | Yes | Recommended separate random key |
| `PUBLIC_READ_RATE_LIMIT` | Optional | No | `900` |
| `AUTH_LOGIN_RATE_LIMIT` / `AUTH_SIGNUP_RATE_LIMIT` | Optional | No | `10` / `20` |
| `SOCKET_*` limits | Optional | No | Defaults; single instance only |
| `HF_TOKEN` / `LEONARDO_API_KEY` | Optional | Yes | Only if AI garden generation is enabled |
| `ENABLE_DEMO_ACCOUNTS` / `DEMO_ACCOUNT_PASSWORD` / `ADMIN_PASSWORD` | **Never** | — | Demo/admin seed secrets must not exist in Render |

**Do not set** `PAYMENTS_LIVE=true` with live keys before the owner's written approval. **Do not** put any backend secret in Vercel.

### 3.2 Render PostgreSQL

| Setting | Value |
|---|---|
| Engine | PostgreSQL 16+ (NIVA supports 14+; use a currently supported major) |
| Region | Same region as the Render web service |
| Plan | Paid/starter or higher; avoid free suspension |
| Database name | `niva` (or owner-chosen) |
| App connection | **Internal Database URL** |
| Migration connection | **External Database URL** with `?sslmode=require` |
| TLS for app | `DATABASE_SSL=false` on Render internal network |
| Backups | Provider snapshots/PITR if available; still run the logical dump job |
| Extensions | `pgcrypto`, `pg_trgm` required; PostGIS optional (haversine fallback) |
| Data | **Fresh database only**; never copy dev users, demo accounts or test orders |

External migration URL shape:

```text
postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require
```

Never commit either URL.

### 3.3 Vercel frontend

| Variable / setting | Value |
|---|---|
| `VITE_API_URL` | `https://<render-service>.onrender.com` — no trailing slash, HTTPS |
| Secret? | No; it is embedded in browser JavaScript |
| Framework | Vite |
| Root Directory | `frontend` |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js | 22.x |
| SPA routing | `frontend/vercel.json` rewrite to `/index.html` |
| Backend secrets | **None** in Vercel |

If using single-origin Render hosting instead, leave `VITE_API_URL` unset; do not mix topologies.

### 3.4 Razorpay test mode

| Item | Value |
|---|---|
| Dashboard mode | **Test mode** |
| `PAYMENT_PROVIDER` | `razorpay` |
| `PAYMENTS_LIVE` | `true` only for the approved test window (with test keys); otherwise `false` |
| `RAZORPAY_KEY_ID` | Test key id, server-side |
| `RAZORPAY_KEY_SECRET` | Test key secret, server-side |
| `RAZORPAY_WEBHOOK_SECRET` | Value configured on the webhook endpoint |
| Webhook URL | `https://<render-service>.onrender.com/api/webhooks/payments/razorpay` |
| Callback/app URL | `APP_PUBLIC_URL=https://<vercel-or-app-origin>` |
| Events | `payment_link.paid`, `payment.captured`, `order.paid`, `payment.failed`, `payment_link.cancelled`, `payment_link.expired`, `refund.processed`, `refund.failed` |
| Test card/UPI | Use Razorpay's test instruments only; no real customer money |

### 3.5 Resend

| Item | Value |
|---|---|
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | Server-side API key |
| `EMAIL_FROM` | Verified domain sender, e.g. `NIVA <no-reply@your-domain>` |
| `APP_PUBLIC_URL` | Public frontend origin used in links |
| `REQUIRE_EMAIL_VERIFICATION` | `false` until delivery passes; then `true` deliberately |
| DNS | SPF/DKIM (and DMARC policy) configured in the domain provider |
| Test recipients | Owner-approved internal addresses only |

### 3.6 Private S3 storage

| Item | Value |
|---|---|
| Provider | AWS S3, Cloudflare R2, MinIO or B2 |
| Bucket | Private; block all public access; no public custom domain |
| `STORAGE_DRIVER` | `s3` |
| `S3_BUCKET` | Bucket name |
| `S3_REGION` | AWS region or `auto` |
| `S3_ENDPOINT` | R2/MinIO endpoint; omit for AWS |
| `S3_FORCE_PATH_STYLE` | `false` for R2/AWS; provider-dependent for MinIO |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Least privilege: Put/Get/Delete on the bucket objects only |
| Encryption | SSE/provider-managed at minimum |
| CORS | Not required; browser never calls the bucket |
| Versioning | Recommended |

Do not use the root account or `s3:*`. The API streams `/uploads/:name`; no bucket URL is exposed.

### 3.7 Backup destination and schedule

| Item | Value |
|---|---|
| Schedule | Daily off-peak |
| Command | `cd backend && npm run db:backup` |
| Source URL | External PostgreSQL URL with `?sslmode=require` |
| `BACKUP_DIR` | Persistent/off-host path or a runner path immediately synced to a private bucket |
| `BACKUP_RETENTION_DAYS` | `14` (only with `--prune`) |
| Retention | 14 days local, 30–90 days off-host as policy requires |
| Verification | Every dump via `pg_restore --list`; SHA sidecar |
| Alerts | `OBSERVABILITY_WEBHOOK_URL`; test a synthetic failure |
| Restore drill | Quarterly and before migrations; fresh database only |
| RPO/RTO | Target ≤24 h / ≤2 h; not operational until scheduler and off-host storage exist |

Do not schedule backups onto the app container's ephemeral filesystem without immediate off-host upload. See `docs/NIVA-BACKUP-RESTORE.md`.

---

## Phase 4 — Fresh production database

### 4.1 Rehearsed locally (completed)

The fresh-database rehearsal was run on 2026-11-13:

| Step | Result |
|---|---|
| Status before migration | no ledger; **0 applied, 15 pending** |
| Apply | **15 applied, 0 failed** |
| Verify | **21 passed, 1 optional PostGIS warning, 0 failed** |
| Data after migrations | **0 users, 0 vendors, 0 plants, 0 orders, 0 payments, 0 financial/ledger rows** |
| Scratch database | dropped after the rehearsal |

This proves the migration chain starts from an empty database without copying dev data. It does not prove a hosted production database.

### 4.2 Production procedure

Use the **external** URL with TLS and a verified backup point. Never run this against an existing production database without the owner's explicit change approval.

```bash
export DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run
```

Stop if status shows any applied migration, drift, unknown entry, or a non-empty database you did not create. Then:

```bash
# Take a verified backup of any pre-existing target (or skip only for a brand-new empty DB).
BACKUP_DIR=/secure/offhost/niva npm run db:backup

npm run db:migrate
npm run db:migrate:verify
```

Then create the first administrator interactively:

```bash
DATABASE_URL="$DATABASE_URL" node scripts/create-admin.mjs owner@example.com --create
```

Never seed production. Never copy `users`, `vendors`, `orders`, demo accounts, generated images or test orders from development. If sample catalog content is required, import a reviewed production catalog, not the development seed.

---

## Phase 5 — Separate external acceptance tests

Each subsection is independent. **Do not claim a provider works until its subsection passes against the real provider.**

### 5.1 Razorpay test transaction + signed webhook

Preconditions: test keys, public Render URL, webhook secret, `PAYMENTS_LIVE=true` for the approved test window, `PAYMENT_PROVIDER=razorpay`, one approved vendor/plant, customer account.

1. Create a one-vendor online order through the UI/API.
2. Call `POST /api/orders/<orderId>/payment`; confirm `201`, `checkoutUrl`, payment status `requires_action`, and no order `paid` state yet.
3. Open the Razorpay test checkout and complete a test payment.
4. Confirm the provider delivers `payment_link.paid`/`payment.captured` to `POST /api/webhooks/payments/razorpay` with `200` and `processed:true`.
5. Confirm the order is `payment_status=paid`; `payments.status=paid`; `order_financials.payout_status=available`; ledger sale + commission net to payable.
6. Replay the same webhook/event id; confirm `duplicate:true` and no second paid audit row.
7. Deliver a wrong-signature event; confirm `400`, no state change.
8. Check the provider dashboard delivery log and the `payment_webhook_events` row.

Do not use a simulated `paid` response or a fabricated webhook signature as evidence of a real provider test.

### 5.2 Full and partial refunds

1. In admin, call `POST /api/admin/payments/<paymentId>/refund` for half the amount.
2. Confirm provider `processing/succeeded`, refund row status, payment `partially_refunded`, financial `refunded_amount`, and vendor ledger net equal to the unrefunded payable share.
3. Refund the remaining amount; confirm payment `refunded`, order `refunded`, full-refund payout `void`, and ledger net exactly zero.
4. Confirm no negative ledger and no duplicate reversal.
5. Verify the provider refund IDs/statuses in the Razorpay dashboard.
6. Verify the audit trail and that an unauthorized vendor cannot view or initiate the refund.

### 5.3 Resend verification and recovery

Preconditions: `EMAIL_PROVIDER=resend`, verified sender/domain, test inbox under owner control.

1. Sign up with a new address; confirm verification email arrives (check SPF/DKIM; not spam).
2. Open the link; confirm `/api/auth/verify-email` succeeds once and the token is single-use.
3. Request a resend; confirm a new message and the old token cannot be reused.
4. Request forgot-password; confirm the email and one-time reset link.
5. Reset the password; confirm old password fails, new password works, all old JWTs return 401, and old verification/reset tokens fail.
6. Confirm password-change notification arrives.
7. Confirm forgot-password for an unknown address returns the same 202 and sends no email.

### 5.4 Private S3 storage

1. Configure `STORAGE_DRIVER=s3` and the private bucket; block public access.
2. Upload a small PNG/JPEG through the vendor product UI; confirm `201` and `/uploads/<key>`.
3. Fetch `/uploads/<key>` through the API; confirm `200` and correct content type.
4. Use the provider CLI/console to confirm the object exists with the expected size; a direct unauthenticated bucket URL must not be public.
5. Create/upload a private garden image; confirm unsigned access is `403`, owner signed link is `200`, another user is denied.
6. Redeploy/restart Render; fetch the same object; confirm persistence (not container disk).
7. Delete a test object; confirm the API delete path and 404 after deletion.
8. Verify no bucket/endpoint/key appears in API responses or browser assets.

### 5.5 Automated backup creation and restore

1. Run the scheduled job (or `npm run db:backup` with the external URL).
2. Confirm exit 0, archive verification, SHA sidecar, off-host copy and `backup.completed` alert.
3. Simulate a failure (bad URL or read-only destination); confirm non-zero exit and `backup.failed` alert; do not delete existing dumps.
4. Restore the newest dump into a **fresh** database per `docs/NIVA-BACKUP-RESTORE.md`.
5. Verify 15 migrations, key row counts, reconciliation and `/health` against a staging app; do not restore over production.
6. Drop the scratch database and record the evidence.

---

## Phase 6 — Render and Vercel dashboard settings

### Render

| Field | Exact setting |
|---|---|
| Service type | Web Service |
| Source | Approved GitHub release branch/commit |
| Name | `niva` (or owner choice) |
| Region | Same as PostgreSQL |
| Branch | Release branch actually pushed |
| Root Directory | blank (repository root) |
| Runtime | Docker |
| Dockerfile Path | `backend/Dockerfile` |
| Docker Build Context | `.` |
| Docker Command | blank — image CMD |
| Health Check Path | `/health` |
| Auto-Deploy | **Off** |
| Plan | Starter or higher; no free always-on assumption |
| Persistent Disk | **None** for the app |
| Port | unset; Render injects `PORT` |
| Env | Section 3.1 |
| Database | Render PostgreSQL internal URL |
| Storage | Private S3; no app disk |
| Deploy | Only after Docker acceptance and owner approval |

### Vercel

| Field | Exact setting |
|---|---|
| Project | Same GitHub repository |
| Framework | Vite |
| Root Directory | `frontend` |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js | 22.x |
| Env | `VITE_API_URL=https://<render-service>.onrender.com` |
| Production/Preview | Set separately if previews are used |
| SPA | `frontend/vercel.json` rewrite |
| Domain | Add only after the provider URL works; then update Render `ALLOWED_ORIGIN` and redeploy |
| Secrets | None |

### Post-deploy acceptance

Follow the acceptance matrix in `docs/NIVA-FINAL-PRODUCTION-READINESS.md` §6.2. A green `/health` alone is not acceptance.

---

## Phase 7 — Manual action checklist

1. Start Docker Desktop; run Phase 1 once. Record image bytes, health, signup, catalog, COD, logout/revocation and SIGTERM result. Stop and remove the scratch DB.
2. Review `docs/NIVA-RELEASE-MANIFEST.md`; approve the staging set. Create the release branch and stage explicitly; do not use `git add -A`. Commit and push only with approval.
3. Provision Render PostgreSQL; record internal/external URLs in a secret manager. Do not copy development data.
4. Create the private bucket and least-privilege key; configure the bucket policy and encryption.
5. Apply migrations to the fresh external DB with `?sslmode=require`; verify; create the first admin interactively.
6. Configure Render env; deploy the approved Docker image; verify `/health`, startup summary and SPA.
7. Configure Vercel; set `VITE_API_URL`; add the exact Vercel origin to `ALLOWED_ORIGIN`; redeploy backend; verify CORS/Socket.IO.
8. Configure Resend and run 5.3; then set `REQUIRE_EMAIL_VERIFICATION=true` if desired.
9. Configure Razorpay test mode and webhook; run 5.1 and 5.2; keep `PAYMENTS_LIVE=false` outside the approved test window.
10. Run 5.4 against the real private bucket.
11. Provision the off-host backup scheduler and alert endpoint; run 5.5 and record the restore drill.
12. Run the full acceptance matrix; only then request approval for live payments and public launch.
13. Rotate any test credentials used during acceptance; never commit them.

**Not performed:** Docker build/run, branch creation, commit, push, Render/Vercel provisioning, provider credentials, test transactions, production migrations or bank transfers.
