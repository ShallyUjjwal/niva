# NIVA — Phase Status Matrix

**Generated:** 2026-11-04
**Baseline commit:** `718318b42e3b496ceef570b4eae7e85e07586d66` (branch `master`)
**Working tree:** uncommitted throughout (no commit, reset, stash or discard performed in this exercise)
**Companion document:** [NIVA-PROJECT-COMPLETION-REPORT.md](NIVA-PROJECT-COMPLETION-REPORT.md)

---

## 1. How this matrix was produced (and what it can prove)

The requested register is "Phases A through K". Before mapping anything, the project was searched for that scheme:

| Search | Scope | Result |
|---|---|---|
| `grep -rniE "phase[ -][A-K]\b"` | `*.md`, `*.mjs`, `*.js`, excluding `node_modules`/`.git` | **no matches** |
| `grep -rhoE "Batch [A-Z][0-9a-z]*\|Phase [0-9]+[a-z]?"` | all Markdown in the repo | `Batch B`, `Batch C`, `Batch D`, `Phase 3` … `Phase 19` |
| Directory listing | `docs/`, `*.md` | no `docs/` directory; root docs are `DEPLOYMENT-RUNBOOK.md`, `LAUNCH-READINESS.md`, `PRIVACY-READINESS.md`, `README.md`, `ROUTE_MAP.md`, `WIREFRAMES.md` |

**Conclusion:** this project has never used an A–K phase scheme. Its documented timeline is **numeric phases 3–19** plus letter-labeled **batches** (`B`/`B.1`, `C`, `D`, `I1`, `I2a–I2f`). There is no document defining a Phase J or a Phase K.

Per the instruction "Do not invent phase requirements", rows with no documented scope are marked **UNDEFINED — NEEDS REVIEW**. No work was invented to fill them.

---

## 2. Requested register — Phases A through K

| Phase | Scope | Current status | Dependencies | Planned work |
|---|---|---|---|---|
| A | Not defined in any project document | **UNDEFINED — NEEDS REVIEW** | — | None can be planned without an owner definition |
| B | Attested as "Batch B / B.1": removed the published demo/admin passwords from seeds, docs, tests and the e2e script | **COMPLETE — verified by evidence** (automated tests now require `DEMO_ACCOUNT_PASSWORD` / `ADMIN_PASSWORD`; `backend/test/demo-seed-guard.test.mjs` = 77 checks passed, 0 failed, re-run 2026-11-04) | seed scripts, e2e harness | The already-seeded *accounts* still authenticate with legacy passwords — rotation deferred under I3 (needs a running database) |
| C | Attested as "Batch C" in project docs; scope not re-read in this pass | **UNDEFINED — NEEDS REVIEW** (label exists, scope unverified) | — | Re-read the Batch C section of `LAUNCH-READINESS.md` before planning |
| D | Backend/production security hardening = **Phase 19** (2026-10-31): startup config validation, Helmet CSP, CORS validation, JWT algorithm/expiry pinning, request logging, WebSocket hardening, payment fail-closed | **COMPLETE — verified by evidence** (documented 61 assertions in `backend/test/security-hardening.test.mjs`; I2a later added 17 more) | Phase 12 auth work | Suite is database-backed and was **not executed** in this pass (no disposable DB) |
| E | Not defined in any project document | **UNDEFINED — NEEDS REVIEW** | — | — |
| F | Not defined in any project document | **UNDEFINED — NEEDS REVIEW** | — | — |
| G | Not defined in any project document | **UNDEFINED — NEEDS REVIEW** | — | — |
| H | Not defined in any project document | **UNDEFINED — NEEDS REVIEW** | — | — |
| I | Batches **I1** (containment + verified worktree backup), **I2** (audit → I2a–I2f), **I3** (credential rotation) and **I3-A** (JWT startup verification + HF preparation) | **PARTIALLY COMPLETE** — I1 complete; I2a, I2d, I2f complete; I2c and I2e partial; I2b partly corrected by I3; I3 complete for its approved scope; I3-A Parts A–C complete, D–E pending | I1 backup, audit findings, owner approval | Hugging Face token rotation needs owner sign-in + the new token in `backend/.env`; token revocation (I2c) needs a schema-strategy decision |
| J | **No document defines Phase J** | **UNDEFINED — NEEDS REVIEW** | — | Must be specified by the project owner before execution |
| K | **No document defines Phase K** | **UNDEFINED — NEEDS REVIEW** | — | Must be specified by the project owner before execution |

---

## 3. Batch I register (the security work this exercise executed)

| Batch | Objective | Status | Evidence | Remaining work |
|---|---|---|---|---|
| **I1** | Containment + verified backup of the dirty worktree | **COMPLETE** | `C:/Users/arjit/niva-evidence/2026-11-04/backups/niva-worktree-backup-20261104-718318b.zip` = `2df5945e…43680` (matches the recorded value); October backup = `c71bab6d…8bc62` (matches) | None |
| **I2 audit** | Enumerate production-readiness findings | **COMPLETE** | Findings I2-01…I2-12 recorded and carried into this report's section D | — |
| **I2a** | Fail-closed startup (P0) | **COMPLETE** | `NODE_ENV` mandatory, loopback-only bind outside production, production refuses empty `ALLOWED_ORIGIN` and known/short JWT secrets before listening, `dev-db.mjs` refuses production. 21-check standalone probe: **21 passed, 0 failed**; 17 assertions added to `security-hardening.test.mjs` | Suite not executed (needs disposable DB) |
| **I2b** | Secret/config hardening (P0) | **PARTIALLY COMPLETE** — superseded by I3's audit | The original objective named Razorpay and database credentials; **neither exists in this codebase** (no gateway integration, no `DATABASE_URL`). What did exist: a publicly-known development JWT secret | See I3 |
| **I3-A** | JWT startup-path verification + Hugging Face inventory/rotation preparation (2026-11-04) | **COMPLETE for Parts A–C; D–E blocked on the owner** | `.env` loading was cwd-dependent: `node backend/dev-db.mjs` from the repo root installed the published secret. Fixed with `backend/src/env.js` (module-relative load, random per-run fallback) + 17-check DB-free suite. Live proof: configured-secret token **200**, public-literal/expired/malformed **401**. HF: one consumer path (Garden Builder only), one required scope, checklist written | New HF token must be placed in `backend/.env` by the owner before Part D; old-token revocation awaits explicit approval. Unrelated: dev DB lacks `plants.archived_at` (needs a migration) |
| **I3** | Credential inventory, rotation plan, approval-gated execution (2026-11-04) | **COMPLETE for approved scope** | Inventory of 8 credential classes; evidence that no real secret was ever committed (no `.env` in git history, key-pattern scan clean, both backups exclude `.env`); local `JWT_SECRET` rotated to 64 hex chars and verified — old-secret token → `JsonWebTokenError`, new-secret token accepted, value confined to `backend/.env`; DB-free suites re-run 77/0 and 5/5. Plan: `NIVA-CREDENTIAL-ROTATION-PLAN.md` | `HF_TOKEN` rotation (owner sign-in, **pending**); demo/admin password rotation deferred until a database exists and token revocation ships; `GEMINI_API_KEY` retained as unverified/unused |
| **I2c** | Token revocation (P1) | **PARTIALLY COMPLETE** | `optionalAuth` now re-reads the role from `users` (stale-role hole closed). **Revocation is not implemented** | Needs approval: adding `token_version` to `users` conflicts with the checksummed `0001_schema_baseline` migration, so it must be a new additive migration (`0013`) plus a documented path for databases that already applied `0001` |
| **I2d** | DB safety + backup readiness (P1) | **COMPLETE (code)** / **NEEDS APPROVAL (drill)** | `backend/src/db.js`: pool cap, connect/idle/statement/query timeouts, opt-in TLS. 18 direct-run scripts no longer fall back to the dev database (verified: `create-admin`, `apply-schema`, `seed-more-plants` all exit 1 with a clear message). Runbook §5b documents backup + restore drill | An actual restore drill against a scratch database requires a running Postgres — not performed |
| **I2e** | API hardening (P1/P2) | **PARTIALLY COMPLETE** | Done: provider-image SSRF host block, Socket.IO CORS parity (`credentials: false`), anonymous catalogue read limiter. Not done: upload magic-byte sniffing, JWT payload minimisation, audit-log read API, shared-store rate limiting, CSP inline-style removal | See report section H |
| **I2f** | Test registration + execution (P1/P2) | **PARTIALLY COMPLETE** | 19 suites now registered in `test:all`; root `package.json` has `test` and `test:all`. Executed: `demo-seed-guard` 77/77, `garden-service` 5/5, isolation-guard accept+reject | 16 suites require a disposable `niva_test_*` database on `127.0.0.1:5433`; no listener exists and starting services was out of scope |

---

## 4. The project's actual numeric timeline (Phases 3–19)

Headings verified in `LAUNCH-READINESS.md`. Status is "documented complete" where the document records the work and its tests; none of these were re-executed in this pass.

| Phase | Title (from the document) | Status | Evidence |
|---|---|---|---|
| 3 | Real location | COMPLETE (documented) | Societies/cities read from Postgres |
| 4 | Real orders | COMPLETE (documented) | Server-computed totals/payment state |
| 5 | No fake success, no fabricated data | COMPLETE (documented) | Lookbooks resolve against live catalog; fake 8% discount removed |
| 6 | Real services | COMPLETE (documented) | Public `GET /api/services`; `BookingModal` posts to the real API |
| 6b | GardenBuilder | COMPLETE (documented) | Bundle lines resolve via `lib/catalogResolve.js`; fake 18% discount removed |
| 6c | Waitlist for unserved societies | COMPLETE (documented) | `POST /api/waitlist`, `GET/PATCH /api/admin/waitlist`, coverage endpoint |
| 7 | No unnecessary right-side popups | COMPLETE (documented) | Toasts removed from state mutations; `Notification` kept as error channel |
| 8 | Marketplace-style order & service tracking | COMPLETE (documented) | Timelines built from `order_events` / `vendor_service_booking_events` |
| 9, 10 | Headings not read in this pass | UNDEFINED — NEEDS REVIEW | Do not assume; read `LAUNCH-READINESS.md` |
| 11 | Independent launch-blocker audit | COMPLETE (documented) | Five gates B1–B5 |
| 12 | Database/authentication reliability | COMPLETE (documented) | Seed no longer creates/promotes a default admin |
| 13 | Checkout/payment integrity | COMPLETE (documented) | `test` payment status; oversell protection |
| 14 | Tracking pass | COMPLETE (documented) | Events, cancel flags, reschedule |
| 15 | Security/authorization audit + responsive QA | COMPLETE (documented) | Live probes; 7 viewports |
| 16 | Final launch gate | COMPLETE (documented) | 394 backend checks / 35 e2e (historical, not re-run) |
| 17 | Independent re-audit | COMPLETE (documented) | Verdict: **NOT READY** — five gates reproduced |
| 18 | Heading not read in this pass | UNDEFINED — NEEDS REVIEW | — |
| 19 | Backend security hardening (Batch D) | COMPLETE (documented) | `security-hardening.test.mjs`, 61 assertions |

---

## 5. Why no phase above can be marked complete on code presence alone

The project's own Phase 17 verdict is **NOT READY**, and the reproduction in this pass found the same class of gap:

1. No *provider-side* credential rotation has been completed or verified: the Hugging Face token is still the original. The local JWT secret was rotated, though it is not a provider credential (Batch I3).
2. No server-side token revocation exists, so a stolen token remains valid until expiry.
3. No automated backup or completed restore drill exists.
4. No real payment gateway; live online payment fails closed by design.
5. Guest checkout still dead-ends (NF1).
6. 16 of 19 test suites could not be executed here.

A phase is marked COMPLETE in this matrix only where a document records both the implementation and its verification. Nothing was upgraded to COMPLETE because source files exist.
