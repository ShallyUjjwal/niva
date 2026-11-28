# Test Strategy

**Owner:** QA lead (proposed) · **Audience:** Engineering, product, release, operations · **Status:** Current test inventory plus proposed gate · **Version:** 1.0 / 2026-11-24

## Layers

| Layer | Current repository evidence | Strategy / gap |
|---|---|---|
| Unit/service/API | `backend/test/*.test.mjs`; focused auth, admin, order, finance, storage, garden, lend and service tests | Run full suite on a disposable DB; review test assertions and negative paths |
| Database/migrations | `database/migrations/runner.test.mjs` | Isolated cluster and schema integrity; verify target DB only in release window |
| Browser E2E | `e2e/tests/*.spec.mjs` with Playwright; disposable API/DB | Run on CI and release candidate; current audit did not run it |
| Safety guards | `e2e/safety/guards.test.mjs` | Executed in this audit: 8 passed |
| Lint/build | Frontend `oxlint`; Vite build | Lint executed with warnings; build not run because it generates files |
| External acceptance | No live provider/deployment evidence | Separate payment/email/S3/AI/provider/production UAT sign-off required |

## Release coverage

Prioritize order idempotency, inventory concurrency, ownership isolation, payment webhook/refunds, private media access, migration rollback, service slot collisions, cross-user data and mobile failure states. Record exact commit, env class, seed/test data, command, output and known limitations. Tests that use real providers must be opt-in, cost-bounded, and never run against production by default.
