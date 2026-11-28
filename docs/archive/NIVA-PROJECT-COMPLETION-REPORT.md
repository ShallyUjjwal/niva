# NIVA — Project Completion Report

**Date:** 2026-11-04
**Prepared by:** engineering completion pass (Batches I1 → I2f)
**Baseline commit:** `718318b42e3b496ceef570b4eae7e85e07586d66` — branch `master`
**Companion:** [NIVA-PHASE-STATUS-MATRIX.md](NIVA-PHASE-STATUS-MATRIX.md)

> **Bottom line:** the code is materially safer than it was at the start of this exercise, but NIVA is **not production-ready** and **not staging-ready**. Two things this pass could not do — rotating live provider credentials and adding server-side token revocation — are the difference between "hardened" and "launchable". Everything below separates what was executed and verified from what is documented, blocked, or awaiting approval.

---

## A. Executive summary

### What NIVA is

NIVA is a neighbourhood plant marketplace and gardening-services platform. A customer picks a society, browses a live plant catalogue, books a gardener, places product orders, tracks them, and talks to vendors and neighbours in real time. Three roles share one API: **customer**, **vendor** (storefront, services, order/booking workflow), and **admin** (approvals, catalogue, waitlist, stats). The stack is a React 18 + Vite single-page frontend served by an Express 5 API, PostgreSQL for all state, and Socket.IO for chat/community. AI image generation ("Build My Garden") exists as an optional, key-gated provider integration.

### What was completed in this pass

| Batch | Outcome |
|---|---|
| I1 | Working tree backed up and verified (SHA-256 matches the recorded value) |
| I2 audit | Production-readiness findings enumerated and tracked by ID |
| I2a | Fail-closed startup — `NODE_ENV` mandatory, loopback-only bind outside production, production refuses empty CORS origin and known/short JWT secrets before the listener opens (**21/21 probe checks passed**) |
| I2c (partial) | `optionalAuth` no longer trusts the role inside the token — it re-reads `users.role`, closing the stale-privilege hole. Revocation itself remains unimplemented |
| I2d | Database connection policy (timeouts, pool ceiling, opt-in TLS) and removal of **all 18** silent dev-database fallbacks from migration/seed/operator scripts; backup + restore-drill procedure written into the runbook |
| I2e (partial) | SSRF host blocking for provider image fetches; Socket.IO CORS parity with REST; per-IP budget on anonymous catalogue reads |
| I2f (partial) | Two previously unregistered suites registered (19 total), root `test`/`test:all` added; DB-free suites executed |
| J, K | **Not defined anywhere in the project.** Not invented; see §B |

### What remains

1. **Provider credential rotation** — the local `JWT_SECRET` was rotated and verified in Batch I3, and Batch I3-A proved every startup path now uses it. The Hugging Face token — the only live third-party credential in this codebase — is **not** rotated: it requires owner sign-in, and the step-by-step checklist is ready (`NIVA-CREDENTIAL-ROTATION-PLAN.md` §16). **No Razorpay key and no database password exist here to rotate** (Batch I3 finding; the earlier line in this report was inherited from documentation and was wrong).
2. **Server-side token revocation** — needs an approved schema strategy because the schema baseline is a checksummed migration.
3. **A real payment gateway** — online payment is intentionally `test`/503; no gateway credentials exist.
4. **Automated backups + a completed restore drill** — procedure documented, drill not executed (no running database).
5. **Guest-checkout dead end (NF1)** — a signed-out visitor reaches checkout and gets a raw 401 string instead of a sign-in prompt.
6. **16 of 19 test suites unexecuted** — they require a disposable `niva_test_*` database; none was available or started.

### Readiness verdict

| Target | Verdict |
|---|---|
| Local development | **READY** — with one behaviour change: seed/migration/operator scripts now require an explicit `DATABASE_URL` |
| Staging | **NOT READY** — no restored backup drill, no rotated credentials, no token revocation |
| Production | **NOT READY** — the above plus no payment gateway and no backup automation |

---

## B. Complete phase status: A–K

The project does not use an A–K phase scheme. A repository-wide search (`phase[ -][A-K]\b` over `*.md`, `*.mjs`, `*.js`) returns **zero matches**; the documented timeline is numeric **Phases 3–19** plus Batches `B`/`B.1`, `C`, `D`, `I1`, `I2a–I2f`. Phases A–H, J and K are therefore marked **UNDEFINED** rather than invented.

| Phase | Original objective | Status | Evidence | Remaining work |
|---|---|---|---|---|
| A | No documented scope | **UNDEFINED — NEEDS REVIEW** | zero search hits | Owner must define it |
| B (Batch B/B.1) | Remove published demo/admin passwords from seeds, docs, tests, e2e | **COMPLETE** | `demo-seed-guard.test.mjs`: 77 checks passed, 0 failed (re-run 2026-11-04 after seed edits); tests now require `DEMO_ACCOUNT_PASSWORD`/`ADMIN_PASSWORD` | Already-seeded accounts still accept legacy passwords → I2b rotation |
| C (Batch C) | Label exists; scope not re-read | **UNDEFINED — NEEDS REVIEW** | label attested in project Markdown | Re-read the Batch C section before planning |
| D (Batch D = Phase 19) | Backend/production security hardening | **COMPLETE (documented)** | `security-hardening.test.mjs`, 61 assertions documented; +17 added by I2a | Suite is DB-backed and was not executed here |
| E–H | No documented scope | **UNDEFINED — NEEDS REVIEW** | zero search hits | — |
| I (I1 + I2a–I2f) | Containment, audit, then security batches | **PARTIALLY COMPLETE** | see §D and the matrix | I2b approval, I2c schema decision, I2e remainder, I2f execution |
| J | No documented scope | **UNDEFINED — NEEDS REVIEW** | zero search hits | — |
| K | No documented scope | **UNDEFINED — NEEDS REVIEW** | zero search hits | — |

Numeric phases 3–19 (all documented as complete, none re-executed here) are tabulated in the matrix §4.

---

## C. What has been built

### Implemented and backed by real data

- **Frontend** — Vite + React SPA with hash routing (`#/orders/:id`, `#/bookings/:id`), customer storefront, vendor portal, admin console, responsive layouts verified down to 320 px. No analytics or advertising scripts are installed.
- **Backend** — Express 5 API with role-scoped routers, server-side pricing, Zod-style request validation, structured one-line JSON request logging with a request id, Helmet CSP, CORS allow-list, JWT with pinned HS256 and expiry, per-route rate limiters.
- **Database** — PostgreSQL, 12 recorded migrations (`0001`–`0012`) under a checksum-guarded ledger (`schema_migrations`); the runner refuses a modified already-applied migration.
- **Authentication/authorization** — signup/login/logout, `requireAuth` re-reads role per request, `optionalAuth` now does the same, per-row ownership checks on orders and bookings, last-admin protection, admin provisioning only through an operator script.
- **Customer** — location/society selection, live catalogue, cart, quotes, COD checkout, order history and event-based tracking, service booking and tracking, wishlist, My Garden, waitlist for unserved societies.
- **Vendor** — storefront, service catalogue, order status transitions (with events and stock handling), booking accept/reschedule/complete, reviews.
- **Admin** — vendor approval, catalogue/plant management, waitlist management, stats.
- **Orders and payments** — server-computed totals, stock locks, duplicate-checkout replay protection, `order_events` history. **Payments are test-mode only**: `/pay` records a `test` reference; `PAYMENTS_LIVE=true` without a gateway refuses online methods with 503 rather than fabricating `paid`.
- **Community/WebSocket** — authenticated handshake, membership-checked joins, messages persisted before ack, per-account send budget, connection caps, CORS restricted to the allow-list.
- **AI integrations** — Garden Builder image generation through a provider, gated on an API key; SSRF-hardened result fetch; generated images persisted locally. **Designs are persisted but there is no frontend retrieval screen** — only the generation call exists.
- **Deployment** — `render.yaml` single-origin pilot blueprint (Node service + persistent upload disk + external Postgres), runbook with environment-variable names, smoke checklist and now backup/restore procedure.

### Simulated, mocked or incomplete

| Item | Reality |
|---|---|
| Online payments (UPI/card) | Simulated test records only; no gateway integration |
| Plant Doctor | Not present in the backend |
| Green Clubs | Not present in the backend |
| Vendor payouts/settlements | Not implemented |
| Support tickets | Not implemented |
| Garden Builder design retrieval | Generation exists; no screen lists saved designs |
| Email verification / password reset / token revocation | None exist (revocation is the I2c gap) |
| Audit log | Writes to `admin_audit` exist; there is no read API or UI |
| Rate limiting | In-memory, per instance — correct for one instance, not enforced globally |

---

## D. Security status

### Resolved in this pass

| Finding | Resolution |
|---|---|
| Unsafe production startup with dev defaults (I2a) | `NODE_ENV` mandatory; non-production binds loopback; production refuses empty `ALLOWED_ORIGIN`, known dev JWT secret and secrets < 32 chars **before** listening; `dev-db.mjs` refuses `NODE_ENV=production` |
| Dev database reachable by accident (I2d) | 18 direct-run scripts no longer fall back to `postgres://…localhost:5433/niva`; they exit 1 with a clear message. Verified by running three of them with `DATABASE_URL` unset (`create-admin`, `apply-schema`, `seed-more-plants` → exit 1, no connection attempted) |
| No DB timeouts / unbounded pool (I2d) | Connect timeout 10 s, idle 30 s, server `statement_timeout` 15 s, client `query_timeout` 20 s, pool max 10, opt-in TLS via `DATABASE_SSL` |
| Stale role trusted on optional-auth routes (I2c) | `optionalAuth` re-reads `users.role`; a deleted user is treated as anonymous |
| Provider image fetch could reach internal hosts (I2e) | Loopback, RFC1918, link-local/metadata, IPv6 local and `*.local` hosts rejected; `https:`-only and `redirect: 'error'` retained |
| REST/WebSocket CORS inconsistency (I2e) | Socket CORS is now `credentials: false`, matching the Bearer-only REST API |
| Anonymous catalogue abuse (I2e) | Per-IP GET budget on `/api/plants`, `/api/vendors`, `/api/categories` (default 900/15 min, env-tunable) |
| Publicly-known dev `JWT_SECRET` in `backend/.env` (I3) | Replaced with a random 64-hex value. Verify: a token signed with the old placeholder is rejected by `jwt.verify` (`JsonWebTokenError`); a token signed with the new value is accepted with claims intact; the new value exists nowhere outside `backend/.env` |

### Partially resolved

| Finding | State |
|---|---|
| **I2-02** credential exposure | **Corrected in Batch I3.** No Razorpay integration and no hosted database credential exist in this codebase, and no real secret was ever committed (verified against git history, a key-pattern scan and both backups). The one concrete exposure — the publicly-known development JWT secret — was rotated and cryptographically verified on 2026-11-04. The Hugging Face token is **not** rotated and is recorded as pending |
| **I2c** no token revocation | Only the stale-role half is fixed. A stolen or leaked JWT stays valid until expiry (default 7 d) |
| **I2e** upload validation | MIME allow-list + 5 MB cap + MIME-derived extension only; **no magic-byte sniffing** |
| **I2e** JWT payload | Token still carries `role` and `email`; minimisation not performed (requires confirming no client reads them) |
| **I2f** coverage | 19 suites registered, 3 executed |

### Open

| ID | Finding | Impact |
|---|---|---|
| I2-04 | No automated database backup or verified restore | Data-loss risk on any incident |
| I2-05 | No payment gateway; online payments are `test` | Cannot take money; COD only |
| NF1 | Guest checkout dead-ends with a raw 401 | Blocks the highest-intent customer path |
| — | No email verification, password reset, account deletion | Account-lifecycle security/compliance gap |
| — | `admin_audit` has no read surface | Audit trail exists but cannot be reviewed |
| — | In-memory rate limits | Multiply per instance once scaled beyond one |
| — | CSP requires `style-src 'unsafe-inline'` | Inline styles are pervasive; a rewrite was explicitly out of scope |
| — | SSRF: DNS-rebinding not covered | Only literal hosts are rejected (documented in code) |

### Secret handling

- `backend/.env` exists (169 B). **Names only:** `JWT_SECRET`, `GEMINI_API_KEY`, `HF_TOKEN`. No `DATABASE_URL` is present, so `npm start` uses the embedded development cluster.
- No secret value was printed, logged, copied into a document, or transmitted in this pass.
- The unused-looking `GEMINI_API_KEY` line was **not deleted**: deleting it destroys an unrecoverable value, and "unused" was not proven.
- Rotation has been neither performed nor verified, so it is recorded as pending — moving or deleting a file does not revoke a credential.

**Rotation status (full detail in `NIVA-CREDENTIAL-ROTATION-PLAN.md`):**

| Credential | Status | Evidence |
|---|---|---|
| Local `JWT_SECRET` | **ROTATED 2026-11-04** | 64-hex random value written in place; old-placeholder tokens rejected (`JsonWebTokenError`), new tokens accepted; key set in `.env` unchanged |
| `HF_TOKEN` (Hugging Face) | **PENDING — owner action** | Only live third-party credential, and currently the only working Garden Builder provider. Batch I3-A inventoried it (single consumer path, one required scope: `inference.serverless.write`) and produced the rotation checklist (`NIVA-CREDENTIAL-ROTATION-PLAN.md` §16). Nothing was rotated or claimed |
| `GEMINI_API_KEY` | **UNVERIFIED / UNUSED** | 0 code references; owning Google project unknown; line deliberately retained (deleting the only copy is irreversible) |
| Razorpay key ID/secret | **NOT APPLICABLE** | No integration, no key stored in this repo; only prose references to a future gateway |
| Database password | **NOT APPLICABLE YET** | No `DATABASE_URL` and no hosted database; embedded dev cluster uses fixed local-only credentials |
| Demo/admin account passwords | **DEFERRED** | Needs a running database; also only partially effective until token revocation ships |

Record each rotation's date and verifier; never mark one done until the provider has confirmed it and the old credential is proven dead.

---

## E. Testing evidence

**Total suites discovered:** 19 (`backend/test/*.test.mjs` + `isolation-guard.mjs` + e2e harness).
**Registered in `test:all`:** 19 (was 17; `availability-mapping` and `catalog-identity` were added this pass).
**Root scripts:** `npm test` and `npm run test:all` now exist and delegate to the backend workspace.

### Executed in this pass

| Suite | Command | Result |
|---|---|---|
| `demo-seed-guard` | `node backend/test/demo-seed-guard.test.mjs` | **exit 0 — 77 passed, 0 failed** (run twice: before and after the seed-script edits) |
| `garden-service` | `node backend/test/garden-service.test.mjs` | **exit 0 — tests 5, pass 5, fail 0, skipped 0, todo 0** |
| `isolation-guard` (accept path) | `DATABASE_URL=…niva_test_probe API_BASE=http://127.0.0.1:4300 node backend/test/isolation-guard.mjs` | **exit 0** — "both point at disposable test targets" |
| `isolation-guard` (reject path) | `DATABASE_URL=…/niva …` | **exit 1** — refuses the development database, nothing executed |
| `availability-mapping` | `node backend/test/availability-mapping.test.mjs` | **exit 1 — not run**: isolation guard refuses without a disposable DB |
| `catalog-identity` | `node backend/test/catalog-identity.test.mjs` | **exit 1 — not run**: same guard |
| I2a startup probe | standalone 21-check probe | **21 passed, 0 failed** |
| I3 JWT rotation | in-process `jsonwebtoken` sign/verify cross-check (values never printed) | **exit 0** — old-secret token rejected (`JsonWebTokenError`), new-secret token accepted, claims intact |
| I3 secret-leak scan | exact-match search for the new value across `backend/src`, `backend/scripts`, `backend/test`, `database`, `frontend/src`, docs, `render.yaml`, `.env.example` | **none** — value exists only in `backend/.env` |
| I3 env integrity | key set before/after rotation, line endings, file length | **unchanged key order**, LF preserved, 169 → 193 bytes (+24 = 40 → 64 chars) |
| I3 re-run (post-rotation) | `demo-seed-guard` / `garden-service` | **77 passed, 0 failed** / **5 passed, 0 failed** |
| I3-A JWT config suite | `backend/test/jwt-config.test.mjs` (new, DB-free, 17 checks) | **17 passed, 0 failed** — cwd-independent `.env` load, missing-secret failure, no-public-fallback, signing/verification cross-check, production refusal |
| I3-A live JWT use | token minted with the configured secret → `GET /api/auth/me` on the running dev instance | **HTTP 200**; public-literal token **401**; expired **401**; malformed **401** |
| I3-A normal workflow | `npm start` (embedded Postgres + API) | boots: 5433 + 127.0.0.1:4000, `env=development`, **no fallback warning** |
| I3-A HF failure path | invalid token through `HuggingFaceProvider` | `success=false`, generic provider message, **token absent from the error** |
| Syntax | `node --check` on every edited file (11 JS files + 5 scripts + `dev-db.mjs`) | **all OK** |

### Not executed, and why

16 suites (auth, security-hardening, services API, orders, bookings, community, realtime, admin, uploads, payments, e2e) require a disposable `niva_test_*` database on `127.0.0.1:5433`. No listener existed on 5433 (only an unrelated `postgresql-x64-18` on 5432), and starting a database service was not authorized in this batch. **They are reported as not executed, not as passing.**

Historical figures carried from Phase 17 (394 backend checks, 35 e2e checks, 39 live probes) are documented results from an earlier pass and were **not** re-verified here.

### Missing coverage worth adding

- Token revocation (once implemented): old token rejected after password change; new token accepted; role demotion reflected immediately.
- SSRF rejection cases for the garden image fetch (loopback, RFC1918, link-local).
- Anonymous-read limiter returning 429 with `Retry-After`.
- A DB-free unit test for `sslConfig()` and the pool env parsing in `backend/src/db.js`.

---

## F. Database and migration status

- **Schema:** `database/schema/schema.sql` + 12 registered migrations (`0001_schema_baseline` … `0012`), tracked in `public.schema_migrations` with checksums. The runner hard-fails `CHECKSUM_MISMATCH` if an applied migration file changes.
- **Verification path:** `npm run db:migrate:verify` (read-only) and `npm run db:migrate -- --dry-run`; adoption of a pre-ledger database uses `db:migrate:baseline -- --confirm`.
- **No migration was added or applied in this pass**, and no database connection was opened. No destructive SQL was executed anywhere.
- **Seed safety:** demo vendor/customer accounts are opt-in (`ENABLE_DEMO_ACCOUNTS` + `DEMO_ACCOUNT_PASSWORD`); the seed never creates or promotes an admin; shell-provided demo flags are ignored to stop a stale `.env` from publishing logins.
- **Connection safety:** pool capped and timed out; TLS opt-in; scripts require explicit `DATABASE_URL`.
- **Backup status:** no automated backup exists. Logical-dump procedure, verification (`pg_restore --list`), and a 5-step restore drill are documented in `DEPLOYMENT-RUNBOOK.md` §5b. **The drill has not been executed** — that is the single most important operational gap.
- **Data-integrity concerns remaining:** seeded admin/vendor accounts still accept legacy passwords; `garden_generations` rows are retained with no retrieval UI; uploads live outside the database and therefore outside any DB dump.

---

## G. Deployment readiness

| Area | Status | Notes |
|---|---|---|
| Local development | **READY** | `cd backend && npm start` (embedded Postgres) + `npm run dev`. Seed/migration scripts now need an explicit `DATABASE_URL` |
| Staging | **NOT READY** | No restored-backup drill, no rotated credentials, no token revocation |
| Production | **NOT READY** | Above, plus no gateway and no backup automation |
| Environment configuration | **PARTIAL** | Production refuses unsafe values before listening (I2a/D); `backend/.env.example` does not document the new `DATABASE_*` and `PUBLIC_READ_RATE_LIMIT` variables |
| Database provisioning | **PREPARED, NOT PROVISIONED** | `render.yaml` blueprint + external Postgres; nothing created |
| Payment configuration | **DISABLED BY DESIGN** | `PAYMENTS_LIVE=false`; no gateway credentials exist |
| Email configuration | **ABSENT** | No provider, no verification or reset flow |
| Storage and uploads | **PARTIAL** | Persistent disk path documented; magic-byte validation missing; no object storage |
| Domain and HTTPS | **NOT CONFIGURED** | Owner action (DNS + certificate). HSTS defaults on in production — do not enable it against a host without working HTTPS |
| Monitoring and logging | **PARTIAL** | Structured request logs with request ids; no error tracker, no uptime alerting |
| Backup and recovery | **DOCUMENTED, UNEXERCISED** | See §F |

---

## H. Remaining work — prioritized

### Critical production blockers

| Priority | Task | Reason | Dependencies | Effort | Approval |
|---|---|---|---|---|---|
| P0 | Rotate the Hugging Face token; disable legacy demo/admin logins (and provision + rotate DB credentials at the point a hosted database exists) | The HF token is live and billable; legacy demo passwords defeat every other control | Hugging Face account; a running database | 1–2 h | **Required (external accounts)** |
| P0 | Implement token revocation (password change invalidates tokens) | A leaked JWT is valid for 7 days with no kill switch | New additive migration `0013` + decision on how existing DBs get the column | 1 day | **Required (schema strategy)** |
| P0 | Take a backup and complete one restore drill into a scratch database | An untested backup is not a recovery plan | A running Postgres | 2 h | Required (DB creation) |
| P0 | Fix the guest-checkout dead end (NF1) | Highest-intent customer path ends in a raw 401 | Frontend auth handoff | 1 day | No |
| P0 | Real payment gateway (or formally launch COD-only) | Cannot charge online today | Provider account, PCI scope decision | 1–2 weeks | **Required** |

### High priority

| Priority | Task | Effort | Approval |
|---|---|---|---|
| P1 | Embedded dev database has no migration ledger: `plants.archived_at` is missing, so `GET /api/plants` returns 500 locally (I3-A finding, pre-existing) | Cannot exercise the catalogue locally; the column is declared in `migrations/expected-schema.mjs` and created by `migrate-admin-safety.mjs` | Apply the migration chain to the dev cluster or rebuild it | <1 h | **Database change (excluded from I3/I3-A)** |
| P1 | Execute the 16 DB-dependent suites against a disposable `niva_test_*` database and record counts | 2 h | No (needs a local DB) |
| P1 | Automate daily logical backups off-host with retention + alerting | 1 day | Provider/disk |
| P1 | Email verification + password reset | 3–5 days | Email provider |
| P1 | Document `DATABASE_SSL`, `DATABASE_POOL_*`, `DATABASE_*_TIMEOUT_MS`, `PUBLIC_READ_RATE_LIMIT` in `backend/.env.example` | 30 min | No |
| P1 | Admin audit-log read API + UI | 2 days | No |

### Medium priority

| Priority | Task | Effort |
|---|---|---|
| P2 | Upload magic-byte sniffing (JPEG/PNG/WebP signatures) | 0.5 day |
| P2 | JWT payload minimisation (drop `email`, keep `sub` + `role`) after confirming no client reads it | 0.5 day |
| P2 | Move rate limiting to a shared store before scaling past one instance | 1–2 days |
| P2 | Garden Builder design retrieval screen | 1–2 days |
| P2 | Error tracking + uptime monitoring | 0.5 day |
| P2 | Resolve CSP inline styles (extract to classes) | 3–5 days |

### Optional / future

Vendor payouts and settlements; support ticketing; Plant Doctor and Green Clubs backends; multi-instance WebSocket via a shared adapter; object storage for uploads.

---

## I. Final git and backup evidence

| Item | Value |
|---|---|
| Branch | `master` |
| HEAD | `718318b42e3b496ceef570b4eae7e85e07586d66` (unchanged) |
| Commits created | **None** (commit/push not authorized) |
| Staged changes | **0** |
| Working-tree entries | **142** (`git status --porcelain`) = **83 modified**, **1 deleted**, **58 untracked** |
| Baseline comparison | Started at 137 entries; +5 modified (the 6 source/config files edited here, several of which were already dirty) — no files removed, no reset, no clean, no stash |
| I1 backup | `C:/Users/arjit/niva-evidence/2026-11-04/backups/niva-worktree-backup-20261104-718318b.zip` — SHA-256 `2df5945eeea6c854d9ac8b1a7cd46c9e05f1ba3655262b1f0c632ea21cd43680` ✅ matches |
| October backup | `niva-worktree-backup-20261030-718318b.zip` — SHA-256 `c71bab6d584eab38fd6b36c257192bf8a9c15fd70692e823ad9f47d20878bc62` ✅ matches |
| New backup taken | No — unnecessary and would have added churn |
| Baseline preserved | **Yes** |

### Files changed in this pass

**Created:** `NIVA-PROJECT-COMPLETION-REPORT.md`, `NIVA-PHASE-STATUS-MATRIX.md`, `NIVA-CREDENTIAL-ROTATION-PLAN.md` (I3), `backend/src/env.js` and `backend/test/jwt-config.test.mjs` (I3-A)

**Local-only change (gitignored, not a repo change):** `backend/.env` — `JWT_SECRET` rotated in Batch I3. `HF_TOKEN` and `GEMINI_API_KEY` untouched.

**Modified (code):** `backend/src/db.js`, `backend/src/app.js`, `backend/src/realtime.js`, `backend/src/middleware/auth.js`, `backend/src/middleware/rateLimit.js`, `backend/src/routes/garden.routes.js`, `backend/package.json`, `package.json`

**Modified (dev-DB fallback removed — 18 scripts):** `database/migrations/migrate-{admin-safety,booking-events,garden-generations,installers,lend-borrow,nearby-vendor-counts,orders,payment-test-state,shop-categories,vendor-services,waitlist}.mjs`, `database/schema/apply-schema.mjs`, `database/seeds/{seed,seed-community,seed-more-plants,seed-seeds-pots}.mjs`, `backend/scripts/{create-admin,demo-accounts}.mjs`

**Documentation:** `DEPLOYMENT-RUNBOOK.md` (§3 new variables, new §5b backup/restore drill, new §5c batch changelog)

Unchanged on purpose: `database/schema/schema.sql` (checksummed baseline — editing it would hard-fail every database that applied it). `backend/dev-db.mjs` keeps its guarded development fallback; Batch I3 corrected only its now-split comment and its wrong `server/.env` path. `backend/.env` is gitignored and was changed locally by I3, not in version control.

---

## J. Final recommendation

**1. Is NIVA functionally complete?**
Nearly, for its stated scope. Catalogue, cart, COD orders, tracking, services booking, community chat, vendor and admin workflows are real and server-backed. Missing as *features*: online payments, email verification/reset, design retrieval, support, payouts.

**2. Is NIVA secure enough for public launch?**
**No.** Not because the code is careless — startup is fail-closed, authorization is per-row, tokens are algorithm-pinned — but because unrotated credentials, absent token revocation and no account-recovery flow are launch-stopping regardless of code quality.

**3. Is it ready for staging?**
**No**, but it is close: rotate credentials, take and restore-test a backup, run the 16 unexecuted suites against a throwaway database. That is roughly 1–2 days of work, all approval-gated.

**4. Is it ready for production?**
**No.** Production additionally needs a payment decision, automated backups, monitoring and a completed restore drill.

**5. Top five tasks remaining**
1. Rotate the Hugging Face token and disable legacy demo/admin logins (no Razorpay or DB credential exists to rotate today).
2. Implement and test token revocation.
3. Take a backup and complete a real restore drill.
4. Fix guest checkout (NF1).
5. Run the full 19-suite backlog against a disposable database.

**6. What should be done next**
Do (1)–(3) first: they are cheap, they are pure risk reduction, and nothing else can be validated against an untrusted credential store or an unrecoverable database. Then (5) to establish a trustworthy baseline before touching features.

**7. What should not be touched because it is working**
- Pricing, stock locking and duplicate-checkout replay logic in `orders.routes.js` / `pricing.js` — verified in Phase 13 and untouched here.
- `requireAuth` semantics, last-admin protection and the operator-only admin provisioning path.
- The event-based tracking model (`order_events`, `vendor_service_booking_events`).
- The checksum-guarded migration runner and its ledger — extend it, never edit applied files.
- `backend/dev-db.mjs`'s development bootstrap (it is guarded by the I2a production refusal).
- The WebSocket handshake/membership checks and message-persistence-before-ack ordering.

---

## K. Handover instructions

### Prerequisites
- Node 22.x (verified: v22.20.0), npm workspaces.
- A local `backend/.env` (never committed) containing `JWT_SECRET` (≥ 32 chars) and either `DATABASE_URL` or the embedded-Postgres path.
- For DB-backed tests: a disposable database named `niva_test_*` plus `API_BASE`, both required by `backend/test/isolation-guard.mjs`.

### Commands

```bash
# local app
cd backend && npm start          # embedded Postgres + API on loopback
npm run dev                      # frontend (separate terminal, repo root)

# health
curl -s http://127.0.0.1:4000/health

# DB-free checks (safe anywhere)
node backend/test/demo-seed-guard.test.mjs
node backend/test/garden-service.test.mjs

# DB-backed run (needs a disposable database)
DATABASE_URL='postgres://…/niva_test_ci' API_BASE='http://127.0.0.1:4300' \
  npm --prefix backend run test:all

# migrations (never against production as a test)
npm run db:migrate:verify
npm run db:migrate -- --dry-run
```

Scripts and seeds now **require** an explicit `DATABASE_URL`; this is intentional (I2d) and is the one workflow change to communicate to developers.

### Files that matter most
`backend/src/index.js` (startup guards), `backend/src/app.js` (CORS/CSP/limiter mount), `backend/src/db.js` (pool policy), `backend/src/middleware/auth.js` (require/optional auth), `backend/src/middleware/rateLimit.js`, `backend/src/realtime.js` (socket auth + CORS), `backend/src/routes/garden.routes.js` (SSRF guard), `database/migrations/registry.mjs`, `database/README.md`, `DEPLOYMENT-RUNBOOK.md` (§4 gates, §5b backup, §5c batch log).

### Pending approvals (do not proceed without them)
1. Hugging Face token rotation (owner sign-in) and, at provisioning time, database credential creation/rotation.
2. Schema strategy for token revocation (new `0013` migration).
3. Provisioning any Render/Supabase resource, or deploying.
4. Creating or restoring any database.
5. Enabling `PAYMENTS_LIVE`.

### Known limitations to communicate
- In-memory rate limits and Socket.IO rooms are single-instance only.
- Uploads are disk-backed, not object storage, and are not covered by database backups.
- Guest checkout has no sign-in handoff.
- No email verification, password reset or deletion flow.
- SSRF protection covers literal hosts, not DNS rebinding.
- `admin_audit` is write-only from the UI's perspective.

### Safe order of execution
1. Rotate credentials (approval) → 2. Backup + restore drill (approval) → 3. Token revocation (schema approval) → 4. Full suite run against a disposable DB → 5. NF1 guest checkout → 6. Payment decision → 7. Staging deploy → 8. Monitoring/backups automation → 9. Production decision.

**Do not commit or deploy from this working tree until the owner reviews the 142 uncommitted entries.** The tree predates this pass by a wide margin and mixes many earlier changes.
