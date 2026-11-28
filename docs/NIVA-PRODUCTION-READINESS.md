# NIVA — Production Readiness Report (historical)

> **Superseded 2026-11-13** by `docs/NIVA-FINAL-PRODUCTION-READINESS.md`. This page records the prior controlled-pilot audit; it predates the payment, vendor-ledger, email and backup work and its "no gateway/no ledger" statements are no longer current.

**Date:** 2026-11-12
**Baseline:** `718318b42e3b496ceef570b4eae7e85e07586d66` (branch `master`; working tree intentionally uncommitted)
**Audit:** `docs/NIVA-COMPLETION-AUDIT.md` · **Database:** `docs/NIVA-DATABASE-DEPLOYMENT.md` · **Security:** `docs/NIVA-SECURITY-AUDIT.md`

---

## A. Overall completion

| Status | Count | Examples |
|---|---|---|
| Verified features | 24 of 37 capabilities | Catalogue, cart, COD checkout, orders, tracking, inventory, vendor portal, services/bookings, My Garden, builder, wishlist, community, Lend & Borrow, locations, admin, local/S3 storage adapter, logging, tests, frontend build, Docker |
| Partially implemented | 9 | Auth (no email verification/reset), checkout (simulated online payments), storage (S3 untested on a real bucket), admin audit read, security (no MFA/magic-byte checks), Render config (not deployed), release pipeline (not run end-to-end), refunds, env docs |
| Mock / simulated | 1 | Online payments (`payment_status=test`; no gateway) |
| UI only | 1 | Plant Doctor (community Q&A tab, no diagnosis engine) |
| Missing | 2 | Email provider/flows; vendor commission/payout settlement |
| Broken | 0 known | — |
| Production blockers | 4 | Real payments, vendor settlement, email verification/recovery, verified automated backups |

**Verified completion:** 65% raw capability coverage; ≈75% weighted to the customer/vendor journey. The remaining percentage is concentrated in monetisation and account lifecycle, not the marketplace core.

---

## B. Technical readiness

| Area | Status | Evidence / gap |
|---|---|---|
| Frontend | **READY** | Vite build passes; 27 browser journeys pass, 1 opt-in skip; `VITE_API_URL` honoured; SPA rewrites configured |
| Backend | **READY (pilot)** | Express 5; production entrypoint binds 0.0.0.0; `/health` DB probe; graceful SIGTERM; CORS/Helmet; 25 backend suites |
| Database | **READY (migration pending at deploy time)** | 34 tables, 54 FKs, 106 indexes, 14 migrations; verified backup; restore drill passed; Render procedure documented |
| Docker | **READY** | Multi-stage image builds; non-root; production deps only; health check; container tested against PostgreSQL |
| Render | **PREPARED, NOT DEPLOYED** | `render.yaml` uses Docker + external DB + private S3; owner must provision/configure |
| Vercel | **PREPARED, NOT DEPLOYED** | `frontend/vercel.json`; root/build/output/API URL docs |
| Security | **PILOT-READY, NOT PUBLIC-LAUNCH-READY** | Revocation added; secrets clean; payments/email/payout gaps remain |
| Storage | **LOCAL VERIFIED / S3 NOT VERIFIED** | 43 adapter tests; private signed images; real bucket not provisioned |
| Testing | **READY** | 25 backend suites, 28 Playwright cases, DB isolation guard, CI workflow (Docker stage local) |

---

## C. Files changed in this pass

### Created

| File | Why |
|---|---|
| `docs/NIVA-COMPLETION-AUDIT.md` | Phase 1 feature audit |
| `docs/NIVA-DATABASE-DEPLOYMENT.md` | DB audit, verified backup/restore, Render cutover |
| `docs/NIVA-SECURITY-AUDIT.md` | Security findings and fixes |
| `docs/NIVA-DEPLOYMENT-GUIDE.md` | End-to-end deployment runbook |
| `docs/NIVA-RENDER-DEPLOYMENT.md` | Render-specific steps |
| `docs/NIVA-VERCEL-DEPLOYMENT.md` | Vercel-specific steps |
| `docs/NIVA-ROLLBACK-GUIDE.md` | Application/database/storage/DNS rollback |
| `docs/NIVA-PRODUCTION-READINESS.md` | This report |
| `backend/Dockerfile` | Production image |
| `backend/.dockerignore`, `.dockerignore` | Keep secrets/data/tests out of the image |
| `database/migrations/migrate-token-revocation.mjs` | Additive `users.token_version` |
| `backend/test/token-revocation.test.mjs` | Revocation proof |
| `.backups/niva-audit-20261112-210251.dump` (local, git-ignored) | Verified pre-change backup |

### Modified

| File | Change |
|---|---|
| `database/migrations/registry.mjs` | Registered `0014_token_revocation` |
| `backend/src/routes/auth.routes.js` | `tv` claim, logout-all, password-change invalidation + replacement token |
| `backend/src/middleware/auth.js` | Version check in `requireAuth`/`optionalAuth` |
| `backend/src/index.js` | Graceful shutdown; accurate HSTS startup summary |
| `backend/src/app.js` | (Earlier phase) adapter-streamed uploads; unchanged here |
| `frontend/src/lib/api.js` | Store replacement token after a password change; `logoutAll` helper |
| `backend/package.json` / `backend/package-lock.json` | S3 dependency lock refreshed; embedded Postgres made optional (Linux image portability) |
| `package-lock.json` | Workspace lock refreshed |
| `backend/.env.example` | DB TLS/pool/timeout/public-read docs; ephemeral-storage warning |
| `render.yaml` | Docker runtime, external DB, private S3, no Render disk |
| `scripts/niva-release.mjs` | Docker build/start stage; dynamic migration count; revocation in security suites |
| `.gitignore` | Ignore verified dumps/backups |
| `backend/test/security-hardening.test.mjs` | Provision the additive revocation column in its schema-only scratch DB |
| `backend/test/run-isolated.sh` | Registered the revocation suite |
| `e2e/start-api.mjs`, `e2e/global-teardown.mjs` | (Earlier phase) isolated, cleaned E2E uploads |

### Moved / deleted

None. No production code, migration history, image asset, test or backup was deleted.

---

## D. Remaining manual tasks

1. **Commit and push** the reviewed working tree (no commit/push was performed).
2. **Create Render PostgreSQL** and store its internal/external URLs.
3. **Create the private S3-compatible bucket**, IAM key, SSE, and CORS-disabled policy.
4. **Set Render environment variables** (never commit them): database, JWT, origin, S3, optional AI.
5. **Run migrations** against Render with a verified backup; verify schema.
6. **Create the first administrator** with `backend/scripts/create-admin.mjs` and a secret-manager password.
7. **Create the Vercel project** (only for split origin), set `VITE_API_URL`, update `ALLOWED_ORIGIN`.
8. **Domain/DNS/TLS** and an external uptime check.
9. **Payment provider onboarding** (Razorpay/Stripe/etc.), server-side order + webhook verification, reconciliation, refunds — keep `PAYMENTS_LIVE=false` until then.
10. **Email provider** and verification/password-reset flows.
11. **Vendor commission/payout policy and ledger** before onboarding paying vendors.
12. **Automated off-host backups + retention + alerting**; repeat a restore drill quarterly.
13. **Credential rotation** for any provider key used in staging/production; the local HF token remains owner-managed.

---

## E. Deployment checklist

| Item | Status |
|---|---|
| Repository audited | **DONE** |
| Feature/status audit written | **DONE** |
| Database objects/relationships verified | **DONE** |
| Verified pre-change backup | **DONE** |
| Restore drill into scratch DB | **DONE** |
| Migration ledger 14/14 checksums | **DONE** |
| Backend tests (25 suites) | **DONE** (see Section F) |
| Browser tests (28 cases) | **DONE** (27 pass, 1 opt-in skip) |
| Frontend lint/build | **DONE** |
| Docker image build | **DONE** |
| Docker container start + health + auth | **DONE** |
| Token revocation implemented/tested | **DONE** |
| Security audit | **DONE** |
| Render Docker blueprint | **DONE (configuration)** |
| Vercel SPA configuration | **DONE (configuration)** |
| Release pipeline Docker stage | **DONE (code)** |
| Full release pipeline end-to-end | **NOT DONE** |
| Render resources provisioned | **REQUIRES USER ACTION** |
| Production database migrated | **REQUIRES USER ACTION** |
| Private bucket provisioned | **REQUIRES USER ACTION** |
| Real payment gateway | **REQUIRES USER ACTION** |
| Email provider | **REQUIRES USER ACTION** |
| Vendor payout ledger | **REQUIRES USER ACTION** |
| Automated backups/monitoring | **REQUIRES USER ACTION** |
| Deploy/push/commit | **BLOCKED — not authorized** |

---

## F. Test evidence (actual commands)

| Check | Result |
|---|---|
| `bash backend/test/run-isolated.sh` | **25/25 suites, 0 failed, 0 blocked** (final rerun) |
| `node backend/test/storage.test.mjs` | 43 passed, 0 failed |
| `node backend/test/token-revocation.test.mjs` (in harness) | 12 passed, 0 failed |
| `node backend/test/image-privacy.test.mjs` | 34 passed, 0 failed |
| `node backend/test/security-hardening.test.mjs` | 71 passed, 0 failed |
| `npx playwright test --config e2e/playwright.config.mjs` | 27 passed, 1 skipped, 0 failed |
| `npm run test:e2e-safety` | 8 passed |
| `npm run lint` | 0 errors, 123 warnings |
| `npm run build` | 1911 modules, exit 0 |
| `npm audit` / `npm audit --omit=dev` | 0 / 0 vulnerabilities |
| Docker build | exit 0, image `niva-backend:audit` (510 MB) |
| Docker container | `/health` 200, SPA 200, signup 201, `/me` 200, logout-all 200, revoked `/me` 401 |
| Database verify | 21 passed, 1 warning (PostGIS absent), 0 failed |
| Restore drill | counts matched; schema verify 21/1/0 |
| `npm run release:dry` | exit 0 (production gate deferred) |
| Development DB row counts | users 561, orders 757, plants 28 — unchanged |

> An earlier run had one `security-hardening` failure caused by its schema-only scratch database lacking the new revocation column. The suite setup was corrected (additive column) and the suite re-passed 71/0; the final full harness run then passed 25/25 with the development database unchanged.

---

## G. Final verdict

# 2. READY FOR CONTROLLED PILOT

**Why not production:** NIVA cannot take real online money, cannot pay vendors, cannot verify email or recover accounts without support, and has no automated off-host backup/alerting. Those are business/operational blockers, not cosmetic ones.

**Why a controlled pilot is defensible:** the marketplace core is real and tested; COD checkout, orders, tracking, vendor and admin workflows are server-backed; public access is behind a fail-closed production configuration; private images are signed; tokens can be revoked; a verified backup and restore drill exist; and the Docker image starts and serves correctly against PostgreSQL.

**Conditions for the pilot:** COD-only, invitation/small cohort, `PAYMENTS_LIVE=false`, a private bucket, a verified pre-migration backup, monitoring on `/health`, and written acceptance that email recovery and payouts are manual.

**Evidence limitation:** the S3 adapter has not run against a real bucket, no hosted Render/Vercel deployment exists, and the full release pipeline has not been executed end-to-end. Those are explicitly **not** claimed as verified.
