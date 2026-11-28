# NIVA browser E2E (Playwright)

Real Chromium tests against the real React app and the real Express API.

## What runs

`npm run test:browser` starts, and tears down, its own stack:

| Piece | Value |
| --- | --- |
| Frontend | Vite on `http://127.0.0.1:4310` (API proxied to the test backend) |
| Backend | Express on `http://127.0.0.1:4311` |
| Database | disposable `niva_e2e` on the local cluster (port 5433) |
| Garden AI | deterministic in-process mock (`GARDEN_AI_MOCK=true`, non-production only) |

Provisioning reuses the project's own migrations and seeds. The development
database is only ever read to snapshot table counts before/after; the teardown
fails the run if any count changes. `niva_e2e` is dropped at the end.

## Database safety

Every destructive helper (`drop database`, `create database`,
`pg_terminate_backend`) calls `validateTestDbUrl()` first (`lib/db.mjs`). The
guard refuses, before opening a connection:

- `NODE_ENV=production`
- any non-loopback host (a hosted/staging database)
- any port except the local embedded cluster's `5433` (including 5432)
- the development database name `niva`, or any name other than `niva_e2e`
- malformed or non-postgres URLs

`npm run test:e2e-safety` runs those guard tests with `node --test`; they need
no database and deliberately feed the guard wrong configurations.

## Commands

```bash
npx playwright install chromium     # once per machine
npm run test:browser                # full suite
npm run test:browser:report         # open the HTML report
npm run test:e2e-safety             # database-guard unit tests
npx playwright test --config e2e/playwright.config.mjs auth
```

Reports: `e2e/report/html` (HTML), `e2e/report/results.json` (machine readable).
Failures keep a screenshot, a trace and a video under `test-results/`.

## Live provider (opt-in, spends quota)

```bash
E2E_LIVE_AI=true npx playwright test --config e2e/playwright.config.mjs live-provider
```

Set the provider credentials in the environment used by `start-api.mjs` (never
in the repo). Routine runs never call a provider and never read a real key.

## Generated image privacy

Generated garden designs are not public static files. The API returns a
short-lived signed link (`imageUrl`) that the UI renders; the bare
`/uploads/garden-*.png` path answers 403, and links expire after an hour.
Catalog imagery keeps its existing public behaviour. See
`backend/test/image-privacy.test.mjs`.

## CI

`.github/workflows/ci.yml` runs on pull requests, pushes to `master`/`main`, and
manual dispatch:

1. `npm ci`, full and production-only `npm audit`
2. database-guard unit tests
3. `backend/test/run-isolated.sh` (creates and drops its own `niva_test_*`)
4. JWT/config suites
5. frontend lint + production build
6. Playwright Chromium install and the full browser suite
7. cleanup check (no `niva_e2e` / `niva_test_*` databases left)

The job uses a disposable `postgres:18` service on port 5433 with the same
`niva`/`niva` credentials the harness expects; it never reaches the developer's
local cluster. HTML/JSON reports upload always, failure screenshots/traces/video
upload on failure. Run it manually with **Actions → CI → Run workflow**.

## Notes

- One worker: the suite shares a single disposable database.
- The test admin is created with a random password written to `e2e/.tmp/`
  (git-ignored) for the admin-console test.
- User-uploaded reference photos are still stored as unguessable public static
  files; only AI-generated results are behind signed links. Migrating uploads to
  private object storage is documented as the production target.
