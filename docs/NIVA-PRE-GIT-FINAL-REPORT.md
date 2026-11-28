# NIVA — Pre-Git Final Release Report

**Date:** 2026-11-25  
**Branch / HEAD:** `master` / `718318b42e3b496ceef570b4eae7e85e07586d66`  
**Scope:** repository cleanup, security review, tests, production build, database/storage audit and Render readiness.  
**Change policy:** no commit, push, deployment, production-data change, credential exposure or destructive cleanup was performed.

> **Release verdict:** the application builds, starts and passes its isolated test suite, and no known dependency vulnerability is reported. It is **not yet unconditionally ready for the intended split Render architecture**: the frontend does not consistently support a separate API origin, the Docker path is unverified, and the Render blueprint still describes a single-origin Docker service. Those are release decisions, not safe incidental edits. See §15.

This is the final report. The pre-cleanup inspection is preserved in [`NIVA-PRE-GIT-AUDIT.md`](./NIVA-PRE-GIT-AUDIT.md); the older [`NIVA-RELEASE-MANIFEST.md`](./NIVA-RELEASE-MANIFEST.md) is a historical snapshot.

## 1. Repository health

NIVA is a working npm-workspace monorepo:

- React + Vite frontend (`frontend/`)
- Express + PostgreSQL API (`backend/`)
- Schema, 15 migrations and seeds (`database/`)
- Node test suites, Playwright E2E, CI and release scripts
- Docker and Render deployment files

**Current Git state**

| Metric | Value |
|---|---:|
| Tracked files | 108 |
| Status paths (`git status --porcelain -uall`), including this report | 361 |
| Modified | 86 |
| Untracked | 274 |
| Deleted | 1 |
| Whitespace errors (`git diff --check`) | 0 |

The 274 untracked paths are predominantly the implemented marketplace, migrations, tests, E2E suite and current documentation. They are not proof of temporary-file pollution. The one tracked deletion (`frontend/src/components/services/GardenerTracker.jsx`) predates this pass and must be reviewed with the rest of the working tree before staging.

Generated/local material is ignored and was not staged:

- root worktree ZIP, `.backups/`, `backend/.pgdata/`, `backend/uploads/`
- `frontend/dist/`, `test-results/`, `e2e/report/`, `e2e/.tmp/`
- logs, `raw/` (an old copy containing its own environment), `node_modules/`
- local `qa/` scripts and screenshots

No tracked `.env`, private key, certificate or credential file was found. `backend/.env` exists, is ignored and was not read or printed. A secret-pattern scan matched only the placeholder `DATABASE_URL` in `backend/.env.example` and an explanatory `postgres://...` comment in a seed script.

**Health conclusion:** source is coherent and buildable; the tree is not yet a clean commit because 86 modified and 274 untracked paths still require an intentional staging review. No commit was created.

## 2. Files removed and reasons

| Removed | Reason | Verification |
|---|---|---|
| `backend/src/uploadStorage.js` | Dead legacy helper that only created an upload directory; the active implementation is `backend/src/storage/` | Zero imports/references in backend source, tests, scripts or documentation before removal; backend suite still passes |
| `@google/genai` (backend dependency) | No source, test, script or runtime reference; 31 transitive packages removed with it | Repository-wide import search returned no code use; lockfiles updated |

No migration, seed, test, relevant document or `.env.example` file was removed. No user upload, backup, database, product document or historical report was deleted. No Git history was modified.

The Docker ignore file was tightened (not a source removal): `productdocument/`, `.claude/`, `.freebuff/` and `.logs/` are now excluded from the build context, alongside the existing `docs/`, `qa/`, `raw/`, `test-results/` and secret exclusions.

## 3. Files retained after review

- **All 15 database migrations**, migration runner, schema and seeds. None was pruned.
- **All test files and E2E fixtures**, including disposable-database isolation guards.
- **`.env.example` files** for backend and frontend; both contain templates, not working credentials.
- **`productdocument/`** (106 product/requirements documents) — retained as project documentation; not runtime and not part of the Docker image.
- **`docs/` and historical root reports** — retained for context, but marked/treated as historical where their counts or status claims are stale.
- **`qa/` evidence** — retained locally; its scripts, screenshots and logs are ignored and must not be committed as release source.
- **Root ZIP, `.backups/`, `backend/.pgdata/`, `backend/uploads/`** — retained to avoid data loss; all ignored. Deleting these requires an explicit owner decision.
- **Public images and UI assets** — no duplicate hashes justified removal; they remain referenced by the UI.
- **`@huggingface/inference`** — retained because it is dynamically imported by the garden provider; not unused.
- **`embedded-postgres` and its Windows optional package** — retained for local development/test only.

## 4. Dependencies removed

Only `@google/genai` was removed from the backend manifest. It had no runtime or test usage; the AI garden implementation uses the Leonardo and Hugging Face providers. Removal reduced the installed tree by 31 packages. Root and backend lockfiles were updated by the package manager, not edited by hand.

No frontend dependency was removed: `canvas-confetti`, `lucide-react`, React/Vite tooling and all test tooling are referenced.

## 5. Dependencies upgraded

**No dependency was upgraded in this pass.** No security advisory required an upgrade, and blind major/minor upgrades would add unverified risk immediately before the first push.

`npm outdated` still reports these safe update candidates:

| Package | Current | Wanted / latest |
|---|---|---|
| `@aws-sdk/client-s3` | 3.1164.0 | 3.1177.0 |
| `@huggingface/inference` | 4.13.30 | 4.13.33 |
| `@playwright/test` | 1.65.0 | 1.65.1 |
| `@types/react` | 19.2.18 | 19.3.3 |
| `@types/react-dom` | 19.2.5 | 19.3.0 |
| `@vitejs/plugin-react` | 6.1.0 | 6.3.0 |
| `dotenv` | 18.0.3 | 18.0.10 |
| `express-rate-limit` | 8.7.1 | 8.7.5 |
| `lucide-react` | 1.34.0 | 1.80.0 |
| `oxlint` | 1.80.0 | 1.95.0 |
| `pg` | 8.23.0 | 8.23.1 |
| `react` / `react-dom` | 19.2.8 | 19.3.1 |
| `vite` | 8.3.6 | 8.3.8 |
| `embedded-postgres` | 18.4.0-beta.17 | 19.0.0-beta.20 |

These should be handled as a separate, tested maintenance change, not `npm audit fix --force`.

## 6. Vulnerabilities discovered

### Dependency audit

`npm audit` (workspace), `npm audit --omit=dev` (production) and the separate frontend/backend audits all returned **0 vulnerabilities**. This is a dependency-database result, not a guarantee that the application is secure.

No hardcoded provider key, JWT secret, database password, SMTP credential or private storage key was found in inspected source. `.gitignore` protects real environment files, runtime uploads, embedded databases, dumps, archives and test artifacts.

### Application findings

| Severity | Finding |
|---|---|
| **High (fixed)** | `POST /api/orders/quote` referenced undefined `byId`/`bySlug` in the delivery-society branch. A delivery quote could throw instead of returning a price. |
| **High (unresolved architecture)** | The frontend only applies `VITE_API_URL` in `lib/api.js` and `lendSocket.js`. `vendorsApi.js`, `vendorServicesApi.js`, `gardenAi.js` and several components fetch relative `/api` paths. The app therefore works as a single origin, but a separate Render Static Site + API origin would silently send those requests to the static host. |
| **Medium** | `POST /api/uploads/plant` accepts uploads from any authenticated user, not only vendors/admins. It is rate-limited and validates image content, but it is a broader abuse surface than the catalog workflow requires. |
| **Medium** | Rate-limit stores are in-memory. This is correct for the documented single-instance deployment, but limits multiply if the API is scaled horizontally. |
| **Medium** | JWT is stored in `localStorage`. This is a deliberate client design; it remains exposed to a successful XSS. No unsafe HTML rendering was found in the inspected code, but this is not a guarantee. |
| **Medium** | Real Razorpay, email, S3 and Render acceptance tests were not run because credentials/resources were not available. |
| **Low** | HSTS documentation in `backend/.env.example` contradicted production behavior (now fixed). |
| **Low** | Dead `uploadStorage.js` helper and an unused AI dependency (both removed). |

## 7. Vulnerabilities fixed

- **Delivery quote defect:** replaced the undefined maps with the existing `resolveIdentifier(index, ...)` identity path. Added a regression assertion to `backend/test/order-totals.test.mjs`; the suite now reports 43 passed.
- **HSTS documentation:** `backend/.env.example` now states that production enables HSTS by default and `ENABLE_HSTS=false` is the explicit rollback.
- **Dead upload helper:** removed after reference verification.
- **Unused dependency:** removed `@google/genai` and its transitive packages.
- **Build-context exposure/size:** excluded local product documents, tool state and logs from Docker context; existing secret/upload/database exclusions retained.

No security policy was weakened to make a test pass. No migration, test or seed was deleted to obtain a green result.

## 8. Remaining security risks

1. **Split-origin requests are incomplete (High for the intended architecture).** The relative-fetch modules above must use one shared API-base helper before a separate Render Static Site can call the Express service reliably.
2. **Docker image is unverified (High deployment risk).** Docker Desktop's Linux engine was unavailable: `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.` No image build or container startup is claimed.
3. **Any-authenticated-user catalog uploads (Medium).** Restrict to vendor/admin if product policy requires it; this is a business-rule change and was not made unilaterally.
4. **In-memory rate limiting (Medium).** Use a shared store if running more than one API instance.
5. **JWT in `localStorage` (Medium).** Mitigate with a strict CSP and XSS review; moving to HttpOnly cookies is an architectural change.
6. **Provider acceptance (Medium).** Payment, email, S3 and Render behavior still need a real staging exercise.
7. **Historical documents and local evidence (Low).** Old reports and `qa/` outputs contain stale claims or local paths; do not publish them as current release evidence.

`npm audit` reporting zero does not establish that NIVA is vulnerability-free.

## 9. Backend test results

**Isolated backend harness:** `bash backend/test/run-isolated.sh`  
**Result:** **29/29 suites passed, 0 failed, 0 blocked**, exit 0.  
Counted assertions: **1,415 passed, 0 failed**. The migration-runner suite has no assertion summary line but exited 0. The development database snapshot was unchanged after the run; the disposable `niva_test_20261125212610` database was dropped.

Representative suite counts from the final run:

| Suite | Passed | Failed |
|---|---:|---:|
| demo-seed-guard | 77 | 0 |
| garden-service | 5 | 0 |
| storage | 43 | 0 |
| locations-api | 23 | 0 |
| guest-api | 14 | 0 |
| waitlist-api | 39 | 0 |
| checkout-integrity | 62 | 0 |
| order-totals | 43 | 0 |
| commerce-finance | 40 | 0 |
| payment-webhook | 29 | 0 |
| email-recovery | 23 | 0 |
| garden-history | 88 | 0 |
| image-privacy | 34 | 0 |
| catalog-identity | 41 | 0 |
| availability-mapping | 44 | 0 |
| lend-api | 66 | 0 |
| lend-socket | 40 | 0 |
| auth-security | 28 | 0 |
| token-revocation | 12 | 0 |
| orders-api | 52 | 0 |
| services-api | 43 | 0 |
| tracking-api | 92 | 0 |
| security-hardening | 70 | 0 |
| admin-safety | 113 | 0 |
| admin-audit | 191 | 0 |
| archive-nearby | 28 | 0 |
| e2e API journey | 35 | 0 |
| mock-payment-api | 40 | 0 |
| migration-runner | exit 0 | 0 |

**Not-run backend coverage:** no live Razorpay call, live Resend delivery, live S3/R2 round trip, Render deployment or multi-instance rate-limit test. The safety guard suite was separately run: **8 passed, 0 failed**.

## 10. Frontend test results

| Check | Result |
|---|---|
| `node --test frontend/test/paymentPresentation.test.mjs` | **6 passed, 0 failed, 0 skipped** |
| `npm run lint` (`oxlint`) | **0 errors, 112 warnings**, exit 0 |
| Production build | see §12 |

The frontend has no broader unit/integration test script; Playwright is the browser coverage. The 112 lint warnings are pre-existing style/React-hooks guidance, not build failures. They were not mass-edited because that would be an unrelated UI change.

## 11. Playwright results

**Command:** `npm run test:browser`  
**Final result:** **27 passed, 1 skipped, 0 failed**, exit 0, 2.1 minutes.  
The skipped test is an intentional conditional skip, not a failure. Teardown logged an expected PostgreSQL connection shutdown message after the run; the test process still exited 0.

The suite covers customer, vendor and admin journeys, marketplace/cart/orders, services/bookings, My Garden, uploads/private images and database-backed flows. It does **not** cover a live payment gateway, live email delivery, real S3, or a split-origin deployment.

## 12. Production build results

| Check | Result |
|---|---|
| `npm run build` | **PASS**, exit 0 |
| Modules transformed | 1,912 |
| Build time | 2.33 s |
| Main bundle | `dist/assets/index-D5fd6JsA.js`, ~442 kB / ~117 kB gzip |
| Production startup | **PASS** on `127.0.0.1:4401` |
| `/health` | `200` `{"ok":true,"db":"up"}` |
| SPA root `/` | `200`, `text/html` |
| Hashed JS asset | `200`, `text/javascript` |
| Unknown API route | `404`, `application/json` |

Production startup used the local development database with `PAYMENTS_LIVE=false`, `PAYMENT_PROVIDER=disabled`, `EMAIL_PROVIDER=disabled` and `STORAGE_DRIVER=local`. It correctly enabled HSTS for production mode and warned about an HTTP `ALLOWED_ORIGIN`, which is expected for local verification. The process was stopped after the check.

**Docker:** not verified. No image or container result is claimed.

## 13. Database and storage audit

- **Migrations:** 15 applied, 0 pending, 0 drifted, 0 unknown.
- **Migration verification:** 21 passed, 1 optional PostGIS warning, 0 failed.
- **Isolation:** the test harness provisions a disposable database, asserts the test API/database targets before every suite, drops only its own `niva_test_*` database and confirms the development database counts/stock/admin list are unchanged.
- **Constraints:** foreign keys, unique/idempotency constraints, order financial snapshots and migration ledger checks are present; no migration was removed.
- **SQL:** inspected queries are parameterized. Dynamic `SET`/`WHERE`/`ORDER BY` fragments are built from allow-listed columns or fixed clauses, not raw request values.
- **Authorization:** customer cart/wishlist/address/order reads are scoped to `req.user.sub`; vendor writes re-check ownership; admin routes use `requireAuth` + `requireRole('admin')`; JWT role and `token_version` are re-read from the database.
- **Uploads:** memory storage, size limits, MIME allow-list and magic-byte verification; private garden images use short-lived signed links; S3 mode uses a private bucket and local mode uses `UPLOAD_DIR`.
- **Secrets:** real `.env` files and runtime uploads/databases remain ignored. No production data was modified.
- **Legacy test databases:** `niva_test_rel_202611062121` through `...2131` remain from an earlier run; they were not created by this pass and were not dropped without approval.

## 14. Deployment readiness

### What is ready

- Frontend production build and backend production startup pass.
- Health endpoint, SPA fallback, static asset serving and JSON API errors work in single-origin mode.
- PostgreSQL migrations and seeds are present and verified.
- Backend CORS supports an explicit `ALLOWED_ORIGIN` allow-list, `TRUST_PROXY_HOPS` is documented for Render/nginx, and production secret/provider guards fail closed.
- S3-compatible private storage is implemented for hosted containers; local storage is for development or a persistent disk.
- Docker build context no longer includes product documents, local QA, backups, uploads, real environment files or logs.

### Blocking the intended architecture

The requested architecture is:

```
React + Vite  → Render Static Site
Express API   → Render Web Service
PostgreSQL    → Render Managed PostgreSQL
```

The current `render.yaml` describes a **single-origin Docker web service**, not that split. More importantly, several frontend modules still use relative `/api` fetches instead of a shared configurable API origin. Deploying the frontend separately without fixing those paths would break vendor, services, garden-generation and some discovery requests.

This needs an architectural/deployment decision and a focused follow-up change; it was not implemented silently in an audit pass. No Render resource, credential, environment or deployment was created.

### Other deployment checks

- Required production values include `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `APP_PUBLIC_URL`, `ALLOWED_ORIGIN`, `TRUST_PROXY_HOPS`, storage credentials (if S3), and payment/email credentials only when those features are enabled.
- The API refuses to start without `NODE_ENV` and refuses live payments without a configured provider.
- Use the Render internal database URL without TLS, or an explicit TLS policy for an external database; migration tools use `?sslmode=require` as documented.
- Run migrations as a release/pre-deploy step, not automatically from every web instance.
- Docker remains unverified because the local engine is unavailable.

## 15. Outstanding issues

| Severity | Issue | Required action |
|---|---|---|
| **Critical** | None found in the executed review | — |
| **High** | Split-origin frontend does not consistently use `VITE_API_URL`; relative `/api` fetches exist in vendor/services/garden/discovery modules | Decide whether to keep single-origin Docker or complete split-origin support; centralize the API base and test against a real separate origin |
| **High** | `render.yaml` does not match the intended Static Site + Web Service + Managed PostgreSQL architecture | Rewrite the blueprint only after owner approval; do not deploy the current blueprint as if it were the intended architecture |
| **High** | Docker image/container was not built because the engine is unavailable | Run `docker build` and a container health check on a machine with Docker before relying on the Docker path |
| **Medium** | Any authenticated user can call the catalog-image upload endpoint | Restrict to vendor/admin if that is the product policy; add a negative authorization test |
| **Medium** | In-memory rate-limit store is single-instance only | Use a shared store before horizontal scaling |
| **Medium** | JWT is stored in `localStorage` | Keep strict CSP/XSS review; moving to HttpOnly cookies is an architecture change |
| **Medium** | No live Razorpay, Resend, S3/R2 or Render acceptance test | Run a staging acceptance pass with real test credentials and no production data |
| **Low** | Historical reports/manifests contain stale counts and paths | Retained and clearly marked historical; do not use them as current release evidence |
| **Low** | Legacy `niva_test_rel_*` databases remain locally | Drop only with owner approval; they are not release data |
| **Low** | Git reports LF→CRLF notices on many text files | Normalize line endings deliberately if the team wants it; `git diff --check` is otherwise clean |

### Before the first GitHub push

1. Review the 86 modified and 274 untracked paths and stage only intended source, migrations, tests, configuration and current docs.
2. Do not stage `backend/.env`, `.pgdata`, uploads, backups, the root ZIP, `qa/` evidence, build output or test reports.
3. Decide whether `productdocument/` belongs in the repository; it is retained but not required at runtime.
4. Review the pre-existing tracked deletion `frontend/src/components/services/GardenerTracker.jsx` and the large pre-existing modified-file set.
5. Fix or explicitly defer the split-origin API-base issue before deploying the intended Render architecture.
6. Build the Docker image in a working Docker environment if Docker remains a supported deployment path.

**Final status:** source cleanup, the confirmed functional defect, documentation mismatch and unused dependency are resolved; tests, build, audit, migrations and single-origin production startup are verified. Split-origin deployment remains an owner decision and is not claimed ready.
