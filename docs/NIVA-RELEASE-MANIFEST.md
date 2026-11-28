# NIVA — Clean Release Manifest

> **Historical snapshot (2026-11-13).** This manifest describes an earlier working tree and is retained as release evidence. It is **not** the current status: `backend/src/uploadStorage.js` has since been removed and the tree now reports 361 status paths (including the final report). Use [`NIVA-PRE-GIT-FINAL-REPORT.md`](./NIVA-PRE-GIT-FINAL-REPORT.md) for the current 2026-11-25 audit and results.

**Generated:** 2026-11-13
**Branch / HEAD inspected:** `master` / `718318b42e3b496ceef570b4eae7e85e07586d66`
**Status paths:** **166 short entries → 246 actual files** (86 modified, 159 untracked, 1 deleted) before this manifest and the deployment packet were added. The current `git status --porcelain -uall` total is **248** because those two new documents are untracked. They are not included in the 246-file category table; `git add docs` stages them.

This manifest is read-only evidence. **No branch, commit, push or deployment was created.**

## Verification summary

| Check | Result |
|---|---|
| `git diff --check` | **PASS**, no whitespace errors; only LF→CRLF notices |
| 0015 file checksum | `ab4ab321a4de1b2d3dd25f1f70ebc1ae9ad4afb4b338c8b7b5a8a1a088985a8a` |
| 0015 recorded checksum | same value in `schema_migrations`; 15 migrations applied locally |
| 0015 destructive data operations | none; only additive DDL, triggers and FK actions |
| Status-path artifact scan | no dumps, `.pgdata`, backups, uploads, `node_modules`, `dist`, reports, screenshots or logs |
| Secret-like scan | no real provider secrets found; matched files contain generated test values, placeholders or environment-variable expressions |
| Fresh database rehearsal | 0 applied → 15 applied/0 failed; 0 users/orders/payments; verify 21 pass/1 warning/0 fail |
| Docker | **blocked** — Docker Desktop Linux engine pipe is unavailable; not retried |

## Category counts

| Category | Files |
|---|---:|
| Release configuration and CI | 7 |
| Backend application | 65 |
| Frontend application | 75 |
| Database schema, migrations and seeds | 27 |
| Tests and browser E2E | 46 |
| Current documentation | 14 |
| Historical root reports — review, do not stage by default | 7 |
| Root repository files | 4 |
| Deleted | 1 |
| **Baseline total (166 short entries)** | **246** |
| New audit documents added after the scan (`NIVA-RELEASE-MANIFEST.md`, `NIVA-DEPLOYMENT-EXECUTION-PACKET.md`) | 2 |
| **Current status total (`git status --porcelain -uall`)** | **248** |

## Release configuration and CI (7)

| Status | Path |
|---|---|
| untracked | `.dockerignore` |
| untracked | `.github/workflows/ci.yml` |
| untracked | `backend/.dockerignore` |
| untracked | `backend/Dockerfile` |
| untracked | `frontend/vercel.json` |
| untracked | `render.yaml` |
| untracked | `scripts/niva-release.mjs` |

## Backend application (65)

| Status | Path |
|---|---|
| modified | `backend/.env.example` |
| modified | `backend/dev-db.mjs` |
| modified | `backend/e2e_test.sh` |
| modified | `backend/package-lock.json` |
| modified | `backend/package.json` |
| modified | `backend/README.md` |
| untracked | `backend/scripts/backup-db.mjs` |
| untracked | `backend/scripts/create-admin.mjs` |
| untracked | `backend/scripts/demo-accounts.mjs` |
| untracked | `backend/scripts/migrate-storage.mjs` |
| modified | `backend/src/app.js` |
| untracked | `backend/src/catalog/availability.js` |
| untracked | `backend/src/catalog/listingIdentity.js` |
| untracked | `backend/src/catalog/plantLifecycle.js` |
| modified | `backend/src/db.js` |
| untracked | `backend/src/env.js` |
| modified | `backend/src/index.js` |
| modified | `backend/src/middleware/auth.js` |
| untracked | `backend/src/middleware/rateLimit.js` |
| modified | `backend/src/middleware/upload.js` |
| untracked | `backend/src/orders/lifecycle.js` |
| untracked | `backend/src/pricing.js` |
| untracked | `backend/src/realtime.js` |
| modified | `backend/src/routes/account.routes.js` |
| modified | `backend/src/routes/admin.routes.js` |
| modified | `backend/src/routes/auth.routes.js` |
| modified | `backend/src/routes/categories.routes.js` |
| modified | `backend/src/routes/community.routes.js` |
| modified | `backend/src/routes/enquiries.routes.js` |
| modified | `backend/src/routes/garden.routes.js` |
| untracked | `backend/src/routes/lend.routes.js` |
| untracked | `backend/src/routes/locations.routes.js` |
| modified | `backend/src/routes/orders.routes.js` |
| untracked | `backend/src/routes/payments.routes.js` |
| modified | `backend/src/routes/plant-admin.routes.js` |
| modified | `backend/src/routes/plants.routes.js` |
| modified | `backend/src/routes/reviews.routes.js` |
| untracked | `backend/src/routes/services.routes.js` |
| untracked | `backend/src/routes/settlements.routes.js` |
| modified | `backend/src/routes/uploads.routes.js` |
| untracked | `backend/src/routes/vendor-finance.routes.js` |
| modified | `backend/src/routes/vendor-me.routes.js` |
| modified | `backend/src/routes/vendors.routes.js` |
| untracked | `backend/src/routes/waitlist.routes.js` |
| untracked | `backend/src/routes/webhooks.routes.js` |
| untracked | `backend/src/services/adminAudit.js` |
| untracked | `backend/src/services/email.js` |
| untracked | `backend/src/services/finance.js` |
| untracked | `backend/src/services/garden/GardenGenerationService.js` |
| untracked | `backend/src/services/garden/generationStore.js` |
| untracked | `backend/src/services/garden/HuggingFaceProvider.js` |
| untracked | `backend/src/services/garden/imageAccess.js` |
| untracked | `backend/src/services/garden/LeonardoProvider.js` |
| untracked | `backend/src/services/garden/promptBuilder.js` |
| untracked | `backend/src/services/observability.js` |
| untracked | `backend/src/services/payments/index.js` |
| untracked | `backend/src/services/payments/razorpay.js` |
| untracked | `backend/src/services/payments/service.js` |
| untracked | `backend/src/storage/errors.js` |
| untracked | `backend/src/storage/index.js` |
| untracked | `backend/src/storage/keys.js` |
| untracked | `backend/src/storage/localAdapter.js` |
| untracked | `backend/src/storage/s3Adapter.js` |
| untracked | `backend/src/uploadStorage.js` |
| modified | `backend/src/utils/resolvePlant.js` |

## Frontend application (75)

| Status | Path |
|---|---|
| modified | `frontend/package.json` |
| modified | `frontend/src/App.jsx` |
| modified | `frontend/src/components/admin/AdminShell.jsx` |
| modified | `frontend/src/components/admin/AdminView.jsx` |
| modified | `frontend/src/components/auth/AuthModal.jsx` |
| modified | `frontend/src/components/auth/MyOrdersView.jsx` |
| modified | `frontend/src/components/auth/ProfileModal.jsx` |
| modified | `frontend/src/components/checkout/CartDrawer.jsx` |
| modified | `frontend/src/components/checkout/CheckoutModal.jsx` |
| modified | `frontend/src/components/checkout/OrderSuccessModal.jsx` |
| untracked | `frontend/src/components/common/ConsentBanner.jsx` |
| modified | `frontend/src/components/common/Footer.jsx` |
| modified | `frontend/src/components/common/LocationModal.jsx` |
| modified | `frontend/src/components/common/Navbar.jsx` |
| modified | `frontend/src/components/common/Notification.jsx` |
| modified | `frontend/src/components/common/ScaleViewer.jsx` |
| untracked | `frontend/src/components/common/WaitlistCard.jsx` |
| modified | `frontend/src/components/community/CommunityView.jsx` |
| untracked | `frontend/src/components/community/LendBorrowExchange.jsx` |
| modified | `frontend/src/components/explore/ExploreView.jsx` |
| modified | `frontend/src/components/gardenBuilder/GardenBuilder.jsx` |
| modified | `frontend/src/components/home/InspoTeaser.jsx` |
| modified | `frontend/src/components/home/QuickDiscovery.jsx` |
| modified | `frontend/src/components/home/ServicesTeaser.jsx` |
| modified | `frontend/src/components/home/SocietyTeaser.jsx` |
| modified | `frontend/src/components/home/TrendingSection.jsx` |
| modified | `frontend/src/components/inspo/InspoDetailModal.jsx` |
| untracked | `frontend/src/components/legal/CookiePolicy.jsx` |
| untracked | `frontend/src/components/legal/LegalPage.jsx` |
| untracked | `frontend/src/components/legal/PrivacyPolicy.jsx` |
| untracked | `frontend/src/components/myGarden/GardenHistory.jsx` |
| modified | `frontend/src/components/myGarden/MyGardenDashboard.jsx` |
| untracked | `frontend/src/components/orders/OrderTrackingView.jsx` |
| modified | `frontend/src/components/services/BookingModal.jsx` |
| untracked | `frontend/src/components/services/BookingReview.jsx` |
| untracked | `frontend/src/components/services/BookingTrackingView.jsx` |
| untracked | `frontend/src/components/services/MyServiceBookings.jsx` |
| modified | `frontend/src/components/services/ServicesView.jsx` |
| modified | `frontend/src/components/shop/PlantDetailPage.jsx` |
| modified | `frontend/src/components/shop/ProductCard.jsx` |
| modified | `frontend/src/components/shop/ProductDetailModal.jsx` |
| modified | `frontend/src/components/shop/ShopView.jsx` |
| untracked | `frontend/src/components/vendor-portal/ServicesSection.jsx` |
| modified | `frontend/src/components/vendor-portal/VendorDashboard.jsx` |
| modified | `frontend/src/components/vendor-portal/VendorPortal.jsx` |
| modified | `frontend/src/components/vendor-portal/VendorShell.jsx` |
| untracked | `frontend/src/components/vendors/VendorOfferingCarousel.jsx` |
| untracked | `frontend/src/components/vendors/VendorReviews.jsx` |
| untracked | `frontend/src/components/vendors/VendorServiceBookingModal.jsx` |
| untracked | `frontend/src/components/vendors/VendorServiceCard.jsx` |
| modified | `frontend/src/components/vendors/VendorsListView.jsx` |
| modified | `frontend/src/components/vendors/VendorStorefront.jsx` |
| modified | `frontend/src/components/wishlist/WishlistDrawer.jsx` |
| modified | `frontend/src/context/GardenContext.jsx` |
| modified | `frontend/src/data/categories.js` |
| modified | `frontend/src/data/mockData.js` |
| modified | `frontend/src/data/vendors.js` |
| modified | `frontend/src/index.css` |
| modified | `frontend/src/lib/api.js` |
| untracked | `frontend/src/lib/availability.js` |
| untracked | `frontend/src/lib/bookingStages.js` |
| untracked | `frontend/src/lib/catalogResolve.js` |
| untracked | `frontend/src/lib/consent.js` |
| untracked | `frontend/src/lib/coverage.js` |
| modified | `frontend/src/lib/gardenAi.js` |
| untracked | `frontend/src/lib/gardenHistory.js` |
| untracked | `frontend/src/lib/lendSocket.js` |
| untracked | `frontend/src/lib/lookbooks.js` |
| untracked | `frontend/src/lib/orderStages.js` |
| modified | `frontend/src/lib/router.js` |
| untracked | `frontend/src/lib/serviceDate.js` |
| modified | `frontend/src/lib/vendorsApi.js` |
| untracked | `frontend/src/lib/vendorServicesApi.js` |
| modified | `frontend/src/routes.js` |
| modified | `frontend/vite.config.js` |

## Database schema, migrations and seeds (27)

| Status | Path |
|---|---|
| untracked | `database/migrations/0015_commerce_operations.sql` |
| untracked | `database/migrations/expected-schema.mjs` |
| untracked | `database/migrations/migrate-admin-safety.mjs` |
| untracked | `database/migrations/migrate-booking-events.mjs` |
| untracked | `database/migrations/migrate-garden-generations.mjs` |
| untracked | `database/migrations/migrate-garden-history.mjs` |
| modified | `database/migrations/migrate-installers.mjs` |
| untracked | `database/migrations/migrate-lend-borrow.mjs` |
| untracked | `database/migrations/migrate-nearby-vendor-counts.mjs` |
| untracked | `database/migrations/migrate-orders.mjs` |
| untracked | `database/migrations/migrate-payment-test-state.mjs` |
| untracked | `database/migrations/migrate-shop-categories.mjs` |
| untracked | `database/migrations/migrate-token-revocation.mjs` |
| untracked | `database/migrations/migrate-vendor-services.mjs` |
| untracked | `database/migrations/migrate-waitlist.mjs` |
| untracked | `database/migrations/registry.mjs` |
| untracked | `database/migrations/runner.mjs` |
| untracked | `database/migrations/runner.test.mjs` |
| modified | `database/README.md` |
| modified | `database/schema/apply-schema.mjs` |
| modified | `database/schema/schema.sql` |
| untracked | `database/seeds/demoAccounts.mjs` |
| modified | `database/seeds/legacy-supabase-seed.mjs` |
| modified | `database/seeds/seed-community.mjs` |
| untracked | `database/seeds/seed-more-plants.mjs` |
| modified | `database/seeds/seed-seeds-pots.mjs` |
| modified | `database/seeds/seed.mjs` |

## Tests and browser E2E (46)

| Status | Path |
|---|---|
| untracked | `backend/test/admin-audit.test.mjs` |
| untracked | `backend/test/admin-safety.test.mjs` |
| untracked | `backend/test/archive-nearby.test.mjs` |
| untracked | `backend/test/auth-security.test.mjs` |
| untracked | `backend/test/availability-mapping.test.mjs` |
| untracked | `backend/test/catalog-identity.test.mjs` |
| untracked | `backend/test/checkout-integrity.test.mjs` |
| untracked | `backend/test/commerce-finance.test.mjs` |
| untracked | `backend/test/demo-seed-guard.test.mjs` |
| untracked | `backend/test/demoCredentials.mjs` |
| untracked | `backend/test/email-recovery.test.mjs` |
| untracked | `backend/test/garden-history.test.mjs` |
| untracked | `backend/test/garden-service.test.mjs` |
| untracked | `backend/test/guest-api.test.mjs` |
| untracked | `backend/test/image-privacy.test.mjs` |
| untracked | `backend/test/isolation-guard.mjs` |
| untracked | `backend/test/jwt-config.test.mjs` |
| untracked | `backend/test/lend-api.test.mjs` |
| untracked | `backend/test/lend-socket.test.mjs` |
| untracked | `backend/test/leonardo-mock.mjs` |
| untracked | `backend/test/locations-api.test.mjs` |
| untracked | `backend/test/order-totals.test.mjs` |
| untracked | `backend/test/orders-api.test.mjs` |
| untracked | `backend/test/payment-webhook.test.mjs` |
| untracked | `backend/test/run-isolated.sh` |
| untracked | `backend/test/security-hardening.test.mjs` |
| untracked | `backend/test/services-api.test.mjs` |
| untracked | `backend/test/storage.test.mjs` |
| untracked | `backend/test/token-revocation.test.mjs` |
| untracked | `backend/test/tracking-api.test.mjs` |
| untracked | `backend/test/waitlist-api.test.mjs` |
| untracked | `e2e/global-teardown.mjs` |
| untracked | `e2e/lib/accounts.mjs` |
| untracked | `e2e/lib/db.mjs` |
| untracked | `e2e/lib/garden.mjs` |
| untracked | `e2e/playwright.config.mjs` |
| untracked | `e2e/README.md` |
| untracked | `e2e/safety/guards.test.mjs` |
| untracked | `e2e/start-api.mjs` |
| untracked | `e2e/tests/auth.spec.mjs` |
| untracked | `e2e/tests/cross-user.spec.mjs` |
| untracked | `e2e/tests/failure.spec.mjs` |
| untracked | `e2e/tests/garden-history.spec.mjs` |
| untracked | `e2e/tests/live-provider.spec.mjs` |
| untracked | `e2e/tests/regression.spec.mjs` |
| untracked | `e2e/tests/responsive.spec.mjs` |

## Current documentation (14)

| Status | Path |
|---|---|
| untracked | `docs/NIVA-BACKUP-RESTORE.md` |
| untracked | `docs/NIVA-COMPLETION-AUDIT.md` |
| untracked | `docs/NIVA-DATABASE-DEPLOYMENT.md` |
| untracked | `docs/NIVA-DEPLOYMENT-GUIDE.md` |
| untracked | `docs/NIVA-DEPLOYMENT-HANDOFF.md` |
| untracked | `docs/NIVA-FINAL-PRODUCTION-READINESS.md` |
| untracked | `docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md` |
| untracked | `docs/NIVA-PRODUCTION-READINESS.md` |
| untracked | `docs/NIVA-REMEDIATION-CHECKLIST.md` |
| untracked | `docs/NIVA-RENDER-DEPLOYMENT.md` |
| untracked | `docs/NIVA-ROLLBACK-GUIDE.md` |
| untracked | `docs/NIVA-SECURITY-AUDIT.md` |
| untracked | `docs/NIVA-VERCEL-DEPLOYMENT.md` |
| untracked | `docs/STORAGE.md` |

## Historical root reports — review, do not stage by default (7)

| Status | Path |
|---|---|
| untracked | `DEPLOYMENT-RUNBOOK.md` |
| untracked | `LAUNCH-READINESS.md` |
| untracked | `NIVA-CREDENTIAL-ROTATION-PLAN.md` |
| untracked | `NIVA-DEV-DATABASE-REMEDIATION-PLAN.md` |
| untracked | `NIVA-PHASE-STATUS-MATRIX.md` |
| untracked | `NIVA-PROJECT-COMPLETION-REPORT.md` |
| untracked | `PRIVACY-READINESS.md` |

## Root repository files (4)

| Status | Path |
|---|---|
| modified | `.gitignore` |
| modified | `package-lock.json` |
| modified | `package.json` |
| modified | `README.md` |

## Deleted (1)

| Status | Path |
|---|---|
| deleted | `frontend/src/components/services/GardenerTracker.jsx` |

## Security and artifact review notes

- No real `.env`, dump, `.pgdata`, backup, upload, generated frontend build or `node_modules` path appears in the status list.
- `backend/.env.example` is the only backend environment template; it contains names and blank/placeholder examples, not credentials.
- The secret-like assignment scan flagged test-generated values in `backend/test/run-isolated.sh`, `backend/test/storage.test.mjs`, `backend/test/jwt-config.test.mjs`, `e2e/start-api.mjs`, and documentation examples. These are throwaway values or environment expressions, not production credentials.
- Root reports (`LAUNCH-READINESS.md`, `NIVA-*.md`, `DEPLOYMENT-RUNBOOK.md`, etc.) are historical and may contain stale claims. Review them before staging; do not include them automatically.
- `frontend/src/components/services/GardenerTracker.jsx` is the only intentional deletion; no tracked references remain.
- `.backups/` contains local verified dumps and is ignored. Never stage it.

## Staging plan — run only after owner approval

Do not use `git add -A` or `git add .`. Suggested branch and explicit staging:

```bash
git switch -c release/production-readiness-20261113

# Application, schema, tests and current docs
git add backend/src backend/package.json backend/package-lock.json backend/.env.example backend/README.md
git add backend/dev-db.mjs backend/e2e_test.sh backend/scripts backend/Dockerfile backend/.dockerignore
git add database
git add frontend/src frontend/package.json frontend/vite.config.js frontend/vercel.json
git add backend/test e2e
git add docs README.md .gitignore package.json package-lock.json
git add .github render.yaml .dockerignore scripts/niva-release.mjs

# Stage the intentional deletion explicitly
git add frontend/src/components/services/GardenerTracker.jsx

# Review; historical root reports are deliberately omitted
git status --short
git diff --cached --name-only
git diff --cached --check
```

Required pre-commit guard:

```bash
git diff --cached --name-only | grep -Ei '(^|/).env($|.)|node_modules|.pgdata|.dump$|.backups|frontend/dist|backend/uploads|test-results|e2e/report' \
  && { echo 'STOP: forbidden path staged'; exit 1; } || echo 'No forbidden paths staged'
```

Proposed commit message (not executed): `chore: prepare NIVA production readiness release`.

## Docker blocker

```text
docker version → client 28.0.4 present; server connect fails:
open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
```

No image size, container health, auth, COD, logout or shutdown result is claimed. Start Docker Desktop and rerun the Docker acceptance block in `docs/NIVA-DEPLOYMENT-EXECUTION-PACKET.md`.
