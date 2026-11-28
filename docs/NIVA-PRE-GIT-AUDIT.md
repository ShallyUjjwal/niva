# NIVA — Pre-Git Repository Audit

**Date:** 2026-11-25  
**Branch / HEAD:** `master` / `718318b42e3b496ceef570b4eae7e85e07586d66`  
**Purpose:** first-push and Render-readiness review. No commit, push, deployment, production database change or destructive cleanup has been made.

> **Status: interim audit.** This document records the inspection performed before cleanup. The confirmed fixes, final test counts, deployment findings and 15-section release report are in [`NIVA-PRE-GIT-FINAL-REPORT.md`](./NIVA-PRE-GIT-FINAL-REPORT.md). The dead-code and HSTS items below are resolved there.

## 1. Executive summary

NIVA is a working monorepo with a React/Vite frontend, Express/PostgreSQL backend, migration ledger, marketplace tests and substantial deployment documentation. The current working tree is intentionally uncommitted and substantially larger than the last tracked commit.

**Current Git state**

| Metric | Value |
|---|---:|
| Tracked files | 108 |
| Status entries (`git status --porcelain`) | 166 |
| Actual status paths (`-uall`) | 360 |
| Modified | 86 |
| Untracked | 273 |
| Deleted | 1 |
| Known tracked deletion | `frontend/src/components/services/GardenerTracker.jsx` |

The large untracked set is mostly the implemented marketplace, migration ledger, tests, E2E suite and current documentation. It is not evidence of temporary-file pollution by itself. Generated and local-only content is separately listed below and must not be committed.

**Release status:** not yet safe to push as a clean release without the decisions and fixes in this report. The highest-priority issues are the untested Docker image, the deployment-topology mismatch, the real-provider acceptance gaps, and the delivery-quote defect found by inspection.

## 2. Untracked and generated material

### Intended source/documentation (retain and review before staging)

- `backend/src/`, `backend/scripts/`, `backend/test/`
- `database/migrations/0015…` through the migration runner and tests
- `database/seeds/demoAccounts.mjs`, `database/seeds/seed-more-plants.mjs`
- `frontend/src/` additions: legal, orders, services, community, garden history, waitlist, consent and API modules
- `frontend/test/`, `e2e/`, `.github/`, `scripts/`, `render.yaml`, `frontend/vercel.json`
- `docs/` and the historical root reports
- `productdocument/` (106 product/requirements documents; retain as project documentation unless the owner explicitly decides otherwise)
- `qa/` scripts/screenshots/logs: local audit evidence; the `.mjs` and `.png` files are already ignored, and logs match `*.log`. Do not commit.

### Local-only / generated (never commit)

| Item | Size/status | Ignore rule |
|---|---|---|
| `niva-worktree-backup-20261030-718318b.zip` | 6.9 MB archive | `*.zip`; local backup, do not delete automatically |
| `.backups/` | local DB dumps | `.backups/`; contains verified data, never delete/stage |
| `backend/.pgdata/` | embedded PostgreSQL data | `backend/.pgdata/` |
| `backend/uploads/` | local uploads, ~5 MB+ | `backend/uploads/`; user content |
| `frontend/dist/` | Vite build output | `dist` |
| `test-results/`, `e2e/report/`, `e2e/.tmp/` | Playwright artifacts | `test-results/`, `e2e/report/`, `e2e/.tmp/` |
| `.backend-dev.log`, `.logs/`, `backend/*.log` | local logs | `*.log` |
| `raw/` | old copy of app | `raw/`; contains its own `.env`/`node_modules` |
| `node_modules/` | dependencies | `node_modules` |
| `backend/.env` | real local secrets | `backend/.env`; do not read, print, stage or delete |

**No generated file is currently tracked/staged.** A root ZIP is ignored but should remain local until the owner confirms it is redundant; deleting it would be data loss.

## 3. Repository health and cleanup candidates

### Confirmed dead-code candidate

`backend/src/uploadStorage.js` is not imported by any backend source, test, script or documentation reference. It only creates an uploads directory. The storage adapter in `backend/src/storage/` is the active implementation. **Do not delete until the audit is complete**; if all references remain absent, remove it as a non-functional legacy helper and rerun the backend suite.

### No duplicate source/assets found

- No duplicate content hashes among `frontend/public` files.
- No duplicate content hashes among frontend/backend/database source files.
- Large catalog images are the three balcony images in `frontend/public/assets/` (about 0.8–1.1 MB each); they are referenced by the UI and are not duplicates.
- `frontend/src/assets/hero.png` and the logo SVGs are retained; no safe removal is justified without visual/product ownership review.

### Dependency review

`npm audit` currently reports **0 vulnerabilities** for the workspace, frontend and backend, including production-only audits. This does not prove the application is vulnerability-free.

Outdated packages exist, including `@aws-sdk/client-s3`, `@google/genai`, `@huggingface/inference`, `@playwright/test`, `@types/react`, `dotenv`, `express-rate-limit`, `lucide-react`, `oxlint`, `pg` and `vite` (exact list in the final report). No upgrade was applied blindly. `npm audit fix --force` was not used.

## 4. Security findings

### Existing controls verified by inspection

- JWT is HS256-pinned, expires, is validated against the current `users.token_version`, and the current role is re-read from the database on every authenticated request.
- Passwords use bcrypt; login uses a dummy hash for timing equalization.
- Public signup hard-codes the customer role; admin creation is an operator script.
- SQL queries are parameterized; dynamic SQL fragments observed are allow-listed column/where/order pieces, not raw request values.
- Helmet CSP, HSTS production policy, CORS allow-list validation, rate limiters, request IDs and safe error responses are present.
- Uploads use memory storage, size limits, MIME allow-list and magic-byte validation; private garden images require HMAC-signed links.
- `.env`, `.pgdata`, uploads, backups, `dist`, test results and the old `raw/` copy are ignored.

### Findings requiring action or decision

| Severity | Finding | Status |
|---|---|---|
| **High** | `POST /api/orders/quote` references undefined `byId`/`bySlug` in the optional delivery-society branch; a delivery quote with a society will throw instead of returning a price. | Confirmed by inspection; fix and regression test required. |
| **Medium** | Deployment configuration describes a single-origin Docker Render service, while the requested architecture is a Render Static Site (Vite) plus a separate Express Web Service and Render PostgreSQL. | Architectural decision; do not change without owner approval. |
| **Medium** | `backend/src/routes/uploads.routes.js` lets any authenticated user use the catalog-image upload endpoint, not only vendors/admins. | Abuse surface; assess before public launch. |
| **Medium** | HSTS documentation in `backend/.env.example` still says HSTS is off by default, while production code enables it unless `ENABLE_HSTS=false`. | Documentation/config mismatch; fix comment after audit. |
| **Low** | `backend/src/uploadStorage.js` is dead legacy code. | Remove only after reference recheck. |
| **Low** | Root historical reports and product documents contain stale status claims in places. | Retain but do not treat as current release evidence; review before publishing. |

### Not claimed

No real-provider payment, email, S3, Render or Vercel test has been run. `npm audit` green is not a guarantee of security.

## 5. Testing and build status

This report was created before the full test run. Results will be added in the final report with actual passed/failed/skipped/not-run counts. Planned checks:

- backend isolated suite (disposable database)
- frontend pure test
- Playwright E2E
- production build and lint
- production startup and `/health` against a disposable/local database
- migration status/verify
- npm audit full and production-only
- import/reference checks

## 6. Deployment readiness

The application has a Dockerfile and Render blueprint, but the blueprint is single-origin Docker. The requested deployment target is split Render Static Site + Express Web Service + Render PostgreSQL. This is a deployment-topology decision, not a safe incidental cleanup. No Render resource was provisioned.

Current Docker engine status remains unavailable from the earlier execution pass; no image or container result is claimed.

## 7. Safe cleanup plan

1. Reconfirm `backend/src/uploadStorage.js` has zero imports, tests, scripts and docs references.
2. Remove only that dead helper, if confirmed.
3. Fix the delivery-quote reference and add a focused regression test.
4. Correct the HSTS documentation mismatch.
5. Leave all migrations, seeds, tests, `.env.example`, user uploads, backups, logs, build output, root ZIP and product documents untouched.
6. Re-run reference checks, tests, build, audit and startup.
7. Produce the final 15-section report with actual results and remaining risks.

**No destructive change has been made at the time of this report.**
