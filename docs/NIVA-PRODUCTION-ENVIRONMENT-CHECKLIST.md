# NIVA — Production Environment Checklist

**Prepared:** 2026-11-12
**Scope:** Render Docker backend, Render PostgreSQL, Vercel Vite frontend, private S3-compatible object storage.
**Rule:** this document contains variable **names, formats and sources only**. Never paste a real secret into it, a commit, a chat, a log or a screenshot.

Use this with `docs/NIVA-DEPLOYMENT-HANDOFF.md` (order of work) and `docs/NIVA-DEPLOYMENT-GUIDE.md` (beginner walkthrough).

---

## 1. Deployment shape

| Piece | Where it runs | Address used by NIVA |
|---|---|---|
| React/Vite SPA | Vercel static hosting | `https://<vercel-project>.vercel.app` |
| REST API, `/uploads`, Socket.IO | Render Docker web service | `https://<render-service>.onrender.com` |
| PostgreSQL | Render managed PostgreSQL | **Internal URL** for the app; **External URL** only for operator migrations |
| Images | Private S3-compatible bucket | Server-side only; browser reads through the API |

Do not put database or S3 credentials in Vercel. Do not put a Vercel secret in Render except the public `VITE_API_URL` equivalent (which is not secret).

---

## 2. Render dashboard settings

Create the service **after** the database and bucket exist, or create it and leave it stopped until they do.

| Dashboard field | Exact value |
|---|---|
| Service type | **Web Service** |
| Source | Your GitHub repository |
| Name | `niva` (or your chosen name) |
| Region | Same region as the PostgreSQL instance |
| Branch | `master` (or the release branch you actually pushed) |
| Root Directory | **blank** (repository root) |
| Runtime / Language | **Docker** |
| Dockerfile Path | `backend/Dockerfile` |
| Docker Build Context Directory | `.` (repository root) |
| Docker Command | **blank** — use the image `CMD` |
| Health Check Path | `/health` |
| Auto-Deploy | **Off** (`autoDeployTrigger: "off"` in the blueprint) |
| Instance Type | **Starter** (paid; Free is not suitable for an always-on pilot) |
| Persistent Disk | **None** — the filesystem is ephemeral |
| Environment | Values from Section 3 |
| Port | Leave unset; Render injects `PORT`. The app accepts it and defaults to `4000` locally. |

`render.yaml` already encodes the Docker service. If you use **New → Blueprint**, fill every `sync: false` value in the dashboard. If you create the service manually, copy the table above exactly.

**Do not** add a Render disk. `UPLOAD_DIR` is only a container-local fallback; production images belong in the private bucket.

---

## 3. Backend environment variables (Render)

“Restart” means a Render environment change restarts/redeploys the service. A value that affects the frontend build is marked separately in Section 4.

### 3.1 Required

| Variable | Required | Purpose | Where the value comes from | Secret? | Restart after change? |
|---|---|---|---|---|---|
| `NODE_ENV` | **Yes** | Enables production guards; any other value changes binding, CORS and security behaviour | Literal `production` | No | Yes |
| `DATABASE_URL` | **Yes** | PostgreSQL connection for the API pool | Render PostgreSQL → **Internal Database URL** | **Yes** | Yes |
| `JWT_SECRET` | **Yes** | Signs access tokens; must be ≥ 32 characters and not the public dev placeholder | Render “Generate” or `openssl rand -hex 32` in a secret manager | **Yes** | Yes — **invalidates every existing session** |
| `ALLOWED_ORIGIN` | **Yes** | Exact browser origin(s) allowed by CORS and Socket.IO | `https://<vercel-project>.vercel.app` (plus custom domain later) | No | Yes |
| `PAYMENTS_LIVE` | **Yes** | Must stay `false`; no gateway is integrated and `true` refuses to boot | Literal `false` | No | Yes |
| `STORAGE_DRIVER` | **Yes** for hosted images | Selects the S3 adapter | Literal `s3` | No | Yes |
| `S3_BUCKET` | **Yes** for S3 | Private bucket name | Bucket provider console | No (name only) | Yes |
| `S3_REGION` | **Yes** for S3 | Signing region | AWS region, or `auto` for Cloudflare R2 | No | Yes |
| `S3_ACCESS_KEY_ID` | **Yes** for S3 | Server-side upload/read/delete credential | Bucket provider IAM/API token | **Yes** | Yes |
| `S3_SECRET_ACCESS_KEY` | **Yes** for S3 | Server-side credential secret | Bucket provider IAM/API token | **Yes** | Yes |

### 3.2 Recommended / topology

| Variable | Required | Purpose | Value | Secret? | Restart? |
|---|---|---|---|---|---|
| `DATABASE_SSL` | No | TLS policy for the **application** pool | `false` or unset for Render’s internal URL. Do **not** set `true` for the internal URL. External app connections may use `true` (verify) or `no-verify` (documented private CA) | No | Yes |
| `DATABASE_POOL_MAX` | No | Pool ceiling | `10` | No | Yes |
| `DATABASE_CONNECT_TIMEOUT_MS` | No | Connection timeout | `10000` | No | Yes |
| `DATABASE_IDLE_TIMEOUT_MS` | No | Idle timeout | `30000` | No | Yes |
| `DATABASE_STATEMENT_TIMEOUT_MS` | No | Server-side query cap | `15000` | No | Yes |
| `DATABASE_QUERY_TIMEOUT_MS` | No | Client-side query cap | `20000` | No | Yes |
| `JWT_EXPIRES_IN` | No | Token lifetime | `7d` (shorter is a product decision) | No | Yes |
| `TRUST_PROXY_HOPS` | **Yes** behind Render | Makes rate limiting use the real client IP | `1` | No | Yes |
| `S3_ENDPOINT` | Conditional | S3-compatible endpoint | R2: `https://<account>.r2.cloudflarestorage.com`; AWS: `https://s3.<region>.amazonaws.com`; MinIO: your endpoint | No | Yes |
| `S3_FORCE_PATH_STYLE` | No | Path-style addressing | `false` for R2/AWS; `true` for some MinIO setups | No | Yes |
| `UPLOAD_DIR` | No | Local fallback only | `/tmp/niva-uploads` | No | Yes |
| `ENABLE_HSTS` | No | HSTS override | Leave unset in production (HSTS is on by default once HTTPS is confirmed). Set `false` only during HTTP validation; HSTS is browser-cached | No | Yes |
| `GARDEN_IMAGE_SIGNING_SECRET` | No | Separate HMAC key for private garden image links | `openssl rand -hex 32`; falls back to `JWT_SECRET` | **Yes** | Yes; invalidates outstanding image links, not sessions |
| `HF_TOKEN` | No | Hugging Face garden generation | Provider token with Inference Providers permission | **Yes** | Yes |
| `LEONARDO_API_KEY` | No | Primary garden image provider | Provider console | **Yes** | Yes |
| `LEONARDO_API_BASE` / `LEONARDO_MODEL_ID` / `HF_MODEL` / `HF_PROVIDER` | No | Provider overrides | Documented provider defaults | No | Yes |
| `PUBLIC_READ_RATE_LIMIT` | No | Anonymous catalogue GET budget per IP/15 min | `900` | No | Yes |
| `AUTH_LOGIN_RATE_LIMIT` / `AUTH_SIGNUP_RATE_LIMIT` | No | Auth limits | `10` / `20` | No | Yes |
| `PROFILE_RATE_LIMIT` / `MESSAGE_RATE_LIMIT` | No | Route limits | Existing defaults | No | Yes |
| `SOCKET_MAX_CONNECTIONS` / `SOCKET_MAX_CONNECTIONS_PER_USER` / `SOCKET_MAX_CONNECTIONS_PER_IP` | No | Socket caps | Existing defaults; per-IP cap needs `SOCKET_TRUST_PROXY_HOPS=1` | No | Yes |
| `SOCKET_TRUST_PROXY_HOPS` | No | Correct per-IP socket cap behind Render | `1` | No | Yes |

### 3.3 Never set on Render

| Variable | Why |
|---|---|
| `ENABLE_DEMO_ACCOUNTS` | Demo accounts must not exist in production. |
| `DEMO_ACCOUNT_PASSWORD` | Never a production secret; only a disposable local seed. |
| `ADMIN_PASSWORD` | Use the interactive `create-admin.mjs` prompt in an operator shell; do not store the password in Render. |

If `PAYMENTS_LIVE=true` is set, the app **refuses to start** because no payment gateway exists. That is intentional.

---

## 4. Frontend environment (Vercel)

| Variable | Required | Purpose | Value | Secret? | When it takes effect |
|---|---|---|---|---|---|
| `VITE_API_URL` | **Yes** for split origin | Absolute API origin used by the browser bundle | `https://<render-service>.onrender.com` — **no trailing slash**, HTTPS only | No — it is embedded in public JavaScript | At **build** time; changing it requires a new Vercel deployment |

Rules:

- Never put `JWT_SECRET`, `DATABASE_URL`, `S3_*`, `HF_TOKEN` or any server secret in Vercel.
- Set it for **Production** and, if you test previews, for **Preview** too. Each preview origin must also be added to `ALLOWED_ORIGIN` on Render, or previews will fail CORS.
- If you deliberately use the single-origin Render topology instead, leave `VITE_API_URL` unset and open the Render URL directly. Do not mix relative and absolute API URLs.

---

## 5. Vercel dashboard settings

| Dashboard field | Exact value |
|---|---|
| Project | Import the same GitHub repository |
| Framework Preset | **Vite** |
| Root Directory | **`frontend`** |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |
| Node.js Version | **22.x** |
| Environment Variable | `VITE_API_URL` = Render HTTPS origin (Production) |
| SPA routing | Provided by `frontend/vercel.json` rewrite to `/index.html` |

Monorepo note: the root lockfile is outside `frontend/`. Keep Vercel’s default source-inclusion behaviour; do not commit a second lockfile just to satisfy the dashboard. If the build cannot resolve files outside the root, set Root Directory to the repository root and override build/output to `frontend`/`frontend/dist` instead — do not do both.

---

## 6. Secret handling and rotation

| Action | Effect | Procedure |
|---|---|---|
| Change `JWT_SECRET` | All users are signed out; old tokens fail | Create new value in a secret manager → update Render → redeploy → verify login; keep old value only for the rollback window if you might revert |
| Change `GARDEN_IMAGE_SIGNING_SECRET` | Outstanding private image links stop working; sessions unaffected | Update Render → redeploy |
| Change `DATABASE_URL` | App reconnects to the named database | Verify the target with `db:migrate:verify` first; update Render; redeploy; keep the old database intact |
| Rotate S3 keys | No image URLs change | Create new key with the same least privilege → update Render → redeploy → verify upload/read → disable old key |
| Change `ALLOWED_ORIGIN` | CORS/Socket.IO allow-list changes | Update Render → redeploy; verify the exact browser origin |
| Change `VITE_API_URL` | New bundle points at a different API | Update Vercel → **redeploy**; old deployment keeps the old value |
| Change `PAYMENTS_LIVE` | `true` is refused at startup | Keep `false` until a real gateway is integrated and verified |

Never “fix” a broken deployment by making the bucket public, disabling CORS checks, or turning off auth. Roll back instead.

---

## 7. Pre-deployment environment checklist

- [ ] Render PostgreSQL exists in the same region; internal and external URLs copied to a secret manager.
- [ ] Private bucket exists; public access is blocked; least-privilege key can `PutObject`, `GetObject` and `DeleteObject` on the bucket’s object ARN.
- [ ] `JWT_SECRET` is random, ≥ 32 characters, and is not the published development placeholder.
- [ ] `ALLOWED_ORIGIN` is the exact Vercel origin (scheme + host, no path/trailing slash), or the exact Render origin for single-origin.
- [ ] `DATABASE_URL` is the **internal** URL and `DATABASE_SSL` is `false`/unset.
- [ ] `PAYMENTS_LIVE=false`.
- [ ] `STORAGE_DRIVER=s3` and every required `S3_*` value is present.
- [ ] No real `.env`, dump, database directory, `node_modules`, `dist` or upload directory is staged in Git.
- [ ] Migrations have been applied and verified against the external URL with `?sslmode=require`; `pgcrypto` and `pg_trgm` are present (PostGIS is optional).
- [ ] The first administrator was created interactively; no admin password is stored in Render or Git.
- [ ] Vercel has `VITE_API_URL` for Production and a matching `ALLOWED_ORIGIN` exists on Render.

---

## 8. Post-deployment environment checks

1. `GET /health` returns `200` and `{"ok":true,"db":"up"}`.
2. Render startup logs show `env=production` and no secret values.
3. Browser Network tab shows API calls to the Render host, not `localhost`.
4. There are no CORS or mixed-content console errors.
5. Signup/login works; `logout-all` then reuse of the old token returns `401`.
6. A product image uploads and is served from `/uploads/...`; the object exists in the **private** bucket, not just the container.
7. A COD order persists across a Render redeploy (database, not container state).
8. A private garden image without a signature returns `403`; the owner’s signed link returns `200`.
9. Online checkout shows the test-mode notice and never claims money was charged.

A deployment is not “verified” because the health check is green. The acceptance checklist in `docs/NIVA-DEPLOYMENT-HANDOFF.md` is the release gate.
