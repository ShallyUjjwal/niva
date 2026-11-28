# NIVA deployment runbook (SUPERSEDED — historical)

> **SUPERSEDED 2026-11-12.** This document predates the Docker/private-S3 deployment and the token-revocation migration. It still recommends a Render persistent disk and an external Node service, which is **not** the prepared deployment. Use [docs/NIVA-DEPLOYMENT-GUIDE.md](docs/NIVA-DEPLOYMENT-GUIDE.md), [docs/NIVA-RENDER-DEPLOYMENT.md](docs/NIVA-RENDER-DEPLOYMENT.md), and [docs/NIVA-DEPLOYMENT-HANDOFF.md](docs/NIVA-DEPLOYMENT-HANDOFF.md) instead. Keep this file only as historical material; do not follow it for a new deployment.

**Status:** historical. No provider account/resource was created, no deploy was triggered, no remote database was modified, and live payments remain disabled.

## 1. Recommended pilot topology

This repo now has a prepared **single-origin Render pilot**:

- Render Node web service runs the existing Express 5 API and Socket.IO on the same HTTP server.
- The root monorepo build runs the Vite production build; Express serves `frontend/dist`. This intentionally avoids a split-origin frontend because several existing frontend API clients use relative `/api/...` requests and `/uploads/...` image links.
- A Render persistent disk is mounted at `/var/data/niva-uploads`; set `UPLOAD_DIR` to that exact path so user-uploaded and Garden Builder images persist through service restarts/deploys.
- PostgreSQL remains an external managed database through `DATABASE_URL`. Supabase PostgreSQL is the simplest candidate in current docs; enable/verify `pgcrypto` and PostGIS if the deployed schema uses them, and use the exact connection URL from its Connect panel.

The prepared Render service blueprint is [render.yaml](render.yaml). It is a **proposal**, not an authorization to provision resources. Its Starter service plus 1 GB disk is approximately **US$7.25/month** at the provider prices checked 2026-10-29 ($7 service + $0.25/GB disk), before applicable bandwidth, workspace tier, taxes, and other usage. Supabase Free is $0 but pauses after a week of inactivity and has no automatic backups/PITR; Pro starts at $25/month and includes daily database backups for 7 days. Supabase database backups do not back up Storage objects. Prices/quotas change—confirm in provider dashboards before purchase.

**Constraints:** Render persistent disks are runtime-only, attach to one instance and prevent horizontal scaling; deploys may interrupt the single instance. This matches the current in-memory Socket.IO rooms and rate limiters for a pilot, but is not a multi-instance architecture. A future scale-out needs shared Socket.IO adapter/rate-limit storage and a different shared file store (or object storage) before adding instances.

## 2. Provider research and choice

- **Render** is already represented in this repo, supports persistent Node services and Socket.IO/WebSockets, managed TLS, health checks, and persistent disks. Its Free web services sleep after idle and are not suitable for reliable always-on chat. This proposal uses a paid Starter service.
- **Vercel** remains configured for static frontend builds in [frontend/vercel.json](frontend/vercel.json), but this is not the recommended live topology: the app's mix of relative and `VITE_API_URL` clients requires an additional cross-origin and image URL integration audit. Vercel serverless functions are not the persistent Socket.IO host.
- **Supabase PostgreSQL** is compatible with this app's `pg` client and required PostgreSQL extensions, but storage and database backups are separate. Choose at least a plan with managed daily database backups for any data that matters; export/backup file bytes independently.
- **Railway** is a possible persistent Node/Socket.IO alternative. Its entry Hobby plan is usage-metered ($5/month minimum credit), not an always-on free service. It is not prepared in this repo.

Sources (official provider docs):

- [Render pricing](https://render.com/pricing), [compute plans](https://render.com/docs/compute-plans), [persistent disks](https://render.com/docs/disks), [WebSockets](https://render.com/docs/websocket), [health checks](https://render.com/docs/health-checks), [Node versions](https://render.com/docs/node-version), [monorepos](https://render.com/docs/monorepo-support).
- [Supabase pricing](https://supabase.com/pricing), [database backups](https://supabase.com/docs/guides/platform/backups), [PostgreSQL connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres), [PostGIS](https://supabase.com/docs/guides/database/extensions/postgis), [extensions](https://supabase.com/docs/guides/database/extensions).
- [Railway pricing](https://docs.railway.com/pricing/plans), [Socket.IO](https://docs.railway.com/guides/socketio), [public networking limits](https://docs.railway.com/networking/public-networking/specs-and-limits).

## 3. Required environment variables (names only)

### Required to serve a production pilot

- `NODE_ENV=production`
- `PORT` (Render provides it; blueprint currently defaults to `10000`)
- `DATABASE_URL` (external PostgreSQL URI; secret)
- `JWT_SECRET` (secret, at least 32 characters; generate a unique random value)
- `JWT_EXPIRES_IN` (currently `7d`; shorter lifetime is a product/security decision)
- `ALLOWED_ORIGIN` (exact public origin of the single-origin Render service; set it in Render, no trailing path)
- `TRUST_PROXY_HOPS=1`
- `UPLOAD_DIR=/var/data/niva-uploads`
- `PAYMENTS_LIVE=false`

### Optional, only if the feature is to be enabled

- `LEONARDO_API_KEY` (secret, billed provider feature)
- `HF_TOKEN` (secret, provider plan/usage applies)
- `LEONARDO_API_BASE`
- `LEONARDO_MODEL_ID`
- `HF_MODEL`
- `HF_PROVIDER`
- `AUTH_LOGIN_RATE_LIMIT`
- `AUTH_SIGNUP_RATE_LIMIT`
- `PROFILE_RATE_LIMIT`
- `MESSAGE_RATE_LIMIT`
- `SOCKET_MESSAGE_RATE_LIMIT`
- `SOCKET_MESSAGE_RATE_WINDOW_MS`
- `SOCKET_MAX_CONNECTIONS` (default 500 per instance)
- `SOCKET_MAX_CONNECTIONS_PER_USER` (default 5)
- `SOCKET_MAX_CONNECTIONS_PER_IP` (default 20; only effective together with `SOCKET_TRUST_PROXY_HOPS`)
- `SOCKET_TRUST_PROXY_HOPS` (1 behind a single proxy; required before the per-IP cap is meaningful)
- `ENABLE_HSTS` (leave unset until the HTTPS deployment is confirmed working — HSTS is browser-cached for the origin)
- `DATABASE_SSL` (`true` = TLS with certificate verification; `no-verify` = TLS without verification, for a managed host with a private CA; unset = plaintext, only for loopback/private network)
- `DATABASE_POOL_MAX` (default 10), `DATABASE_CONNECT_TIMEOUT_MS` (10000), `DATABASE_IDLE_TIMEOUT_MS` (30000), `DATABASE_STATEMENT_TIMEOUT_MS` (15000), `DATABASE_QUERY_TIMEOUT_MS` (20000)
- `PUBLIC_READ_RATE_LIMIT` (anonymous GET budget per IP per 15 min on `/api/plants`, `/api/vendors`, `/api/categories`; default 900)
- Other per-route rate-limit override names documented in [backend/.env.example](backend/.env.example)

Frontend: `VITE_API_URL` is intentionally unset in the recommended same-origin topology. It is only needed for a separately hosted API origin and that split-origin configuration has not been verified for every consumer.

Do not put production secrets in `.env` files committed to Git, frontend `VITE_*` variables, logs, or this document. Configure values in the host's secret/environment panel. Do not put service API keys into the source tree.

## 4. Before first deployment (manual gates)

1. Confirm the entire intended source set is reviewed and committed by the project owner. The current checkout has many pre-existing uncommitted changes; do not deploy from an accidental partial tree.
2. Create **staging**, not production, PostgreSQL. Take a database backup/export before applying schema or migrations. Do not point any seed command at production.
3. Check the remote schema with the read-only command `npm run db:migrate:verify` (or equivalent catalog queries). The repo now records applied migrations in `public.schema_migrations`; a database that already contains the schema but has no ledger must be adopted with `npm run db:migrate:baseline -- --confirm` instead of being migrated blindly. Record the status/verify output in a protected release record.
4. Review the plan with `npm run db:migrate -- --dry-run`, then apply pending migrations with `npm run db:migrate` in the registry order documented in [database/README.md](database/README.md), after the backup from step 2. Never edit an already-applied migration file — the runner refuses a changed checksum; add a new migration instead. Do not apply `seed`, `seed:seeds-pots`, or any other demo seed to real data.
5. Decide whether existing local images must be retained. If yes, back them up and copy them to the persistent disk before switching traffic; never delete the source copy until read-back verification.
6. Provision the Render service and persistent disk only after explicit owner approval. Configure the environment variables above and verify the disk mount is writable by the service user.
7. Keep `PAYMENTS_LIVE=false`. The app has no live gateway; online methods are marked as simulated test payments and live online checkout fails closed. Do not represent simulated payment as a charge.
8. Seed/provision a fresh production admin only through the reviewed operator process and a unique secret password. Rotate/disable known demo accounts; do not use published vendor/demo credentials.
9. For controlled use, decide whether signup should remain open. Current app lacks email verification, password reset, and server-side token revocation. Those are material account-security limitations before general public launch.

## 5. Local build and launch preparation

From project root:

```bash
npm ci
npm run lint --workspace frontend
npm run build --workspace frontend
```

Local development, using embedded PostgreSQL:

```bash
cd backend && npm start
# in another terminal, at project root:
npm run dev
```

External database mode is for staging only after setting a local, uncommitted `backend/.env`:

```bash
cd backend
npm run start:external-db
```

The migration commands are invoked from `backend/`, listed by `npm run` and [database/README.md](database/README.md). Do not run them against production as an exploratory test.

## 5a. Security hardening applied (Batch D)

Verified in `backend/test/security-hardening.test.mjs` (61 assertions, throwaway database):

- Startup refuses unsafe production config before listening: development-fallback `JWT_SECRET`, secrets under 32 characters, missing or wildcard `ALLOWED_ORIGIN`, `PAYMENTS_LIVE=true` with no gateway, and boolean flags that are neither `true` nor `false`. Errors name the variable, never its value; a redacted startup summary is logged (booleans and counts only).
- Helmet CSP is on and derived from the real build: `script-src 'self'` (no `unsafe-inline`, no `unsafe-eval`), `script-src-attr 'none'`, `object-src 'none'`, `frame-ancestors 'none'`, host-pinned `img-src`/`font-src` (Unsplash, Google Fonts), `style-src 'unsafe-inline'` required by the app's inline styles, `connect-src 'self'`. HSTS stays off until `ENABLE_HSTS=true`.
- CORS: only validated `scheme://host[:port]` entries are accepted; wildcards and paths refuse to boot in production. No credentials are used (Bearer tokens only).
- JWT: HS256 pinned on sign and verify, expiry enforced (`JWT_EXPIRES_IN`, default 7d), role re-read from the database per request, expired/tampered/malformed/`alg:none` tokens all rejected with the same generic 401.
- Rate limits are in-memory: correct for the single-instance topology, **not** globally enforced. Multi-instance requires a shared store (e.g. rate-limit-redis) or the effective limit multiplies per instance.
- Request logging: one JSON line per request (method, path, status, duration, server-generated request id). No IP, query string, headers, bodies, tokens or passwords. 500 responses carry the request id so a report maps to one log line.
- WebSocket: JWT handshake + live user row, per-join membership check, message persisted before ack, per-account send budget, global/per-account connection caps (per-IP cap is opt-in because a proxy would collapse all sockets onto one address).
- Payments: `PAYMENTS_LIVE=true` refuses online methods with 503 and never writes `paid`; `/pay` only records a `test` reference. No gateway credentials exist in the repo.

## 5b. Database backup, restore and restore drill (Batch I2d)

No automatic backup job exists in this repo or in `render.yaml`. A backup exists only if an operator takes one — treat that as a manual gate before every migration and before any deploy that changes data.

**Take a backup (schema + data, logical):**

```bash
mkdir -p "$HOME/niva-backups"
pg_dump --format=custom --no-owner --no-privileges \
  --file="$HOME/niva-backups/niva-$(date +%Y%m%d-%H%M).dump" "$DATABASE_URL"
sha256sum "$HOME/niva-backups/"*.dump   # record the hash in the release record
```

Custom format (`-Fc`) is what `pg_restore` can select from; a plain `.sql` dump is an emergency fallback but can only be replayed in full. Never write a dump into the repo, the frontend build or a public bucket — it contains every user row.

**Prove the dump is readable before trusting it:**

```bash
pg_restore --list "$DUMP" | head -20    # must print a table of contents
```

A dump that fails `--list` is not a backup.

**Restore drill — never against the live database:**

1. Create an empty scratch database on a non-production instance: `createdb niva_restore_drill`.
2. `pg_restore --no-owner --no-privileges --dbname="postgres://…/niva_restore_drill" "$DUMP"`.
3. Verify by content, never by exit code alone:
   - `select count(*) from users;` compares with the count recorded at dump time.
   - `select count(*) from orders;` and `select max(created_at) from orders;`.
   - `select version, checksum from schema_migrations order by version;` must match the dumped ledger.
   - spot-check one order and its `order_events` rows.
4. Point a local API at the scratch database (`DATABASE_URL=… npm run start:external-db`) and open one order detail page. This is the only step that proves the data is *usable*, not merely present.
5. Drop the scratch database when finished.

**What a database restore does not cover:**

- Uploaded images live in `UPLOAD_DIR` (Render disk `/var/data/niva-uploads`), not in Postgres. Copy that directory separately; a database-only restore is a partial restore.
- Managed-provider database backups and object-storage backups are independent.
- `schema_migrations` is inside the dump. Restoring an older dump next to newer migration files is expected — the runner reports the pending migrations. Never hand-edit the ledger, and never edit an already-applied migration (the checksum guard refuses it).

Do not restore over production without an explicit owner decision and a verified dump of the *current* state first.

## 5c. Batch I2a–I2f changes (2026-11-04)

- **I2a — fail-closed startup.** `NODE_ENV` is mandatory; a non-production instance binds loopback only; `HOST` is honoured only in production; production refuses an empty `ALLOWED_ORIGIN` and known/short JWT secrets before the listener opens; `dev-db.mjs` refuses `NODE_ENV=production`. Verified by a 21-check probe (21 passed, 0 failed) plus 17 assertions added to `backend/test/security-hardening.test.mjs`.
- **I2c — optional auth.** `optionalAuth` now re-reads the role from `users` like `requireAuth`, so a demoted or deleted account cannot keep access through a stale token. Server-side token revocation is **not** implemented: it needs a schema change, and the schema baseline is a checksummed migration — see the completion report.
- **I2d — database safety.** The pool now has a connection timeout, idle timeout, server `statement_timeout`, client `query_timeout`, a connection ceiling and opt-in TLS. All 18 direct-run migration/seed/operator scripts lost their silent `postgres://…@localhost:5433/niva` fallback and exit with a clear message when `DATABASE_URL` is unset. `backend/dev-db.mjs` keeps it on purpose — it is the guarded development launcher.
- **I2e — API hardening.** Provider image fetches reject loopback/RFC1918/link-local/metadata hosts; Socket.IO CORS now matches REST (`credentials: false`, Bearer handshake); anonymous catalogue GETs are rate-limited per IP. Not addressed: upload magic-byte sniffing, JWT payload minimisation, an audit-log read API, shared-store rate limiting, CSP inline-style removal.
- **I2f — test registration.** `availability-mapping` and `catalog-identity` are in `test:all` (19 suites); root `package.json` gained `test` and `test:all`. Registration does not make them pass: both require a disposable `niva_test_*` database and refuse to run without one.

## 6. Smoke-test checklist before switching traffic

Run against a staging URL and staging DB only; use two disposable accounts and no real payment credentials:

- `GET /health` returns `200` and `{ ok: true, db: "up" }`.
- Frontend root loads the Vite SPA; check the browser console and asset requests.
- `/api/categories`, `/api/plants`, and vendor/service catalog routes return data or documented empty states.
- Signup/login/logout; verify unauthorized endpoints reject missing/invalid JWTs and role/ownership checks remain effective.
- Image upload: upload a small allowed image, verify it resolves at `/uploads/...`, restart/redeploy the service, verify the image remains.
- Product details → cart → quote → COD checkout in staging; confirm server-calculated total and inventory decrement. Cancel/refund semantics must be understood and stock verified. Do not submit online test payment where it creates user confusion.
- Order history/tracking and vendor status transition; check the order event sequence and owner visibility.
- Service browse → booking → vendor accept/reschedule/completion and cancellation; confirm history and authorization.
- Community post/listing → request → accept/decline/cancel/complete → conversation. Open both accounts in separate browsers, confirm live Socket.IO messages, refresh/reconnect, and confirm no duplicates or unauthorized reads.
- Confirm Socket.IO uses `wss://` on the same host and survives reconnect after deploy/restart. A restart can disconnect clients.
- Verify foreign-origin browser requests do not receive permissive CORS headers; verify HTTPS redirects/TLS/HSTS at the actual host.
- Check the response headers on `/`: CSP present, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Request-Id` set, and no HSTS until HTTPS is confirmed (then set `ENABLE_HSTS=true` and re-check).
- Load the built SPA with the browser console open; confirm there are no CSP violations and that lazy-loaded routes, `/uploads` images and Socket.IO still work.
- Confirm six failed logins in a row return 429 with `Retry-After`, and that a successful login is never throttled.
- Confirm test/staging logs contain no JWTs, passwords, `DATABASE_URL`, or provider keys (request lines must not include query strings).

## 7. Backups and rollback

### Before release

- Take a provider snapshot or a `pg_dump --format=custom` backup of staging/production before every schema change. Store it outside the application repository, encrypt it, restrict access, and test the file by restoring to a scratch database.
- Separately copy the persistent upload directory; database snapshots do not include image bytes. Keep both backup types with the same release timestamp/retention policy.
- Record the deploy commit, migration scripts, backup IDs, and environment-variable names (never values).

### Rollback

- If code-only checks fail: redeploy the last known-good commit from the host dashboard. Do not reset Git or reverse unrelated local changes.
- If a migration fails: stop the release, preserve logs, restore the backup into a **new** scratch/staging database and diagnose there. Do not run destructive SQL or restore over production without explicit approval.
- If a new version corrupts data: put the app into maintenance/offline mode, snapshot current DB and files first, then restore a known-good database backup and matching file backup to a separate recovery target. Validate before changing `DATABASE_URL` or DNS. Restoring may lose writes after the snapshot; communicate that window.
- If uploads fail: retain the old disk/object copy, verify mount path and permissions, and switch back only after a sample-file read succeeds.
- Keep live payments disabled. No payment rollback procedure is claimed because no gateway is integrated.

## 8. Known limitations / approval still required

- No provider resources are created by this runbook; no deployment was performed.
- No production/staging hostname, remote database, or real deployment credentials were available to validate.
- No migration ledger; migration state must be manually recorded.
- Backups and restores have not been executed in a hosted environment.
- Persistent disk and in-memory rate limits/socket rooms mean one backend instance; scale-out needs a shared object store and realtime/rate-limit coordination.
- `localStorage` JWT increases the impact of any same-origin XSS; moving to secure HttpOnly cookies needs a documented auth+CSRF+CORS migration, not a quick toggle.
- No email verification, password reset, or token revocation.
- No payment gateway; `PAYMENTS_LIVE` must stay false.
- Review demo/seed credentials, mock/personalized UI areas, customer-facing payment language, privacy/legal copy, and operational responsibilities before inviting real users.
- A professional review of legal policies and the actual data-controller/retention/pricing terms is still required.

**Approval required before:** creating paid cloud resources, applying migrations to any real-user database, copying production user data, switching public traffic, or enabling/accepting live payments.
