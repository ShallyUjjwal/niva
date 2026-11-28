# NIVA — Production Readiness Remediation Checklist

**Date:** 2026-11-13
**Baseline:** `master` @ `718318b42e3b496ceef570b4eae7e85e07586d66`
**Working tree:** intentionally uncommitted; no commit, push, deployment, cloud resource or live payment was performed.
**Authoritative status:** `docs/NIVA-FINAL-PRODUCTION-READINESS.md`

## How to read this

| Classification | Meaning |
|---|---|
| **ALREADY RESOLVED** | A finding from the earlier audits was already fixed in the current tree and is covered by an existing test. |
| **FIXED AND VERIFIED** | Changed in this pass and exercised by a local/unit/integration test with the stated result. |
| **IMPLEMENTED, NOT EXTERNALLY VERIFIED** | Code exists and local tests pass, but the real provider, cloud resource or deployment has not been exercised. |
| **PARTIAL** | Some of the requirement is present; a named gap remains. |
| **UNRESOLVED** | Not implemented. |
| **BLOCKED BY OWNER ACTION** | Requires credentials, accounts, money, a deployment target or explicit approval. |
| **OWNER APPROVAL REQUIRED** | The code is ready, but executing it has an external or financial consequence. |

No classification below is based on a build succeeding. Every **FIXED AND VERIFIED** item names the test that exercised it.

---

## 1. Payment gateway

| Requirement | State | Evidence / remaining action |
|---|---|---|
| Provider-independent adapter | **FIXED AND VERIFIED** | `backend/src/services/payments/index.js` selects `razorpay` or disabled; `razorpay.js` is the only provider-specific module. |
| Payment initiation | **FIXED AND VERIFIED** | `POST /api/orders/:id/payment` creates one live attempt and a Razorpay payment link. Local tests cover the no-provider/test-mode path. |
| Status tracking | **FIXED AND VERIFIED** | `payments.status` supports `pending`, `requires_action`, `processing`, `paid`, `failed`, `cancelled`, `refunded`, `partially_refunded`; customer/vendor/admin read endpoint is scoped. |
| Server-side verification | **IMPLEMENTED, NOT EXTERNALLY VERIFIED** | `POST /api/orders/:id/payment/verify` fetches provider status and requires an exact amount/currency match. No real provider payment was made. |
| Webhook signature verification | **FIXED AND VERIFIED** | Raw-body HMAC-SHA256, constant-time comparison, invalid signature → 400. `payment-webhook` suite signs the exact bytes. |
| Idempotent webhook processing | **FIXED AND VERIFIED** | Unique `(provider, event_id)`; duplicate event returns `duplicate:true`; regression asserts one paid audit row. Fixed a duplicate-audit bug found by this test. |
| Duplicate payment prevention | **FIXED AND VERIFIED** | Order row lock + live-attempt lookup + unique idempotency key; repeated initiation returns the open attempt. |
| Pending/failed/cancelled/success states | **FIXED AND VERIFIED** | Order and payment states are updated only by verified provider events or explicit server verification. |
| Refund support and status | **FIXED AND VERIFIED (local)** | Admin refund route, provider adapter, full and partial refund regressions, payout voiding on full refund. Not exercised against Razorpay. |
| Order-payment reconciliation | **FIXED AND VERIFIED** | Admin reconciliation query/probe; local database reports 0 discrepancies across all 757 historical orders. |
| Secure references | **FIXED AND VERIFIED** | UUIDs, provider references only, no credentials or raw payloads in API responses; audit detail excludes secrets. |
| Audit logs | **FIXED AND VERIFIED** | Append-only `payment_audit_events`; duplicate paid audit removed. |
| COD independent | **FIXED AND VERIFIED** | `orders-api`, `commerce-finance`, security suite prove COD creation/completion/cancellation without a provider. |
| Never simulate a successful real payment | **FIXED AND VERIFIED** | `PAYMENTS_LIVE=false` writes `payment_status='test'`/`test_` ref; it never writes `paid`. Checkout UI states test mode. |
| Live payments disabled by default | **FIXED AND VERIFIED** | Startup refuses `PAYMENTS_LIVE=true` without `PAYMENT_PROVIDER=razorpay`, all three Razorpay keys and `APP_PUBLIC_URL`. |
| Real Razorpay test-mode charge + webhook | **BLOCKED BY OWNER ACTION** | Requires a real test account, test keys, a public webhook URL and owner approval. Do not mark verified until this is done. |
| Live payments | **OWNER APPROVAL REQUIRED** | Keep `PAYMENTS_LIVE=false` until the owner approves a test-mode acceptance run and then a controlled live rollout. |

**Known limitation:** the frontend online checkout currently supports a single-vendor cart; COD remains multi-vendor. This is a product/UX limitation, not a payment-integrity failure.

---

## 2. Vendor commission and settlement ledger

| Requirement | State | Evidence / remaining action |
|---|---|---|
| Configurable commission rates | **FIXED AND VERIFIED** | `vendors.commission_rate` (0–100, default 10%) plus admin-only `PATCH /api/admin/vendors/:slug/commission`; rate is snapshotted on each order. |
| Commission on the correct order amount | **FIXED AND VERIFIED** | Base is merchandise subtotal after discount; delivery and installation fees are excluded. `commerce-finance` asserts ₹123.40 commission on ₹1,234. |
| Vendor payable balance | **FIXED AND VERIFIED** | Ledger is gross sale credit minus commission debit; the original implementation double-deducted commission and was fixed. Test asserts sale + commission = payable. |
| Order-level financial records | **FIXED AND VERIFIED** | `order_financials` stores total, base, rate, commission, payable, payment/payout status, refunded amount. |
| Settlement history | **FIXED AND VERIFIED** | `vendor_payouts` + immutable `vendor_ledger_entries`, admin and vendor read APIs. |
| Refund/cancellation adjustments | **FIXED AND VERIFIED (local)** | Unpaid cancellation voids entries; full refund returns net to zero; partial then remaining refund reaches zero without double reversal. A paid cancellation requires the admin/provider refund path; it is not auto-refunded. |
| Payout status tracking | **FIXED AND VERIFIED** | `pending`, `payout_pending`, `paid`, `failed`, `cancelled`, `void`; operator transitions, failed/cancelled release reservations. |
| Immutable ledger | **FIXED AND VERIFIED** | Database trigger rejects update/delete; test attempts mutation and expects rejection. |
| Admin settlement interface | **FIXED AND VERIFIED** | `/api/admin/settlements`, reconciliation, payout create/transition, commission change, payment/refund list; admin UI wired. |
| Vendor earnings interface | **FIXED AND VERIFIED** | Vendor-scoped `/api/vendors/me/earnings` and `/payouts`; UI tab added. |
| Reconciliation reports | **FIXED AND VERIFIED** | `reconciliationReport()` and admin route; local probe returns `ok:true`, 0 discrepancies, 757 orders. |
| Database transactions | **FIXED AND VERIFIED** | Order + financials + ledger commit/rollback together; payout transitions lock rows. |
| Vendor isolation | **FIXED AND VERIFIED** | Every vendor-finance query derives vendor from `req.user.sub`; admin-only cross-vendor view. Vendor A cannot read B. |
| Actual bank transfer | **NOT IMPLEMENTED BY DESIGN** | Payouts are records only. Operator transfers externally and marks paid. No payout provider is integrated or authorized. |
| Live payout provider | **BLOCKED BY OWNER ACTION** | Needs provider selection, contract, credentials and approval. |
| Paid-order cancellation | **PARTIAL** | Cancellation of an unpaid order voids financials. A paid order must be refunded through the admin/provider refund path; there is no automatic money movement on cancel. |

**Bug found and fixed during this remediation:** the first ledger implementation credited `vendor_payable` and then debited commission, shorting every vendor by the commission. It now credits gross commission base, debits commission, and reverses the gross base on refunds. Regression tests cover full and partial refunds.

---

## 3. Email verification and account recovery

| Requirement | State | Evidence / remaining action |
|---|---|---|
| Verification email after registration | **IMPLEMENTED, NOT EXTERNALLY VERIFIED** | Signup creates a hashed token in the same transaction and sends a verification link through the adapter. Local file adapter test passes. |
| Secure, expiring tokens | **FIXED AND VERIFIED** | 32 random bytes, SHA-256 hash stored, single-use, TTL clamped to 7 days; no raw token in DB/logs. |
| Resend verification | **FIXED AND VERIFIED** | Authenticated, rate-limited endpoint; same response for verified/unverified accounts. |
| Forgot password | **FIXED AND VERIFIED** | Non-enumerating 202 response; token issued only for an existing account. |
| Reset with single-use token | **FIXED AND VERIFIED** | Transaction consumes token, updates bcrypt hash, increments `token_version`, invalidates outstanding tokens. |
| Password-change notification | **FIXED AND VERIFIED** | Sent after password change/reset; failure is best-effort and never rolls back the credential change. |
| Token invalidation after reset | **FIXED AND VERIFIED** | All live tokens and JWTs are invalidated; old token is rejected by `email-recovery` suite. |
| Auth rate limiting | **FIXED AND VERIFIED** | Signup/login/email-flow/verify limits; existing security suite checks profile limits and 429 behavior. |
| Non-enumerating recovery messages | **FIXED AND VERIFIED** | Forgot/resend responses do not distinguish existing accounts. **Residual:** signup still returns 409 for a duplicate email, a common but technically enumerating signal. |
| Provider adapter | **IMPLEMENTED, NOT EXTERNALLY VERIFIED** | Resend adapter with server-only key; `memory`/`file` test adapters are refused in production. |
| Real email delivery | **BLOCKED BY OWNER ACTION** | Requires `RESEND_API_KEY`, a verified `EMAIL_FROM` domain and a real inbox test. |
| Tokens/passwords never logged | **FIXED AND VERIFIED** | Provider logs only event/status; test outbox is file-only and contains tokens by design; no app log prints them. |

---

## 4. Database and backup reliability

| Requirement | State | Evidence / remaining action |
|---|---|---|
| Preserve 0001–0014 checksums | **FIXED AND VERIFIED** | `db:migrate:status` shows 15 applied, 0 drifted, 0 unknown; verify confirms matching checksums. |
| Additive migration only | **FIXED AND VERIFIED** | `0015_commerce_operations.sql` is additive; no existing table/column dropped. |
| Migration ordering | **FIXED AND VERIFIED** | Registry append; 0015 last; fresh disposable database applies all 15. |
| Foreign keys, indexes, triggers | **FIXED AND VERIFIED** | Local DB: 42 base tables, 71 FKs, 139 indexes, 36 triggers; expected-schema verify passes. |
| Transaction safety | **FIXED AND VERIFIED** | SQL migration transactional; order/finance mutations use explicit transactions. |
| Cascade deletion/data integrity | **FIXED AND VERIFIED** | Existing FKs preserved; new child tables reference users/orders/vendors with documented cascades/restrict; no customer data deleted. |
| Connection pooling/timeouts | **ALREADY RESOLVED** | `db.js` bounded pool, connect/idle/statement/query timeouts; pool env documented. |
| Database error handling | **ALREADY RESOLVED** | Central error handler maps constraints without leaking driver details; `/health` 503 on DB failure. |
| Backup utility | **FIXED AND VERIFIED** | `backend/scripts/backup-db.mjs` uses custom-format `pg_dump`, verifies with `pg_restore --list`, writes SHA-256 sidecar. |
| Scheduled backups | **BLOCKED BY OWNER ACTION** | No scheduler is provisioned. Use Render Cron/external scheduler with the documented command. |
| Retention policy | **FIXED AND VERIFIED** | Default never deletes; `--prune` removes only this tool's old `niva-*.dump(.json)` after `BACKUP_RETENTION_DAYS`. |
| Backup verification | **FIXED AND VERIFIED** | Fresh 2026-11-13 dump verified (555,531 bytes, SHA-256 `dd456769…a38c2d`). |
| Backup failure alerts | **IMPLEMENTED, NOT EXTERNALLY VERIFIED** | `OBSERVABILITY_WEBHOOK_URL` receives `backup.failed`/`backup.completed`; no endpoint configured. |
| Restore documentation | **FIXED AND VERIFIED** | `docs/NIVA-BACKUP-RESTORE.md`; restore drill into scratch DB passed. |
| RPO/RTO | **DOCUMENTED, NOT OPERATIONAL** | Targets: RPO ≤24 h, RTO ≤2 h. Only true once a scheduler, off-host storage and tested alerts exist. |
| No destructive operations | **VERIFIED** | No existing backup deleted, no production DB touched, local 0015 applied after verified backup. |

---

## 5. Cloud storage

| Requirement | State | Evidence / remaining action |
|---|---|---|
| Private bucket support | **ALREADY RESOLVED (adapter)** | S3-compatible adapter uses server-side Get/Put/Delete; no ACLs or public URLs. |
| Secure uploads | **ALREADY RESOLVED** | Memory upload, size cap, MIME allow-list, random server-generated keys. |
| File type/size validation | **ALREADY RESOLVED** | 5 MB cap and image MIME allow-list. |
| Image validation | **FIXED AND VERIFIED** | Magic-byte checks for JPEG/PNG/WebP in `middleware/upload.js`; applied to product/vendor/plant-admin/garden uploads. |
| Unique object keys | **ALREADY RESOLVED** | Random keys; client filenames never used. |
| Private image access | **FIXED AND VERIFIED** | Garden/gardenref require short-lived HMAC capability; `image-privacy` 34 checks pass. |
| Signed download URLs | **FIXED AND VERIFIED** | Owner-bound `exp/uid/sig` links; unsigned and other-user requests denied. |
| Delete operations | **ALREADY RESOLVED** | Adapter delete is idempotent; generation cleanup uses it. |
| Storage error handling | **ALREADY RESOLVED** | Generic 404/503 without provider details; no bucket names/keys in responses. |
| No public private-garden images | **FIXED AND VERIFIED** | Local privacy suite; S3 path not externally verified. |
| No storage keys in frontend | **VERIFIED** | S3 credentials only read server-side; `VITE_*` contains no storage secret. |
| Real private bucket test | **BLOCKED BY OWNER ACTION** | Requires bucket, least-privilege key and the upload/read/redeploy test in `docs/STORAGE.md`. |

---

## 6. Security review

| Check | State | Evidence / remaining action |
|---|---|---|
| JWT validation/revocation | **ALREADY RESOLVED + REGRESSED** | Algorithm pinned, expiry, `token_version`, logout-all; 12-check revocation suite and security suite. |
| Password hashing | **ALREADY RESOLVED** | bcrypt cost 10; dummy hash for unknown login to reduce timing signal. |
| Role-based access | **ALREADY RESOLVED + REGRESSED** | Role re-read from DB each request; admin/vendor guards; 113 admin-safety checks. |
| Vendor ownership / IDOR | **FIXED AND VERIFIED** | Vendor earnings derive owner from JWT; payment/order access checks customer/vendor/admin; commerce isolation tests. |
| Admin-only endpoints | **FIXED AND VERIFIED** | Settlements/payments/refunds/commission all behind `requireAuth, requireRole('admin')`. |
| SQL injection | **VERIFIED** | Parameterized queries throughout changed routes; no interpolated user input. |
| XSS | **ALREADY RESOLVED** | CSP `script-src 'self'`, `script-src-attr 'none'`, frame-ancestors none; React escaping. |
| CSRF | **NOT APPLICABLE / VERIFIED** | Bearer tokens, `credentials:false`, no cookie auth; mutating endpoints are not cookie-authenticated. |
| CORS | **ALREADY RESOLVED + REGRESSED** | Exact allow-list, wildcard/path rejection, production refuses empty. |
| CSP/security headers | **ALREADY RESOLVED + REGRESSED** | Helmet CSP/HSTS/nosniff/referrer; 70-check security suite. |
| Rate limiting | **PARTIAL** | Auth/upload/order/payment/webhook limits exist, but the store is in-memory and per instance. |
| Upload attacks | **FIXED AND VERIFIED** | Magic bytes + MIME + size + random key + no client path. |
| Request size limits | **VERIFIED** | JSON/body limits and raw webhook 256 KB cap. |
| Input validation | **FIXED AND VERIFIED** | UUID/amount/status/commission validations; order totals are server-computed. |
| Sensitive data exposure | **FIXED AND VERIFIED** | Payment JSON excludes provider payment id/credentials; audit/logs redact. |
| Error handling | **ALREADY RESOLVED** | Generic 500 with request id; no stack traces. |
| Secret management | **VERIFIED** | No real secrets tracked; `.env.example` only; release preflight scans. |
| Sensitive logging | **VERIFIED** | No tokens/passwords/Authorization/query strings in access logs. |
| MFA | **UNRESOLVED** | Not implemented; medium residual risk for admin/vendor accounts. |
| Token storage | **ACCEPTED RESIDUAL** | JWT remains in `localStorage`; CSP + short expiry + revocation mitigate but do not eliminate XSS theft. |
| CSP inline styles | **ACCEPTED RESIDUAL** | `style-src 'unsafe-inline'` required by existing UI; cannot execute script. |
| Signup enumeration | **PARTIAL** | Signup 409 reveals an existing email; recovery endpoints are non-enumerating. |
| DNS-rebinding SSRF | **PARTIAL** | Provider fetches use HTTPS and `redirect:'error'`; resolve-and-pin not added. |
| MFA / admin audit read UI | **UNRESOLVED / PARTIAL** | MFA absent; audit read may be limited to existing admin tooling. |

---

## 7. Frontend/backend integration, performance, monitoring

| Requirement | State | Evidence / remaining action |
|---|---|---|
| API URL resolution | **ALREADY RESOLVED + BROWSER TESTED** | `VITE_API_URL`, split-origin tests; Playwright 27 pass. |
| Image URL resolution | **ALREADY RESOLVED + BROWSER TESTED** | `assetUrl()` sends `/uploads` to API origin; image-privacy and responsive tests. |
| Private image URLs | **FIXED AND VERIFIED** | Signed links; browser privacy path in dedicated suite. |
| CORS/auth across origins | **PREPARED, NOT PRODUCTION-VERIFIED** | Local browser suite; real Vercel→Render origins not deployed. |
| Socket.IO connectivity | **ALREADY RESOLVED + TESTED** | 40-check realtime suite; single instance. |
| Refresh/SPA routing/error/loading | **BROWSER TESTED** | Auth refresh/logout, invalid token, responsive layouts, error states. |
| Mobile responsiveness | **BROWSER TESTED** | 1440/768/390 viewport cases pass. |
| Indexes/slow queries | **PARTIAL** | New 0015 indexes; no production query plan/load test. |
| N+1/large responses/pagination | **PARTIAL** | Existing limits/pagination; no broad performance benchmark. |
| Bundle size | **MEASURED, NOT OPTIMIZED** | Main bundle 436 KB / 115 KB gzip; route chunks split. |
| Socket.IO scaling | **UNRESOLVED** | No Redis adapter; rooms are process-local. |
| In-memory rate limiting | **UNRESOLVED** | Correct for one instance; limits multiply in a cluster. |
| Structured logging | **ALREADY RESOLVED** | JSON access logs with request id; no PII/secrets. |
| Error reporting | **PARTIAL** | `OBSERVABILITY_WEBHOOK_URL` + safe event payloads; no Sentry-class tracker configured. |
| Health checks | **ALREADY RESOLVED** | `/health` probes DB, 503 on failure; Docker/Render health path. |
| DB/payment/backup alerts | **IMPLEMENTED, NOT EXTERNALLY VERIFIED** | Webhook alert hook exists; no endpoint provisioned. |
| Security event logging | **FIXED AND VERIFIED** | Signature failures, amount mismatches, payment failures reported without payloads. |

---

## 8. Testing and deployment

| Requirement | State | Evidence / remaining action |
|---|---|---|
| Existing tests first | **DONE** | Full disposable suite run before and after changes. |
| Backend unit/API/DB/auth/payment/ledger/email/storage tests | **DONE** | 28 suites, 1,375 assertions, 0 failed. |
| Browser E2E | **DONE** | 27 passed, 1 intentional skip. |
| `npm run build` | **DONE** | 1,911 modules, exit 0. |
| `npm run lint` | **DONE** | 0 errors, 123 pre-existing warnings. |
| `npm run test:e2e-safety` | **DONE** | 8/8 pass. |
| Isolated DB suite | **DONE** | 28/28, dev DB unchanged. |
| Migration status/verify | **DONE** | 15 applied/0 pending/0 drifted; 21 pass/1 PostGIS warning/0 fail. |
| Backup/restore drill | **DONE** | Post-migration dump restored to scratch; 15 migrations, 42 tables, 757 orders. |
| Release dry run | **DONE** | Exit 0; 12 pass/2 expected warnings (uncommitted tree, production env deferred). |
| Dependency audit | **DONE** | `npm audit` and `--omit=dev`: 0 vulnerabilities. |
| Docker build/container | **BLOCKED BY ENVIRONMENT** | Docker CLI cannot reach the Desktop Linux engine; not run in this pass. Do not claim current image verified. |
| Render/Vercel deployment | **BLOCKED BY OWNER ACTION** | No resources, credentials or approval. |
| Real provider/email/bucket acceptance | **BLOCKED BY OWNER ACTION** | See sections 1, 3, 5. |
| Production acceptance journeys 13–15, 24–25 | **BLOCKED / NOT RUN** | Real payment, provider webhook, reconciliation on live provider, backend restart/redeploy persistence. |
| Commit/push | **OWNER APPROVAL REQUIRED** | Working tree remains uncommitted. |

---

## 9. Deployment configuration audit

| Item | State | Notes |
|---|---|---|
| `backend/Dockerfile` | **REVIEWED, NOT BUILT NOW** | Multi-stage, non-root, production deps, `/health`, CMD `node backend/src/index.js`. |
| `.dockerignore` / `backend/.dockerignore` | **VERIFIED** | Excludes `.env`, data, uploads, backups, tests, node_modules, dumps. |
| `render.yaml` | **REVIEWED** | Docker, health `/health`, auto-deploy off, internal DB, private S3, payments off, email disabled. |
| `frontend/vercel.json` | **VERIFIED** | SPA rewrite; security headers; no secrets. |
| Env templates | **VERIFIED** | `backend/.env.example` has payment/email/backup/observability/S3 vars; no real values. |
| Render startup/health | **REVIEWED** | Docker CMD; health check; graceful SIGTERM with 15 s force-exit. |
| DB SSL | **REVIEWED** | App pool TLS opt-in; internal Render no TLS; external migrations use `?sslmode=require`. |
| Production build | **VERIFIED LOCALLY** | `npm run build` pass; no production deployment. |

---

## 10. Owner action queue (ordered)

1. Review and commit/push the working tree on a release branch (no push performed).
2. Provision Render PostgreSQL and a private S3-compatible bucket; store credentials in a secret manager.
3. Apply `0015` to the external database with `?sslmode=require` after a verified backup; run `db:migrate:verify`.
4. Create the first admin with `backend/scripts/create-admin.mjs`; never store its password in Render.
5. Configure Render env and deploy the Docker image; verify `/health`, startup summary and SPA.
6. Configure Vercel `VITE_API_URL`; set exact `ALLOWED_ORIGIN`; verify CORS/Socket.IO.
7. Add a scheduled off-host backup job and a real `OBSERVABILITY_WEBHOOK_URL`; run one restore drill.
8. Configure Resend and complete a real verification/forgot/reset round trip.
9. Configure Razorpay test keys and a public webhook URL; run a test-mode payment, refund and reconciliation; keep `PAYMENTS_LIVE=false` until the owner signs off.
10. Deploy with `PAYMENTS_LIVE=false`; run the acceptance matrix; only then request approval for live payments.
11. Rotate any credentials used during testing; never commit them.
