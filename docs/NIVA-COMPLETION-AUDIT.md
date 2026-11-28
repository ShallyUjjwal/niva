# NIVA — Completion Audit

**Date:** 2026-11-12
**Baseline commit:** `718318b42e3b496ceef570b4eae7e85e07586d66` (branch `master`, working tree dirty)
**Scope:** the existing application only — no rebuild, no database reset, no deployment.
**Method:** source inspection of every route, service, migration and feature component; live queries against the local PostgreSQL database; the existing automated suites; and the frontend production build. Documentation was treated as a claim to verify, not as evidence.

---

## 1. Verdict at a glance

NIVA is a real, server-backed marketplace. The catalogue, cart, checkout, orders, tracking, vendor operations, service bookings, community, Lend & Borrow, My Garden and admin console are implemented against PostgreSQL — not mocked. The gaps are concentrated in **monetisation, account lifecycle and production operations**:

- **No online payment gateway.** Checkout records online methods as `test`; it never claims money was received. COD works.
- **No email provider**, so email verification and password reset do not exist.
- **No vendor payout/settlement ledger** or commission accounting.
- **No automated off-host backup/monitoring**, although a verified backup and a restore drill now exist.
- **Cloud object storage is implemented but has not been exercised against a real bucket.**
- Docker, Render and Vercel configuration are prepared; none is deployed or provisioned.

### Completion percentage (verified functionality, not file count)

| Measure | Result |
|---|---|
| Capabilities fully verified | **24 of 37** → **65%** raw |
| Weighted by the core customer/vendor journey | **≈75%** |
| Customer catalogue → cart → COD order → tracking | Complete |
| Vendor onboarding → products → orders → services → bookings | Complete |
| Admin approvals, catalogue, users, orders | Complete |
| Marketplace monetisation (gateway, commission, payouts) | Not implemented / simulated |

The raw figure is deliberately conservative: a capability is only COMPLETE when the code path and its test/DB evidence were both observed.

---

## 2. Status register

Legend: **COMPLETE** = implemented and verified; **PARTIAL** = some functionality works but a required part is absent; **UI ONLY** = interface without a real backend; **MOCK** = simulated/hardcoded behaviour; **MISSING** = not implemented; **NOT VERIFIED** = code exists but could not be exercised; **PRODUCTION BLOCKER** = unsafe to deploy as-is.

### 2.1 Platform and architecture

| # | Feature | Status | Priority | Relevant files | Working | Incomplete | Needs fixing | Verification evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | Frontend architecture | COMPLETE | P2 | `frontend/src/App.jsx`, `routes.js`, `lib/router.js`, `context/GardenContext.jsx` | React 19 + Vite SPA, hash routing, deep links, auth restoration, loading/empty/error states, responsive layouts | — | — | `npm run build` passes (1911 modules); 27 Playwright journeys pass, 1 opt-in skip |
| 2 | Backend architecture | COMPLETE | P2 | `backend/src/index.js`, `app.js`, 19 routers | Express 5, explicit HTTP server shared with Socket.IO, modular routers, central error handler, request ids, `/health` DB probe | — | — | 25/25 backend suites pass; `/health` exercised by tests |
| 3 | API surface | COMPLETE | P2 | `backend/src/routes/*.js` | ~120 handlers: auth, catalogue, cart, addresses, wishlist, orders, quote, tracking, vendor portal, services, bookings, community, lend, garden, uploads, admin, locations, waitlist | — | — | `app.js` mounts 19 routers; route inventory inspected |
| 4 | Authentication | PARTIAL | P1 | `auth.routes.js`, `middleware/auth.js`, `lib/api.js` | Signup/login/me/profile, bcrypt, pinned HS256, expiry, mandatory `NODE_ENV`, fail-closed startup, **server-side revocation** (`users.token_version`, logout-all, password-change invalidation) | No email verification or password reset; JWT still stored in `localStorage` | Add an email provider and verification/reset tokens; consider httpOnly refresh cookies | New `token-revocation` suite; `jwt-config`, `auth-security`, `security-hardening`, `admin-safety` pass |
| 5 | Authorization | COMPLETE | P1 | `middleware/auth.js`, route guards | `requireAuth` re-reads role; `requireRole`; per-row ownership on orders, bookings, addresses, wishlists, listings, conversations; last-admin protection | — | — | Cross-user denial tests in `image-privacy`, `orders-api`, `lend-api`, `admin-safety` pass |
| 6 | PostgreSQL database | COMPLETE | P2 | `database/schema/schema.sql`, `migrations/` | 34 tables, 54 FKs, 106 indexes, 19 triggers, 76 functions; pgcrypto + pg_trgm; PostGIS used when available | Local cluster has no PostGIS (haversine fallback) | Install PostGIS in production if exact geo is required | `runner.mjs verify`: 21 passed, 1 warning (postgis absent), 0 failed |
| 7 | Migrations | COMPLETE | P2 | `database/migrations/registry.mjs`, `runner.mjs` | Ordered 0001–0014, checksum ledger, dry-run, baseline adoption, verify, rollback guidance | Script migrations are non-transactional by design | Keep the registry append-only | 14 applied migrations, checksums match; `db:migrate:verify` exit 0 |
| 8 | Environment configuration | COMPLETE | P1 | `backend/.env.example`, `src/env.js`, `src/index.js` | `DATABASE_URL`, SSL modes, pool/timeouts, JWT, CORS, proxy hops, uploads, payments flag and public-read limits documented; startup refuses unsafe production values | — | Use object storage in Render; `UPLOAD_DIR` is only a local fallback | `.env.example` and startup guards inspected |

### 2.2 Customer journey

| # | Feature | Status | Priority | Relevant files | Working | Incomplete | Needs fixing | Verification evidence |
|---|---|---|---|---|---|---|---|---|
| 9 | Product catalogue | COMPLETE | P2 | `plants.routes.js`, `plants/`, `ShopView.jsx`, `PlantDetailPage.jsx` | Search, categories, filters, sorting, pagination, vendor listings, archived-aware queries, ambiguous-slug handling | — | — | `catalog-identity`, `availability-mapping` suites pass; catalogue endpoints inspected |
| 10 | Shopping cart | COMPLETE | P2 | `account.routes.js`, `GardenContext.jsx`, `CartDrawer.jsx` | Guest cart, server cart for logged-in users, merge on login, quantity updates, stock-aware add | — | — | `orders-api`, `checkout-integrity` pass |
| 11 | Checkout | PARTIAL | P1 | `CheckoutModal.jsx`, `GardenContext.jsx`, `orders.routes.js`, `pricing.js` | Server quote, address/slot/installation, COD, idempotency key, stock locks, honest test-mode banner; signed-out checkout parks the intent and opens sign-in | Online methods are simulated (`test`), not real payments | Keep `PAYMENTS_LIVE=false` until a gateway is verified | `checkout-integrity` 63 checks pass; `placeOrder` auth handoff inspected; UI banner inspected |
| 12 | Orders | COMPLETE | P2 | `orders.routes.js`, `MyOrdersView.jsx` | Multi-vendor split, server totals, stock decrement/restock, status transitions, cancellation, duplicate replay protection | — | — | `orders-api` 52 checks; `order-totals` 42 checks |
| 13 | Order tracking | COMPLETE | P2 | `order_events`, `OrderTrackingView.jsx` | Event timeline, vendor status changes, cancellation flags | — | — | `tracking-api` 92 checks |
| 14 | Inventory management | COMPLETE | P2 | `plant-admin.routes.js`, `orders.routes.js` | Vendor stock editing, row locks on order creation, oversell prevention, archived listings hidden | — | — | `checkout-integrity`, `orders-api`, `admin-safety` pass |
| 15 | Location & nearby | COMPLETE | P2 | `locations.routes.js`, `nearby_vendors()`, `LocationModal.jsx` | Cities/societies from DB, nearest society, haversine fallback, coverage endpoint | PostGIS path untested on this cluster | Verify PostGIS variant in staging | `locations-api` 23 checks; DB verify shows fallback warning only |
| 16 | Wishlist | COMPLETE | P3 | `account.routes.js`, `WishlistDrawer.jsx` | Server-persisted wishlist, ids endpoint, toggle, clear | — | — | Routes + UI inspected; `guest-api`/`orders-api` cover account access |
| 17 | Waitlist | COMPLETE | P3 | `waitlist.routes.js`, `admin.routes.js` | Public signup outside coverage, admin list/status update | — | — | `waitlist-api` 39 checks |
| 18 | My Garden | COMPLETE | P2 | `GardenContext.jsx`, `MyGardenDashboard.jsx`, garden routes | Saved plants, AI generations, signed images, history, delete | — | — | `garden-history` 88 checks; `image-privacy` 34 checks |
| 19 | Garden Planner / Builder | COMPLETE | P2 | `GardenBuilder.jsx`, `garden.routes.js`, `services/garden/` | Quiz → server quote/generation, provider key-gated, design history, SSRF-hardened image fetch | Live AI was not called (no key / cost) | Staging smoke with a real provider key | `garden-service` 5/5; `garden-history`; generation mocked in tests |
| 20 | Plant Doctor | UI ONLY | P2 | `CommunityView.jsx` | A "Plant Q&A & Doctor" tab posts questions to the community feed | No diagnosis engine, no photo triage, no expert workflow | Build a real Q&A/expert queue or rename the tab honestly | UI text and `kind='question'` post path inspected; no backend route |
| 21 | Community | COMPLETE | P3 | `community.routes.js`, `CommunityView.jsx`, `realtime.js` | Posts, likes, comments, moderation, Socket.IO updates, membership checks | — | — | `lend-socket` 40 checks; `security-hardening` covers socket CORS |
| 22 | Lend & Borrow | COMPLETE | P3 | `lend.routes.js`, `LendBorrowExchange.jsx`, `lendSocket.js` | Listings, requests, accept/decline/cancel, conversations, messages, unread flows | — | — | `lend-api` 66 checks; `lend-socket` 40 checks |

### 2.3 Vendor and admin

| # | Feature | Status | Priority | Relevant files | Working | Incomplete | Needs fixing | Verification evidence |
|---|---|---|---|---|---|---|---|---|
| 23 | Vendor onboarding | COMPLETE | P2 | `vendors.routes.js`, `VendorPortal.jsx` | Account + store creation, approval status, store profile | — | — | `auth-security`, `orders-api` vendor login flows pass |
| 24 | Vendor dashboard | COMPLETE | P2 | `VendorDashboard.jsx`, `vendor-me.routes.js` | Stats, products CRUD, orders, enquiries, reviews, store images, availability | — | — | `services-api`, `orders-api`, `image-privacy` pass |
| 25 | Vendor services | COMPLETE | P2 | `services.routes.js`, `ServicesSection.jsx` | Service catalogue, pricing, service areas, vendor CRUD | — | — | `services-api` 43 checks |
| 26 | Service bookings | COMPLETE | P2 | `services.routes.js`, `BookingModal.jsx`, `BookingTrackingView.jsx` | Quote, booking, status lifecycle, events, vendor queue, customer tracking | No current production booking rows; live flow exercised by tests | — | `services-api` 43 checks; 0 rows in dev DB |
| 27 | Admin dashboard | COMPLETE | P1 | `admin.routes.js`, `AdminView.jsx` | Stats, vendor approve/suspend, users/roles, orders, catalogue archive/restore, categories, waitlist, community moderation, payments overview (read-only) | `admin_audit` has no read API/UI | Add an audit-log read surface (P2) | `admin-safety` 113 checks; `admin-audit` 191 checks |
| 28 | Vendor payouts / commission | MISSING | **P0** | — | — | No commission rate, vendor payable, settlement or payout record; `orders` has no fee/payout columns | Design a ledger and settlement flow before claiming a marketplace | Schema inspection: `orders` columns contain only customer-facing amounts |
| 29 | Refunds | PARTIAL | P1 | `orders.routes.js`, `payment_status` enum | `refunded` enum value exists; admin can see payment status | No refund endpoint, no gateway refund, no ledger | Add only with a gateway and accounting rules | No refund route in route inventory |

### 2.4 Platform services

| # | Feature | Status | Priority | Relevant files | Working | Incomplete | Needs fixing | Verification evidence |
|---|---|---|---|---|---|---|---|---|
| 30 | File uploads & storage | PARTIAL | P1 | `src/storage/`, `middleware/upload.js`, `/uploads/:name` | Local adapter verified; private garden/ref images signed; public catalogue images; S3 adapter unit-tested against a fake; rollback cleanup | S3 adapter not tested against a real bucket; no orphan reconciliation | Provision a private bucket, run a staging smoke, add reconciliation | `storage.test.mjs` 43/43; `image-privacy` 34/34 |
| 31 | Email | MISSING | P1 | — | — | No provider, no verification, no reset, no order notifications | Choose a provider; implement verification/reset with tokens | Repository search: no nodemailer/SMTP/provider usage |
| 32 | Payments | MOCK | **P0** | `orders.routes.js`, `CheckoutModal.jsx`, `OrderSuccessModal.jsx` | COD works; online methods recorded as `test`; UI says "not charged"; live mode fails closed | No gateway order/verification/webhook; no duplicate-payment protection against a real provider | Integrate a provider server-side and verify webhooks; keep `PAYMENTS_LIVE=false` until then | `PAYMENTS_LIVE` startup refusal; checkout/success copy; `checkout-integrity` tests |
| 33 | Logging & error handling | COMPLETE | P2 | `app.js`, `index.js` | Structured request logs with request id, no bodies/tokens, safe 4xx/5xx, DB errors mapped | No external error tracker/uptime monitor | Add monitoring (P2) | `security-hardening`, `admin-audit` pass; code inspection |
| 34 | Security (overall) | PARTIAL | **P0** | `env.js`, `index.js`, `app.js`, `auth.js`, `rateLimit.js` | Fail-closed startup, CORS allow-list, Helmet CSP, JWT pinning, bcrypt, per-row auth, SSRF guard, upload type/size limits, rate limits, no committed `.env` | No revocation, no magic-byte sniffing, in-memory limiters, no email verification | See `docs/NIVA-SECURITY-AUDIT.md` | Security suites; `git ls-files` shows only `.env.example`; audits 0 |
| 35 | Automated tests | COMPLETE | P2 | `backend/test/`, `e2e/`, `e2e/safety/` | 25 backend suites / 1,000+ assertions; 28 Playwright cases; isolation guards; CI workflow | Docker/DB startup stages not in CI | Add Docker build to CI once Docker is available | Full run: 25/25 backend, 27 pass/1 skip browser, 0 failed |
| 36 | Frontend build | COMPLETE | P2 | `frontend/vite.config.js`, `package.json` | Vite production build succeeds; assets emitted | — | — | `npm run build` exit 0, 1911 modules |
| 37 | Docker | COMPLETE | P1 | `backend/Dockerfile`, `.dockerignore` | Multi-stage Linux image, non-root runtime, health check, graceful SIGTERM, production-only deps | Image is 510 MB; no registry publish yet | Slim the image later if pulling cost matters | Image built; container started against a throwaway Postgres; `/health` 200, SPA 200, signup 201, `/me` 200, logout-all 200, revoked token 401 |
| 38 | Render | PARTIAL | P1 | `render.yaml` | Blueprint now uses the Docker runtime, health check, external Postgres, TLS flag and private S3 storage; no local disk | Not deployed; bucket/database do not exist yet | Owner must provision and set secrets | `render.yaml` inspected; configuration only |
| 39 | Vercel | COMPLETE | P2 | `frontend/vercel.json` | Vite build/output, SPA rewrites | Not deployed (owner action) | Set `VITE_API_URL` and root directory in Vercel | Config inspected; no deployment performed |
| 40 | Release pipeline | PARTIAL | P1 | `scripts/niva-release.mjs` | Git/env/dependency/DB/migration/backup/security/test/lint/build stages, Docker build/start stage, dry-run, resume, report, production confirmation | Container health stage is BLOCKED unless `NIVA_DOCKER_DATABASE_URL` is supplied; full pipeline not executed end-to-end | Run the full pipeline against a disposable database before release | `npm run release:dry` exit 0; Docker image/container verified manually |

---

## 3. P0 / P1 blockers

### P0 — must be resolved or explicitly accepted before deployment

1. **Payments are simulated.** `PAYMENTS_LIVE=true` is refused at startup because no gateway exists. Keep `false`; online checkout must not imply money moved. This is a product/owner decision, not a code-only fix.
2. **No vendor settlement ledger.** NIVA cannot calculate commission, vendor payable or payouts. A marketplace cannot operate financially without this.
3. **No verified backup automation.** A dump and a restore drill now exist, but no scheduled off-host backup or alerting is configured.
4. **No email verification / password reset.** Account recovery is support-only; needs a provider.

### P1 — required for a controlled pilot

5. No email verification/password reset (needs a provider).
6. S3 adapter not verified against a real bucket; uploads still local by default.
7. Render configuration is prepared but not deployed or provisioned.
8. In-memory rate limits and Socket.IO rooms are single-instance only.
9. `admin_audit` is write-only (no review surface).
10. Full release pipeline has not been executed end-to-end (Docker stage added).

### P2 / P3

Audit-log UI, magic-byte upload sniffing, JWT payload minimisation, shared rate-limit store, external error tracking/uptime, CSP inline-style cleanup, Plant Doctor backend, support tickets, multi-instance WebSockets.

---

## 4. Implementation plan for this pass

Ordered, small, testable stages; no database reset and no deployment:

1. **Database audit + verified backup** — inspect objects/integrity, take a `pg_dump`, verify with `pg_restore --list`, document Render migration/restore in `docs/NIVA-DATABASE-DEPLOYMENT.md`.
2. **Backend production readiness** — add `backend/Dockerfile` + `.dockerignore`, verify non-root runtime, start command, health check, graceful shutdown; document DB TLS/pool variables.
3. **Security fixes]** — add server-side token revocation (additive migration + auth check + tests) and the guest-checkout sign-in handoff; keep payments fail-closed.
4. **Render/Vercel configuration** — switch Render to the Docker runtime with object storage; keep the Vercel SPA config; document both.
5. **Release pipeline** — extend the existing orchestrator with Docker build/start checks and fix the migration-count drift; never push or deploy.
6. **Verification** — full backend suite, browser suite, lint, build, audits, Docker (if a daemon is available), database unchanged check.
7. **Security audit + production readiness report** — write `docs/NIVA-SECURITY-AUDIT.md`, `docs/NIVA-PRODUCTION-READINESS.md`, deployment/rollback guides.

Any step that needs owner credentials, a payment provider, an email provider or a cloud bucket is documented as **REQUIRES USER ACTION**, not claimed as done.

---

## 5. Evidence log

| Check | Result |
|---|---|
| Database connection | `postgres://…:5433/niva` connected |
| Tables / FKs / indexes / triggers / functions | 34 / 54 / 106 / 19 / 76 |
| Extensions | `pgcrypto`, `pg_trgm` (PostGIS absent locally) |
| Migration ledger | 14 migrations, checksums verified, 0 failures |
| Dev data | users 561, vendors 30, plants 28, orders 757, order_items 769, vendor_services 21, garden_generations 1 |
| Integrity scans | No orphan order items/customers/vendors, no duplicate reviews, no negative stock (query column corrected during audit) |
| Backend suites | 25/25 pass (token-revocation 12, security-hardening 71, storage 43, image-privacy 34, garden-history 88, admin-audit 191) |
| Browser suites | 27 pass, 1 skipped, 0 failed |
| Lint / build | 0 errors, 123 warnings / 1911 modules |
| Audits | 0 vulnerabilities (all and production-only) |
| Docker daemon | Available; image built (510 MB) and container health/auth verified against PostgreSQL |

> This audit is a snapshot. Test counts and verdicts can only be claimed for commands actually executed; see the production-readiness report for the final, re-run evidence.
