# NIVA — Final Production Readiness Report

**Date:** 2026-11-13
**Baseline:** `master` @ `718318b42e3b496ceef570b4eae7e85e07586d66` (working tree intentionally uncommitted)
**Scope:** production-readiness remediation of the existing NIVA marketplace; no rebuild.
**Execution boundary:** no commit, push, deployment, cloud resource creation, live payment, bank transfer or destructive database operation was performed.
**Detailed checklist:** `docs/NIVA-REMEDIATION-CHECKLIST.md` · **Release audit:** `docs/NIVA-RELEASE-MANIFEST.md` · **Deployment execution:** `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md` · **Backup/restore:** `docs/NIVA-BACKUP-RESTORE.md` · **Storage:** `docs/STORAGE.md` · **Historical audit:** `docs/NIVA-PRODUCTION-READINESS.md`

## Executive verdict

| Area | Verdict |
|---|---|
| Marketplace core (catalogue, cart, COD, orders, tracking, vendor/admin, services, community) | **FIXED AND VERIFIED** locally |
| Payment adapter, signed webhook, idempotency, refunds, reconciliation | **IMPLEMENTED BUT NOT EXTERNALLY VERIFIED** |
| Vendor commission/ledger/settlements | **FIXED AND VERIFIED** locally; actual bank transfer intentionally absent |
| Email verification/recovery | **IMPLEMENTED BUT NOT EXTERNALLY VERIFIED**; local file-adapter flows pass |
| Backup/restore | **FIXED AND VERIFIED** for the utility and a restore drill; scheduling is **BLOCKED BY OWNER ACTION** |
| Private S3 storage | **IMPLEMENTED BUT NOT EXTERNALLY VERIFIED** against a real bucket |
| Security hardening | **FIXED AND VERIFIED** for the tested controls; documented residuals remain |
| Docker/Render/Vercel production deployment | **BLOCKED BY OWNER ACTION / ENVIRONMENT** |
| Public paid launch | **NOT READY** until real provider, email, bucket, scheduled backup, deployment and owner approvals are completed |

**Classification legend**

- **FIXED AND VERIFIED** — changed and exercised locally with the stated test result.
- **IMPLEMENTED BUT NOT EXTERNALLY VERIFIED** — code exists and local tests pass, but no real provider/cloud/deployment was used.
- **BLOCKED BY OWNER ACTION** — requires credentials, accounts, spending, deployment access or explicit approval.
- **NOT FIXED** — still open.

NIVA is no longer a demo that merely claims production capability: the payment boundary, ledger, email tokens and backup tooling are real code with regression coverage. It is also not yet a verified live marketplace: no real money, email, bucket or hosting environment was touched. Those two statements are deliberately kept separate.

### Deployment execution status (2026-11-13)

| Phase / task | Status | Evidence and exact remaining step |
|---|---|---|
| 1. Docker image, container, health, signup, auth, catalog, COD, logout/revocation, graceful shutdown | **Blocked by environment** | Docker client `28.0.4` exists; the Linux engine is stopped: `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.` No image/container result is claimed. Owner starts Docker Desktop and runs Phase 1 of the packet once. |
| 2. Git status, file categorisation, secret/artifact scan, migration checksum, `git diff --check` | **Completed / Tested locally** | 166 short entries → 246 actual files before the two new docs (86 modified, 159 untracked, 1 deleted); no artifacts or real secrets; 0015 checksum matches; diff check passes. No branch/stage/commit/push. |
| 3. Render, PostgreSQL, Vercel, Razorpay test, Resend, S3 and backup configuration | **Completed as a credential-free setup packet** | Exact required/optional/secret matrix in `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md` §3. No credential was invented or tested. |
| 4. Fresh production database | **Tested locally** | Fresh DB: 0 applied/15 pending → 15 applied/0 failed; verify 21 pass, optional PostGIS warning, 0 fail; zero users/vendors/plants/orders/payments/ledger rows; scratch DB dropped. No production DB exists. |
| 5. Razorpay transactions/webhooks/refunds, Resend, private S3, scheduled backup/restore | **Blocked by credentials** | Separate acceptance tests are prepared in packet §5. No provider account, bucket, domain or scheduler was used; no integration is claimed to work against a real provider. |
| 6. Render/Vercel resource creation and deployment | **Blocked by owner approval** | Exact dashboard settings in packet §6; no resource was provisioned, no charge incurred, no deploy or transaction initiated. |
| 7. Final report and remaining manual steps | **Completed** | This status table, the updated test evidence and packet §7 give the exact owner sequence. |

**Status vocabulary:** *Completed* = the task finished; *Tested locally* = exercised on this machine with disposable/local resources; *Tested against real provider* = passed against the actual external service (none in this table); *Blocked by credentials* = needs owner-supplied accounts/keys; *Blocked by owner approval* = needs explicit permission, spend or resource creation. Docker is additionally blocked by the local environment (engine stopped).

---

## 1. Original issue

The prior audit (`docs/NIVA-PRODUCTION-READINESS.md`, 2026-11-12) concluded **READY FOR CONTROLLED PILOT**, not production. The material blockers were:

1. Online checkout was simulated (`payment_status=test`); there was no payment gateway, webhook, server-side verification or refund path.
2. There was no vendor commission or settlement ledger, so NIVA could not account for or pay vendor money.
3. There was no email verification, password reset or account recovery.
4. Backups were manual; there was no scheduled off-host job, verification policy or alerting.
5. The S3 adapter existed but had never run against a real private bucket.
6. Upload validation trusted the declared MIME type; several operational/security controls were incomplete.
7. Render/Vercel configuration existed but no deployment or production acceptance run had been performed.

The request was to close the implementable gaps without rebuilding the application, preserve the existing architecture/data/UI, and state honestly what remains external.

---

## 2. Root cause

| Problem | Root cause |
|---|---|
| No real payments | The order endpoint wrote a synthetic `test` payment state; no provider adapter, webhook endpoint, signature verification or server-to-server confirmation existed. |
| No vendor settlement | Orders stored only customer-facing totals. There was no commission snapshot, vendor payable, immutable ledger, refund adjustment or payout record. |
| No account recovery | There was no token table/provider; password reset and verification were manual support actions. |
| Manual backups | No backup utility, retention/verification policy, alert hook or documented restore drill existed. |
| S3 unverified | The adapter was implemented against a fake; no bucket credentials/environment were available. |
| Upload weakness | Multer checked the declared MIME/extension, not the file signature. |
| Ledger correctness defect found during this pass | The initial implementation credited net payable and then debited commission, deducting the fee twice; the regression suite exposed it. |
| Duplicate audit found during this pass | The verified-webhook path called both `markOrderPaid()` and an explicit audit insert with the same action. |

The root cause pattern was missing server-side financial/account state, not a UI defect. The fixes therefore live in the API, schema, provider boundary and tests.

---

## 3. Fix implemented

### 3.1 Payments (provider-independent)

- **Adapter boundary:** `backend/src/services/payments/index.js` chooses `razorpay` or a disabled provider. `razorpay.js` isolates all provider HTTP, Basic auth, payment-link creation, payment fetch, refunds and HMAC.
- **Initiation:** `POST /api/orders/:id/payment` verifies the order belongs to the customer, is not COD, is active and unpaid, and is not a `test` order; it locks the order and reuses one open attempt.
- **Server verification:** `POST /api/orders/:id/payment/verify` fetches provider state and requires exact amount and currency; client input can never set `paid`.
- **Webhook:** `POST /api/webhooks/payments/:provider`, mounted before `express.json()` so the raw bytes are preserved. HMAC-SHA256, constant-time comparison, provider/event type parsing, 256 KB raw-body cap and rate limiting.
- **Idempotency:** unique `(provider, event_id)`; duplicates acknowledge with `duplicate:true`. A rolled-back processing failure leaves a failed receipt for operator visibility.
- **States:** `pending`, `requires_action`, `processing`, `paid`, `failed`, `cancelled`, `refunded`, `partially_refunded`; order state is only changed by verified events/verification.
- **Refunds:** admin-only `POST /api/admin/payments/:id/refund`, provider refund call outside the DB transaction, processing/succeeded/failed states, full and partial ledger adjustments.
- **Reconciliation:** `reconcileAllPayments()` and an admin reconciliation report compare order financials to ledger net, excluding fully voided orders.
- **Safety:** `PAYMENTS_LIVE=false` remains test-only and never writes `paid`; `PAYMENTS_LIVE=true` requires `PAYMENT_PROVIDER=razorpay`, all three Razorpay secrets and `APP_PUBLIC_URL`, otherwise the API refuses to start.
- **COD:** untouched and independent; `orders-api`, `commerce-finance` and the security suite all exercise it.

### 3.2 Vendor commission and settlement ledger

- **Schema:** `order_financials`, `vendor_ledger_entries`, `vendor_payouts`, `vendors.commission_rate`.
- **Correct math:** commission base = merchandise subtotal after discount, excluding delivery/installation. Ledger credits gross base, debits commission, so net = vendor payable. Refunds reverse the gross base and reverse commission proportionally. Full refund yields zero net; partial refund leaves the unrefunded payable share.
- **Immutability:** database trigger rejects update/delete of ledger entries. Payout state changes move entries through `available → payout_pending → paid` (or release on failure/cancel).
- **Order snapshot:** every order records rate/commission/payable at creation, so later rate changes do not rewrite history.
- **Admin controls:** settlement list, reconciliation, payout create/transition, commission change, payment/refund list — all admin-only and audited.
- **Vendor controls:** `/api/vendors/me/earnings` and `/payouts` derive the vendor from the JWT; no vendor id is accepted from the client.
- **No transfers:** payouts are records. An operator transfers externally and marks paid. No bank/UPI payout API was added or authorized.

### 3.3 Email verification and recovery

- **Tokens:** 32 random bytes, only SHA-256 hashes stored, single-use, expiry (default 24 h verification / 60 min reset, max 7 days).
- **Signup:** account and verification token commit atomically; delivery is best-effort so a provider outage does not delete a valid account.
- **Endpoints:** `/api/auth/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`; verification gate is controlled by `REQUIRE_EMAIL_VERIFICATION`.
- **Invalidation:** password reset increments `token_version` (all JWTs invalid), consumes the reset token and marks all other outstanding tokens used.
- **Notifications:** password-change email after a successful change/reset.
- **Non-enumeration:** forgot/reset responses do not reveal whether an account exists. Signup still returns 409 for duplicates (documented residual).
- **Provider:** Resend HTTP adapter; `memory`/`file` adapters are test-only and refused in production. No tokens, passwords or API keys are logged.
- **UI:** AuthModal handles verify-email, forgot-password, reset-password and resend states.

### 3.4 Backup and database reliability

- **`0015_commerce_operations`** is additive and registered after 0001–0014; no applied migration was edited or dropped.
- **Verification:** migration order, checksums, required tables/columns/indexes/FKs/functions/triggers and ledger coverage.
- **Backup utility:** `backend/scripts/backup-db.mjs` performs custom-format `pg_dump`, verifies the archive listing, writes a SHA-256 sidecar and optionally alerts.
- **Retention:** nothing is deleted by default; `--prune` is explicit and limited to this tool's old files.
- **Restore:** documented fresh-database procedure; a post-migration dump was restored into a scratch database and verified, then the scratch database was dropped.
- **RPO/RTO:** target ≤24 h / ≤2 h; these become operational only when an off-host scheduler and alert endpoint are provisioned.

### 3.5 Storage and upload safety

- Existing local/private S3 adapter retained; object keys remain server-generated and private garden images remain owner-signed.
- Added magic-byte validation for JPEG/PNG/WebP on product, vendor, plant-admin and garden uploads; size/MIME caps and random keys retained.
- No bucket credentials in frontend code; `/uploads` streams through the API. `docs/STORAGE.md` contains the real-bucket acceptance test.

### 3.6 Security, integration and operations

- Existing JWT revocation, bcrypt, RBAC, ownership checks, CORS, Helmet/CSP, rate limits and graceful shutdown retained and re-tested.
- Structured access logs now accompany safe payment/security events and optional `OBSERVABILITY_WEBHOOK_URL`.
- Webhook amount mismatch, invalid signatures, payment initiation/refund failures are reported without payloads or credentials.
- Render/Vercel configuration retained; payment/email/observability variables documented; Vercel security headers retained.
- Frontend API clients extended for recovery, payments, earnings, settlements/refunds/commission; admin and vendor UI wired.

---

## 4. Files changed

The working tree contains the earlier uncommitted baseline plus this remediation. The files materially changed in this pass are grouped below.

### New

| Path | Purpose |
|---|---|
| `database/migrations/0015_commerce_operations.sql` | Email tokens, payments, refunds, webhook receipts, audit, financials, ledger, payouts, commission column, backfill. |
| `database/migrations/expected-schema.mjs` | Required schema shape after 0015. |
| `backend/src/services/finance.js` | Commission, order financials, immutable ledger, refunds, payouts, earnings, reconciliation. |
| `backend/src/services/payments/index.js` | Provider factory/disabled fallback. |
| `backend/src/services/payments/razorpay.js` | Razorpay payment link/fetch/refund/HMAC adapter. |
| `backend/src/services/payments/service.js` | Initiation, verification, webhook idempotency/processing, refunds, reconciliation. |
| `backend/src/services/observability.js` | Safe error/security event reporting. |
| `backend/src/routes/payments.routes.js` | Customer/vendor/admin payment reads and verification. |
| `backend/src/routes/webhooks.routes.js` | Raw-body provider webhook. |
| `backend/src/routes/settlements.routes.js` | Admin settlements, payouts, refunds, commission, reconciliation. |
| `backend/src/routes/vendor-finance.routes.js` | Vendor-scoped earnings/payout history. |
| `backend/scripts/backup-db.mjs` | Backup, archive verification, SHA sidecar, retention, alerts. |
| `backend/test/commerce-finance.test.mjs` | Ledger/commission/COD/payout/isolation/reconciliation regressions. |
| `backend/test/payment-webhook.test.mjs` | Signed webhook, replay, amount mismatch, full/partial refund regressions. |
| `backend/test/email-recovery.test.mjs` | Verification/recovery/reset/invalidation regressions. |
| `docs/NIVA-REMEDIATION-CHECKLIST.md` | Classified remediation record. |
| `docs/NIVA-BACKUP-RESTORE.md` | Backup/restore, RPO/RTO and drill runbook. |
| `docs/NIVA-FINAL-PRODUCTION-READINESS.md` | This report. |
| `docs/NIVA-RELEASE-MANIFEST.md` | Categorised release audit, staging guards, secret/artifact scan and migration-checksum evidence. |
| `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md` | Docker rerun block, exact env matrix, fresh-DB procedure, provider acceptance tests and Render/Vercel settings. |

### Modified

| Path | Change |
|---|---|
| `database/migrations/registry.mjs` | Register 0015. |
| `backend/src/routes/orders.routes.js` | Financial snapshot, commission base, live/test payment behavior, COD settlement/void rules. |
| `backend/src/routes/auth.routes.js` | Verification, resend, forgot/reset, invalidation, notification, verification gate. |
| `backend/src/services/email.js` | Hashed/single-use tokens, Resend/file/memory adapters, safe delivery. |
| `backend/src/app.js` | Mount webhooks before JSON, payments/vendor finance/settlements, upload safety. |
| `backend/src/index.js` | Live-payment startup contract and production safety. |
| `backend/src/middleware/upload.js` | Magic-byte image validation. |
| `backend/test/run-isolated.sh` | New test environment, file outbox, suites. |
| `backend/test/security-hardening.test.mjs` | Provision 0015 in its scratch DB; updated live-payment expectations. |
| `backend/package.json` | Backup scripts. |
| `frontend/src/lib/api.js` | Payment, recovery, earnings, settlement, refund, commission clients. |
| `frontend/src/components/auth/AuthModal.jsx` | Verification/recovery/reset UI. |
| `frontend/src/components/checkout/CheckoutModal.jsx` | Live provider redirect/server config and honest test-mode copy. |
| `frontend/src/components/vendor-portal/VendorDashboard.jsx` | Earnings tab. |
| `frontend/src/components/admin/AdminView.jsx` | Payments/settlements/commission/refund UI. |
| `frontend/src/components/admin/AdminShell.jsx`, `vendor-portal/VendorShell.jsx` | Navigation entries. |
| `frontend/src/routes.js` | Routes for new UI. |
| `backend/.env.example` | Payment/email/observability/backup/S3 configuration names and safety notes. |
| `render.yaml` | Payment/email/observability variables, payments off, private S3. |
| `frontend/vercel.json` | SPA rewrite and security headers. |
| `docs/NIVA-PRODUCTION-READINESS.md`, `docs/NIVA-DEPLOYMENT-HANDOFF.md`, `docs/NIVA-DEPLOYMENT-GUIDE.md` | Superseded/current-status notes; removed stale “no gateway/no ledger” claims. |

**Pre-existing uncommitted tree:** the broader working tree also contains the prior marketplace implementation, tests, deployment configuration and documentation (166 status entries at the final preflight). No commit or push was made. `.backups/`, `.pgdata`, `node_modules`, `dist`, uploads and dumps remain ignored.

---

## 5. Database changes

### 5.1 Migration discipline

- `0001`–`0014` were not edited after application; `db:migrate:status` reports **15 applied, 0 pending, 0 drifted, 0 unknown**.
- `0015_commerce_operations` was applied to the local development database only after a verified backup.
- A fresh disposable database applies all 15 migrations successfully, and the migration-runner suite passes.
- There is no down migration. Recovery is a verified restore or a reviewed forward fix.

### 5.2 Objects added

| Object | Purpose |
|---|---|
| `email_tokens` | Hashed verification/reset tokens, purpose, expiry, single-use timestamp. |
| `payments` | Order/provider attempt, amount/currency, provider references, status, idempotency key, failure data, timestamps. |
| `refunds` | Payment/order refund amount, status, provider refund id, idempotency key, reason, timestamps. |
| `payment_webhook_events` | Unique provider event receipt, payload hash, status, attempts/error. |
| `payment_audit_events` | Append-only payment/refund/payout audit trail. |
| `order_financials` | Order total, commission base/rate/amount, vendor payable, payment/payout status, refunded amount. |
| `vendor_payouts` | Operator-created payout record, status, reference, period, paid timestamp. |
| `vendor_ledger_entries` | Immutable sale/commission/refund/commission-refund entries with payout linkage. |
| `users.email_verified_at` | Verification state; existing users backfilled from `created_at` to avoid lockout. |
| `vendors.commission_rate` | Configurable rate; default 10%, constrained 0–100. |

Also added indexes for token lookup, payment/order/provider references, refunds, webhook receipts, financials and ledger/payout queries; FKs with appropriate cascade/restrict behavior; and immutability triggers for ledger/audit records. Existing orders were backfilled with financial snapshots and ledger entries.

### 5.3 Current local database evidence

| Check | Result |
|---|---|
| Base tables | 42 |
| Foreign keys | 71 |
| Indexes | 139 |
| Triggers | 36 |
| Functions | 78 |
| Applied migrations | 15 |
| Order financials | 757 rows; ₹224,378.99 payable, ₹24,931.01 commission |
| Ledger entries | 1,514 (sale + commission per order) |
| Reconciliation | `ok:true`, 0 discrepancies |
| Verification | 21 passed, 1 warning (PostGIS absent), 0 failed |

PostGIS is optional; NIVA has a haversine fallback. No schema change was made merely to remove that warning.

---

## 6. Tests executed and exact results

All backend/database tests ran against disposable databases. The harness snapshot confirms the development database was unchanged.

| Command | Exact result |
|---|---|
| `npm run build` | **PASS**; 1,911 modules transformed; built in 1.64 s; exit 0. |
| `npm run lint` | **PASS**; 0 errors, **123 warnings** (pre-existing unused variables/hooks/style); exit 0. |
| `npm run test:e2e-safety` | **PASS**; 8 tests, 8 pass, 0 fail. |
| `bash backend/test/run-isolated.sh` | **PASS**; **28/28 suites**, **1,375 assertions**, 0 failed, 0 blocked; disposable DB dropped; dev DB byte-for-byte unchanged. |
| `npm run test:browser` (Playwright, disposable API+DB) | **PASS**; **27 passed, 1 skipped**, 0 failed, 2.4 min; dev DB unchanged. |
| `npm run db:migrate:status` | **PASS**; 15 applied, 0 pending, 0 drifted, 0 unknown. |
| `npm run db:migrate:verify` | **PASS**; 21 passed, 1 warning (optional PostGIS), 0 failed; checksums match. |
| `npm run db:backup` | **PASS**; 555,531 bytes; `pg_restore --list` verified; SHA-256 `dd456769d66bb6cbef38fe93b4a95f25aa104b6a9ff102d3430cb8f236a38c2d`. |
| Restore drill into scratch DB | **PASS**; 42 base tables, 15 migrations, 561 users, 757 orders, 757 financials; scratch DB dropped. |
| `npm run release:dry` | **PASS**; exit 0; 12 preflight passes, 2 warnings (uncommitted tree; production env deferred); nothing written/started. |
| `npm audit` | **PASS**; 0 vulnerabilities. |
| `npm audit --omit=dev` | **PASS**; 0 vulnerabilities. |
| Docker build | **BLOCKED**; client 28.0.4, server cannot reach `//./pipe/dockerDesktopLinuxEngine`; no image was built in this pass. |
| Fresh-database migration rehearsal | **PASS**; 0 applied/15 pending; 15 applied/0 failed; verify 21 pass, 1 optional PostGIS warning, 0 fail; 0 users/vendors/plants/orders/payments/financial rows; scratch DB dropped. |
| Release audit (`git status`, checksum, `git diff --check`) | **PASS**; 166 short entries/246 actual files before the new docs; 0015 checksum matches `schema_migrations`; no artifacts/real secrets; diff check clean. |
| Real Razorpay / Resend / S3 / Render / Vercel acceptance | **NOT RUN / BLOCKED**; no credentials, accounts or deployment. |

### 6.1 Suite detail

| Suite | Assertions |
|---|---:|
| demo-seed-guard | 77 |
| garden-service | 5 |
| storage | 43 |
| locations-api | 23 |
| guest-api | 14 |
| waitlist-api | 39 |
| checkout-integrity | 63 |
| order-totals | 42 |
| commerce-finance | 40 |
| payment-webhook | 29 |
| email-recovery | 23 |
| garden-history | 88 |
| image-privacy | 34 |
| catalog-identity | 41 |
| availability-mapping | 44 |
| lend-api | 66 |
| lend-socket | 40 |
| auth-security | 28 |
| token-revocation | 12 |
| orders-api | 52 |
| services-api | 43 |
| tracking-api | 92 |
| security-hardening | 70 |
| admin-safety | 113 |
| admin-audit | 191 |
| archive-nearby | 28 |
| e2e | 35 |
| migration-runner-test | no assertion count; exit 0 |

### 6.2 Acceptance journey matrix

| # | Journey | Status |
|---:|---|---|
| 1 | Browse products as guest | **PASS** (Playwright/guest-api) |
| 2 | Register | **PASS** (Playwright/auth) |
| 3 | Verify email | **PASS locally** (file adapter); real email **blocked** |
| 4 | Login | **PASS** (Playwright) |
| 5 | Browse product details | **PASS** (Playwright) |
| 6 | Add to wishlist | **PASS** (browser/API) |
| 7 | Add to cart | **PASS** (browser) |
| 8 | Checkout with COD | **PASS** (browser) |
| 9 | Place order | **PASS** (browser/API) |
| 10 | View order history | **PASS** (browser/API) |
| 11 | Track order | **PASS** (tracking-api/UI) |
| 12 | Cancel eligible order | **PASS** (API, lifecycle tests) |
| 13 | Complete real test-mode payment | **BLOCKED** (no provider credentials) |
| 14 | Verify real provider webhook | **BLOCKED** (signed local substitute passes) |
| 15 | Reconcile live order/payment | **BLOCKED** (local signed flow/report passes) |
| 16 | Vendor product image upload | **PASS** local storage; real S3 **blocked** |
| 17 | Manage inventory | **PASS** (vendor API tests) |
| 18 | View vendor orders | **PASS** (orders/API + UI) |
| 19 | View vendor earnings | **PASS** (commerce-finance) |
| 20 | Verify commission | **PASS** (commerce-finance) |
| 21 | Admin settlement records | **PASS** (commerce-finance) |
| 22 | Private garden image access | **PASS** (image-privacy, 34 checks) |
| 23 | Unauthorized vendor resource access | **PASS** (commerce isolation/auth) |
| 24 | Backend restart behavior | **NOT RUN as a production restart**; browser refresh/session path passes |
| 25 | Persistence after redeployment | **NOT RUN**; no deployment exists. Database restore drill proves persistence of data, not a live redeploy. |

---

## 7. Security findings

### 7.1 Fixed / verified

| Severity | Finding | Resolution |
|---|---|---|
| **High (financial integrity)** | Ledger credited net payable and then debited commission, shorting every vendor by the fee. | Credit gross commission base, debit commission; full/partial refund math corrected and regression-tested. |
| **Medium** | Verified payment webhook wrote two identical paid audit rows. | Removed duplicate audit; replay test asserts exactly one. |
| **Medium** | Upload validation relied on declared MIME. | Magic-byte checks for JPEG/PNG/WebP. |
| **High** | No real payment verification/webhook path existed. | Signature-verified adapter, exact amount/currency checks, idempotency, server-only state changes. |
| **High** | No account recovery/verification. | Hashed single-use expiring tokens, reset invalidation, notifications, rate limits. |
| **Medium** | Vendor financial isolation was not previously testable. | Vendor id derived from JWT; regression asserts cross-vendor denial. |
| **Medium** | Payment refunds could be unaccounted. | Refund records, provider status, full/partial ledger reversal, admin audit. |
| **Low** | Payment/webhook errors could leak provider details. | Safe codes/messages; no raw provider payloads in responses or logs. |

Existing controls re-verified: bcrypt cost 10, pinned HS256 JWT, server-side `token_version` revocation, role re-read per request, per-row ownership, parameterized SQL, Helmet CSP/HSTS/nosniff/referrer, exact CORS allow-list, body/upload limits, generic 500s, secret-free logs and no tracked `.env`.

### 7.2 Remaining findings

| Severity | Finding | Classification / action |
|---|---|---|
| Medium | No MFA for admin/vendor accounts. | **NOT FIXED**; add TOTP before broad launch. |
| Medium | JWTs remain in `localStorage`; XSS could exfiltrate one. | **PARTIAL**; CSP + expiry + revocation mitigate; httpOnly refresh-cookie design is future work. |
| Medium | Rate limiters and Socket.IO rooms are in-memory, single-instance. | **NOT FIXED**; do not horizontally scale until a shared store/Redis adapter exists. |
| Medium | Signup returns 409 for an existing email (enumeration signal). | **PARTIAL**; recovery endpoints are non-enumerating. Email verification is the standard mitigation. |
| Low | CSP permits `style-src 'unsafe-inline'`. | **ACCEPTED**; required by existing UI, cannot execute script. |
| Low | Provider image fetch uses HTTPS + `redirect:'error'` but no DNS pinning. | **PARTIAL**; revisit if provider threat model requires it. |
| Low | No external error tracker/uptime monitor configured. | **PARTIAL**; webhook hook exists, endpoint is owner action. |
| Info | No admin MFA; single DB role has broad access. | **ACCEPTED for pilot**; least privilege/MFA are future hardening. |

The security posture is materially stronger than the prior audit, but the absence of MFA, shared rate limiting and horizontal-scale design means it should not be described as hardened for a large public marketplace yet.

---

## 8. Remaining external dependencies

| Dependency | Why blocked | Exact owner action |
|---|---|---|
| Razorpay account and test keys | No real provider charge/webhook can be tested. | Create/authorize a Razorpay account; provide `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; register `https://<api>/api/webhooks/payments/razorpay`; run a test-mode payment/refund. |
| Live payments approval | Money movement and provider risk. | Explicit written approval after test-mode acceptance; keep `PAYMENTS_LIVE=false` until then. |
| Resend account/domain | No real verification/recovery email can be delivered. | Provide `RESEND_API_KEY`, verified `EMAIL_FROM`; set `EMAIL_PROVIDER=resend`; run verification/forgot/reset round trip. |
| Private S3-compatible bucket | Real storage/privacy behavior unverified. | Create a private bucket, least-privilege key and set `STORAGE_DRIVER=s3` + `S3_*`; run the upload/read/redeploy test in `docs/STORAGE.md`. |
| Scheduled backup job/off-host storage | No RPO is operational. | Create a Render Cron/external scheduler, persistent/off-host `BACKUP_DIR`, retention and alert route; run a restore drill. |
| Alert endpoint | Backup/payment/security alerts cannot be observed. | Provide `OBSERVABILITY_WEBHOOK_URL` and test a synthetic failure. |
| Render PostgreSQL/web service | No deployment target. | Provision the internal/external URLs, set env, apply migrations and deploy. |
| Vercel project | No hosted frontend/CORS origin. | Create project, set `VITE_API_URL`, add exact Vercel origin to Render `ALLOWED_ORIGIN`. |
| Domain/TLS/uptime | HSTS/CORS/monitoring depend on the real origin. | Configure DNS/TLS, external `/health` check, then `ENABLE_HSTS=true`. |
| Docker engine | Current image could not be built here. | Start Docker Desktop (or use CI) and run `docker build -f backend/Dockerfile -t niva-backend:prod-readiness .` plus the container smoke test. |
| Push/deploy approval | Working tree is uncommitted. | Review, commit and push on an approved release branch; deploy only with explicit approval. |

No cloud resource, charge, deployment, push, live payment or bank transfer was created.

---

## 9. Required environment variables

### Backend (Render; server-side only)

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | Yes | `production`. |
| `DATABASE_URL` | Yes | Render **internal** URL for the app. |
| `DATABASE_SSL` | No | `false`/unset for internal; external app connections use TLS policy. |
| `DATABASE_POOL_MAX` | No | Default 10; single-instance target. |
| `JWT_SECRET` | Yes | ≥32 random chars; rotation invalidates sessions. |
| `JWT_EXPIRES_IN` | No | Default `7d`. |
| `ALLOWED_ORIGIN` | Yes | Exact Vercel/Render origin, comma-separated; no wildcard/path. |
| `TRUST_PROXY_HOPS` | Yes behind Render | `1`. |
| `PAYMENTS_LIVE` | Yes | `false` until owner approval. |
| `PAYMENT_PROVIDER` | Conditional | `razorpay` only when live payments are approved; otherwise `disabled`. |
| `RAZORPAY_KEY_ID` | Conditional | Server-only. |
| `RAZORPAY_KEY_SECRET` | Conditional | Server-only. |
| `RAZORPAY_WEBHOOK_SECRET` | Conditional | Server-only; must match provider endpoint. |
| `APP_PUBLIC_URL` | Conditional/live | Public app origin for callbacks/email links; required with live payments in production. |
| `EMAIL_PROVIDER` | Yes for email | `resend` for real delivery; `disabled` otherwise. |
| `RESEND_API_KEY` | Conditional | Server-only. |
| `EMAIL_FROM` | Conditional | Verified sender domain. |
| `REQUIRE_EMAIL_VERIFICATION` | No | `false` by default; set `true` only after real delivery works. |
| `EMAIL_VERIFICATION_TTL_MINUTES` | No | Default 1440; max 10080. |
| `PASSWORD_RESET_TTL_MINUTES` | No | Default 60; max 10080. |
| `OBSERVABILITY_WEBHOOK_URL` | No | Error/backup/security alerts. |
| `BACKUP_DIR` | Backup job | Persistent/off-host path. |
| `BACKUP_RETENTION_DAYS` | No | Default 14; only used with `--prune`. |
| `STORAGE_DRIVER` | Yes for hosted images | `s3`. |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE` | Conditional | Private bucket. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Conditional | Server-only. |
| `UPLOAD_DIR` | No | Container-local fallback only. |
| `GARDEN_IMAGE_SIGNING_SECRET` | No | Optional separate HMAC key. |
| `TRUST_PROXY_HOPS`, `AUTH_*`, `PROFILE_*`, `ORDER_*`, `PAYMENT_*`, `SOCKET_*` | No | Existing limits/topology; defaults documented in `.env.example`. |
| `HF_TOKEN`, `LEONARDO_API_KEY` | No | Server-only AI providers. |

### Frontend (Vercel; public, non-secret)

| Variable | Required | Notes |
|---|---|---|
| `VITE_API_URL` | Split-origin | Absolute Render HTTPS origin, no trailing slash; build-time. |
| Backend secrets | **Never** | Do not put `JWT_SECRET`, `DATABASE_URL`, `S3_*`, `RAZORPAY_*`, `RESEND_API_KEY` or `HF_TOKEN` in Vercel. |

---

## 10. Deployment instructions

### 10.1 Preconditions

- [ ] Owner reviews and approves this working tree.
- [ ] A release branch is committed/pushed (not performed here).
- [ ] Render PostgreSQL and private bucket exist in the same region.
- [ ] A verified backup of any existing database exists.
- [ ] Docker image has been built and smoke-tested in an environment with a running engine (exact block: `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md` §1).
- [ ] `PAYMENTS_LIVE=false`, `PAYMENT_PROVIDER=disabled` (or `razorpay` only in an approved test-mode window), `EMAIL_PROVIDER=disabled` until provider tests.
- [ ] Fresh-database rehearsal evidence reviewed (0 applied/15 pending → 15 applied; no seed; no dev data copied).

### 10.2 Database

```bash
export DATABASE_URL='postgres://USER:PASSWORD@HOST:PORT/DBNAME?sslmode=require'
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:backup                 # BACKUP_DIR off-host
npm run db:migrate
npm run db:migrate:verify
```

Expected: 15 applied, 0 pending, 0 failed; verify 0 failures. Do not seed production. Create the first admin interactively with `backend/scripts/create-admin.mjs`; do not store its password in Render/Git.

### 10.3 Backend (Render)

1. Create a Docker web service from the repository root, Dockerfile `backend/Dockerfile`, context `.`, health `/health`, auto-deploy off, no persistent disk.
2. Set the backend variables in Section 9. Use the internal `DATABASE_URL`; never put secrets in Vercel.
3. Build/deploy only after the Docker image is verified. Startup must show `env=production`, host `0.0.0.0`, `paymentsLive:false` (until approved), and no secret values.
4. Verify `GET /health` returns `200` `{"ok":true,"db":"up"}`.
5. If using S3, set `STORAGE_DRIVER=s3`, run the bucket acceptance test in `docs/STORAGE.md`, and verify private garden images remain 403 unsigned.

### 10.4 Frontend (Vercel)

1. Import the same repository; root `frontend`; build `npm run build`; output `dist`; Node 22.
2. Set `VITE_API_URL` to the Render HTTPS origin for Production/Preview.
3. Deploy; then set Render `ALLOWED_ORIGIN` to the exact Vercel origin and redeploy the backend.
4. Verify SPA deep-link refresh, API calls to Render, CORS, Socket.IO and image URLs; no localhost URLs in production assets.

### 10.5 Provider acceptance

Run each test separately; exact commands, events and expected evidence are in `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md` §5.

1. **Email:** configure Resend, complete signup verification, resend, forgot/reset and password-change notification; verify old JWT and old reset token fail.
2. **Payments (test mode):** set Razorpay test keys and webhook secret, `PAYMENT_PROVIDER=razorpay`, `PAYMENTS_LIVE=true` only in an approved test environment; create a one-vendor online order, pay, receive a signed webhook, verify `paid`, then refund and reconcile.
3. **S3:** upload a product image, read it back, verify it exists in the private bucket, redeploy and read again; prove unsigned/private garden access is denied.
4. **Backup:** trigger a scheduled dump, confirm the alert, restore into a scratch DB, verify, then delete the scratch DB.
5. Only after all of the above, ask the owner for live-payment approval.

### 10.6 Post-deploy acceptance

- Guest browse, signup, verify/login, product detail, wishlist, cart, COD order, history, tracking, cancellation.
- Vendor upload/inventory/orders/earnings/commission.
- Admin settlement/payment/refund/reconciliation views.
- Private image access denied to non-owners.
- Unauth vendor access denied; admin-only endpoints 403 for customers.
- Backend restart with session/data persistence; database and image persistence after redeploy.
- No console/CORS/mixed-content errors; `/health`, startup logs and backup alerts healthy.

---

## 11. Rollback instructions

### Application

- Render: redeploy the previous successful image/deploy; do not rebuild from the dirty tree.
- Vercel: promote the previous deployment; `VITE_API_URL` is build-time, so a changed URL requires a redeploy.
- If a release is bad before database changes, revert only the app; keep the database intact.

### Database

- There is **no down migration**. Do not drop tables or “undo” 0015 in place.
- Restore only into a **fresh** database, verify it, then repoint `DATABASE_URL` after approval. Follow `docs/NIVA-BACKUP-RESTORE.md`.
- Never restore over production and never delete the prior database during the rollback window.
- If the app must run against the old database, redeploy the previous app image; the old schema remains compatible with the prior code (0015 is additive).
- If a forward fix is needed, add a new migration; never edit an applied checksum.

### Payments

- Set `PAYMENTS_LIVE=false` and redeploy/restart; online checkout returns to honest test mode, COD remains available.
- Disable the provider webhook/keys in the provider dashboard if signature or amount anomalies appear.
- Do not “fix” payment failures by forcing `paid`; reconcile with provider records and refund through the provider.

### Email

- Set `EMAIL_PROVIDER=disabled`; outstanding tokens remain valid until expiry but no new mail is sent.
- Rotate `RESEND_API_KEY` and `EMAIL_FROM` if compromised; invalidate live tokens with a controlled SQL update only under an approved incident procedure.

### Storage

- Do not make the bucket public to restore images.
- Keep the bucket/objects; fix credentials or roll back the app. Local files are not a production fallback once hosted.

### Secrets/CORS

- Rotate `JWT_SECRET` only with the session-invalidation consequence understood; keep the old value only for a short rollback window if reverting.
- Restore `ALLOWED_ORIGIN` to the exact prior origin and redeploy; verify Socket.IO as well as REST.

---

## 12. Known limitations

1. **No real provider verification.** Razorpay payment links, webhooks and refunds are implemented and locally signed/tested, but no real Razorpay account was used. Do not call payments “live-verified.”
2. **No real email delivery.** Resend is implemented; local tests use a file adapter. Real deliverability, domain verification and bounce handling are unverified.
3. **No real private bucket.** S3 is unit-tested; the private-bucket acceptance test has not run.
4. **No scheduled off-host backup or alert endpoint.** The utility and restore drill work, but RPO/RTO are not operational until an owner provisions a scheduler, persistent/off-host storage and alerts.
5. **No Docker verification in this pass.** The Docker client is present but the Linux engine is stopped with `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.` No image was built or run.
6. **No Render/Vercel deployment.** CORS, origin, TLS, CSP, Socket.IO and persistence in the real topology are unverified.
7. **Horizontal scaling is unsupported/untested.** In-memory rate limiters and Socket.IO rooms are single-instance; no Redis/shared store.
8. **Online checkout UI is single-vendor.** The backend creates per-vendor orders, but the frontend online path currently handles one vendor; COD remains multi-vendor.
9. **Payouts are manual records.** No bank/UPI transfer provider is integrated. An operator must transfer and mark paid.
10. **MFA is absent.** JWT in `localStorage`, CSP/expiry/revocation mitigate but do not eliminate token theft risk.
11. **Signup duplicate-email 409 is an enumeration signal.** Recovery endpoints are non-enumerating; email verification is the standard mitigation.
12. **PostGIS is absent locally.** The optional extension warning is expected; the haversine fallback is used.
13. **Lint warnings remain.** 123 warnings, 0 errors; mostly pre-existing unused imports/variables and React hook/style advisories. They were not mass-refactored because that would exceed the remediation scope.
14. **Uncommitted tree.** 166 short Git status entries (246 actual files before the new audit docs) remain; no commit/push/deploy occurred. A deployment must use a reviewed commit, not this dirty tree.
15. **No production load/performance test.** New indexes exist, but query plans, pool saturation, N+1 behavior and bundle performance under real traffic are unmeasured.
16. **Private-image signed URLs expire.** Outstanding links stop working; clients must re-request ownership-scoped links. This is intentional.
17. **Admin audit read UI may be limited.** Append-only audit data exists; a full operator-facing audit search may still be a follow-up.
18. **Paid-order cancellation is not auto-refunded.** Unpaid cancellation voids the ledger; a paid order must go through the admin/provider refund route. This is deliberate (no fake refund) but is an operational step.

### Final classification

| Classification | Items |
|---|---|
| **FIXED AND VERIFIED** | Additive migration/checksums, ledger/commission math and isolation, full/partial refund ledger, signed webhook/idempotency/amount checks, COD independence, email token lifecycle (local), magic-byte uploads, private-image access, backup utility + restore drill, build/lint/safety/backend/browser suites, migration verify, dependency audit, local reconciliation. |
| **IMPLEMENTED BUT NOT EXTERNALLY VERIFIED** | Razorpay payment/refund/webhook, Resend delivery, S3 private bucket, Render/Vercel topology, scheduled off-host backup/alerting, production browser console/CORS. |
| **BLOCKED BY OWNER ACTION** | Provider credentials/accounts, private bucket, deployment/push, scheduled backup infrastructure, alert endpoint, domain/TLS, approval for live payments, bank/payout provider. |
| **NOT FIXED** | MFA, shared rate-limit/session store for horizontal scale, Socket.IO Redis adapter, production load test, live payout transfers, real-provider acceptance, Docker verification in this environment. |

**Deployment sign-off:** **not verified.** The Docker Desktop Linux engine was unavailable, no image was built or run, no production database or hosting resource exists, and no real provider test was executed. The exact remaining sequence is in `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md` §7. Do not treat the local remediation evidence as a deployment result.

**Bottom line:** the implementable remediation is complete and has strong local regression evidence. NIVA may be considered for a controlled COD pilot only after the owner completes the deployment checklist, runs the Docker and fresh-database checks, and keeps `PAYMENTS_LIVE=false`. It is **not** yet a publicly launched paid marketplace until the external provider, email, storage, backup and deployment checks are actually executed and pass.
