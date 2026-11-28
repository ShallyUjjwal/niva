# NIVA — Credential Rotation Plan (Batch I3)

**Date prepared:** 2026-11-04
**Baseline:** `master` @ `718318b42e3b496ceef570b4eae7e85e07586d66`, 0 staged, 144 working-tree entries
**Status:** A1 EXECUTED (local `JWT_SECRET` rotated and verified 2026-11-04). Batch I3-A added: JWT startup-path verification and fix (§14), Hugging Face inventory (§15), rotation checklist (§16). A2/A3 still pending — no provider credential has been created, changed or revoked. See §13, §17.
**Related:** `NIVA-PROJECT-COMPLETION-REPORT.md` §D, `NIVA-PHASE-STATUS-MATRIX.md` §3 (Batch I)

> This document contains **no secret values**, by design. It refers to credentials by name and location only.

---

## 0. Headline finding — the assumed exposure is smaller than recorded

The I2 report inherited a rotation list from project documentation. Auditing the actual code changed it:

| Assumed in the I2 report | Reality found in Batch I3 |
|---|---|
| Razorpay key ID + secret need rotation | **No Razorpay integration exists.** `RAZORPAY_*` appears in **0** source files. "Razorpay" occurs only as a *future example* in prose: `backend/README.md:135`, `README.md:169`, and archived notes in `raw/docs/`. There is no key pair in any env file. **Nothing to rotate.** |
| Database password needs rotation | **No hosted database credential exists.** `backend/.env` has no `DATABASE_URL`; `render.yaml` sets it `sync: false` and nothing is deployed. The only DB credentials in the repo are the embedded development cluster's fixed `niva`/`niva` on `localhost:5433`, created by `backend/dev-db.mjs`. **Nothing to rotate until a database is provisioned.** |
| A leaked real secret is in the repository | **No production secret has ever been committed.** `git log --all --diff-filter=A` shows only `.env.example` files were ever tracked. A pattern scan for `sk-…`, `rzp_live_…`, `rzp_test_…`, `hf_…`, `AIza…` and PEM private keys across source, JSON, Markdown, YAML and SQL returns **zero** hits outside `node_modules`. Both backups contain only `.env.example`. |
| JWT secret is fine | **It is the publicly-known development placeholder.** The value in `backend/.env` is byte-identical to the literal in `backend/dev-db.mjs:43`, to the blocklist comparison in `backend/src/index.js:76`, and to the test fixture at `backend/test/security-hardening.test.mjs:123`. Production refuses it (verified, production-only guard). Locally it means **anyone with the repo can forge a token for a running dev instance**. |

**Consequence:** the genuinely rotatable items are **one local signing secret** and **one optional provider token**. The plan below is ordered by real risk, not by the original list.

---

## 1. Scope

**In scope:** inventory, plan, approval-gated execution against the local development environment, verification, reporting.

**Out of scope (excluded by the batch brief):** database recovery, production deployment, provisioning any provider account, wiring a payment gateway, adding features, committing or pushing.

---

## 2. Method and evidence

| Check | Command shape | Result |
|---|---|---|
| Env files present | `find . -maxdepth 4 -name ".env*"` (excluding `node_modules`, `.git`) | `backend/.env`, `backend/.env.example`, `frontend/.env.example`, `raw/.env.example` |
| Real `.env` tracked? | `git log --all -- backend/.env` | never tracked; ignored by `.gitignore:23` |
| Any `.env` ever added? | `git log --all --diff-filter=A --name-only` | only `.env.example` |
| Key material in tracked files | regex scan (`sk-`, `rzp_`, `hf_`, `AIza`, PEM) | 0 files |
| Real values leaked to other files | exact-match search per value, **value never printed** | `JWT_SECRET`: found in 3 source files (public placeholder, see §3). `HF_TOKEN`, `GEMINI_API_KEY`: **not found** outside `backend/.env` |
| Backups contain secrets? | zip → nested `tar.gz` listing | only `.env.example` in both backups |
| `raw/` (gitignored archive copy) contains `.env`? | directory + find | **no** `raw/.env`; only `raw/.env.example`. Ignored via `.gitignore:61` |
| Consumers per variable | `grep -rl` across `backend/src`, `scripts`, `database`, `frontend/src`, `render.yaml` | table in §3 |

---

## 3. Credential inventory

### C1 — JWT signing secret

| Field | Value |
|---|---|
| Variable | `JWT_SECRET` |
| Location | `backend/.env` (real value); `backend/.env.example` (placeholder); also literals in `backend/dev-db.mjs:43`, `backend/src/index.js:76`, `backend/test/security-hardening.test.mjs:123` |
| Consumers | `backend/src/routes/auth.routes.js:38` (sign); `backend/src/middleware/auth.js:21,54` (verify). Frontend never sees it (one doc mention only) |
| Referenced? | **Yes**, on every authenticated request |
| Exposure | The *current value* is public — it is a documented development placeholder present in three source files. Not a leaked production secret, but not a secret at all |
| Rotation requirement | **High** (local), **none** (production: `render.yaml` uses `generateValue: true`, so a deployed instance never inherits it; `backend/src/index.js:74-84` refuses to boot production with it) |
| Dependencies | None external. Invalidates every issued token → all users (including demo accounts) must sign in again |
| Downtime | **None** — the API is stateless; only pre-existing sessions die |
| Reversible? | Yes, in development only (restore the old value). Never acceptable in production |

### C2 — Hugging Face inference token

| Field | Value |
|---|---|
| Variable | `HF_TOKEN` |
| Location | `backend/.env`; declared in `backend/.env.example` and `render.yaml` (`sync: false`) |
| Consumers | `backend/src/services/garden/HuggingFaceProvider.js:15,32,36` — the **fallback** provider for Garden Builder (primary is Leonardo, `LeonardoProvider.js`, key not configured) |
| Referenced? | **Yes**, but only when a generation is requested *and* Leonardo is unconfigured or fails |
| Exposure | Not committed, not in backups, not in logs (only provider error strings are logged, never the token) |
| Rotation requirement | **Medium** — a live third-party credential with billing implications |
| Dependencies | Hugging Face account access. During rotation, generations that need the fallback fail with an honest `generation_failed`; no other feature is affected |
| Downtime | Garden Builder only, and only for the seconds between revoke and redeploy |
| Reversible? | **No** — a revoked HF token cannot be un-revoked. Sequence matters: create new → verify → then revoke old |

### C3 — Gemini API key (unreferenced)

| Field | Value |
|---|---|
| Variable | `GEMINI_API_KEY` |
| Location | `backend/.env` only |
| Consumers | **None** — 0 matches for `GEMINI` in `backend/src`, `backend/scripts`, `database`, `frontend/src` |
| Referenced? | **No** |
| Exposure | Not found outside `backend/.env` |
| Rotation requirement | **Unknown** — provenance (which Google project, whether still billed) cannot be determined without provider access |
| Dependencies | None in code |
| Downtime | None on rotation |
| Reversible? | **Deleting the line is irreversible** — the value exists nowhere else. Do not delete on the assumption that "unused" means "safe" |

### C4 — Razorpay key ID / secret

| Field | Value |
|---|---|
| Location | **Does not exist.** No `RAZORPAY_*` variable in any env file, example file, blueprint or source file |
| Consumers | None — no gateway integration exists. `backend/src/routes/orders.routes.js:260-273,745-770` records `test` payments and **refuses** live mode with 503; `backend/src/index.js:124-129` refuses to boot production with `PAYMENTS_LIVE=true` |
| Rotation requirement | **Not applicable** |
| Note | If a Razorpay account was created outside this repo, that is a provider-side matter outside this codebase; it is not reachable from here and no key is stored here |

### C5 — Database credentials

| Field | Value |
|---|---|
| Location | No `DATABASE_URL` in `backend/.env`. Embedded dev cluster credentials are **hardcoded** in `backend/dev-db.mjs` (`user`/`password`/`port` for `backend/.pgdata`) |
| Consumers | `backend/src/db.js` (pool), 18 direct-run migration/seed/operator scripts, `backend/src/index.js:64` |
| Referenced? | Only at runtime; no hosted database exists |
| Exposure | Local-only, loopback-only, already public in the repo, and documented as development-only. `.gitignore` excludes `.pgdata` |
| Rotation requirement | **Deferred** — there is nothing to rotate. When a hosted Postgres is provisioned, its password becomes C5-live and follows the same runbook |
| Downtime | N/A |
| Note | Batch I2d removed all silent fallbacks, so a hosted deployment cannot accidentally use the dev cluster |

### C6 — Garden Builder primary provider key

| Field | Value |
|---|---|
| Variable | `LEONARDO_API_KEY` (plus optional `LEONARDO_MODEL_ID`) |
| Location | Declared in `backend/.env.example` and `render.yaml` (`sync: false`); **not set** in `backend/.env` |
| Consumers | `backend/src/services/garden/LeonardoProvider.js:26,43,100` |
| Referenced? | Yes in code; **unconfigured at runtime** → the service reports `not_configured` and falls through to C2 |
| Rotation requirement | None today (no key). Applies once provisioned |
| Downtime | None while unset |

### C7 — Seeded demo/admin account passwords

| Field | Value |
|---|---|
| Location | Not in files. Password **hashes** live in the database for accounts created by `database/seeds/seed.mjs` and `backend/scripts/create-admin.mjs`, which now require `ADMIN_PASSWORD` (≥ 12 chars) and `DEMO_ACCOUNT_PASSWORD` (≥ 8 chars) |
| Consumers | `POST /api/auth/login` |
| Referenced? | Yes — accounts exist in any database seeded before Batch B with the previously published passwords |
| Exposure | The old passwords were published historically; the seeds no longer contain them, but **existing rows still accept them** |
| Rotation requirement | **High**, where such accounts exist |
| Change mechanism | `PATCH /api/auth/me` (`auth.routes.js:125-165`) supports a self-service password change with a row lock and a transactional write |
| Dependency / limitation | **Rotating the password does not revoke existing tokens** — the I2c gap. Anyone holding a pre-rotation token keeps access until it expires (default 7 d). Password rotation is therefore only *partially* effective until token revocation ships |
| Blocked on | A running database. No listener on 5433 and starting services is outside this batch |

### C8 — Cloud/provider panel secrets

| Field | Value |
|---|---|
| Location | Render dashboard (`DATABASE_URL`, `HF_TOKEN`, `LEONARDO_API_KEY`, `ALLOWED_ORIGIN` = `sync:false`); `JWT_SECRET` is generated by Render (`generateValue: true`) |
| Status | **Unknown / nothing deployed.** `render.yaml` is a blueprint; no service was created in this project's work |
| Action | Cannot be inspected without account access. Not touched |

---

## 4. Rotation order and rationale

| # | Credential | Why this position | Provider action | Code/config action |
|---|---|---|---|---|
| 1 | **C1 `JWT_SECRET` (local)** | Zero external dependency, highest ratio of risk removed to effort, fully reversible | None | Write a 64-hex random value into `backend/.env` |
| 2 | **C2 `HF_TOKEN`** | Only live external credential; create-then-revoke avoids an outage | huggingface.co → Settings → Access Tokens | Replace `HF_TOKEN` in `backend/.env` (and host panel when one exists) |
| 3 | **C7 demo/admin passwords** | Needs a running database *and* is weakened by the I2c gap | None | Via `PATCH /api/auth/me` or a re-seed into a disposable DB |
| 4 | **C5 DB password** | Nothing exists to rotate; becomes relevant at provisioning time | Postgres provider | Update `DATABASE_URL` |
| 5 | **C3 `GEMINI_API_KEY`** | Provenance unknown; cannot be revoked safely without knowing the project | Google AI Studio / Cloud console | Decide keep-vs-remove **after** provenance is established |
| — | C4 Razorpay | Not applicable | — | — |

**Rule:** rotate *after* the replacement is proven to work wherever the old value cannot be restored (C2). Rotate *in place* where rollback is trivial (C1, local only).

---

## 5. Provider-specific procedures

### 5.1 C1 — Local JWT secret (no provider)

1. Generate 32 random bytes as 64 hex chars (e.g. `openssl rand -hex 32`, or Node `crypto.randomBytes(32).toString('hex')`).
2. Replace the `JWT_SECRET` line in `backend/.env`. Never echo the value; never write it to a document, chat, or log.
3. Restart the backend.
4. Verification (§6.1).
5. Record only: date, action, 64-char length confirmed, verifier.

**Rollback:** restore the previous line from a password manager. Only acceptable in development.

### 5.2 C2 — Hugging Face token

1. In Hugging Face → Settings → Access Tokens → **New token**, scope: *read* (inference only). Name it with the date, e.g. `niva-prod-2026-11`.
2. Put it in `backend/.env` (local) and, when a deployment exists, in the host's secret panel — never in `render.yaml`, never in a commit.
3. Restart the backend, then verify (§6.2).
4. **Only after** the new token is proven: **revoke the old token** in the same panel.
5. Confirm revocation by requesting the provider with the old token from a scratch shell variable and expecting 401 (§6.3).

**Rollback:** not possible after revocation. That is why step 4 is gated on step 3 succeeding.

### 5.3 C7 — Demo/admin account passwords

1. Requires a running database (currently **blocked**).
2. For each account: authenticate, then `PATCH /api/auth/me` with the new password (transactional, row-locked).
3. Prefer disabling or deleting demo accounts that are not needed rather than reusing them.
4. Re-run `demo-seed-guard` afterwards (DB-free; 77 checks) to confirm the seeds still refuse to publish passwords.
5. **Caveat:** without token revocation, previously issued tokens stay valid. Treat this as partial mitigation.

### 5.4 C5 — Database password (future provisioning)

1. Provider creates the role/password; store it directly in the host's secret panel.
2. Update `DATABASE_URL`; restart; run `npm run db:migrate:verify`.
3. Revoke the previous role **after** the app reports healthy.
4. Rollback: keep the old role active until the new one is verified.

### 5.5 C3 — Gemini key (decision pending)

1. Establish provenance: which project/account owns it, whether it is billed.
2. If owned and unwanted: revoke **at the provider**, then remove the line.
3. If ownership cannot be established: keep the line, mark it "unverified — do not use", and do not delete it. Deleting the only copy destroys the evidence needed to trace it.

---

## 6. Verification procedure

All checks are designed to print **status codes and booleans only** — never a credential.

### 6.1 JWT rotation
- Old-secret token is rejected: mint a token with the previous (public) placeholder, call `GET /api/auth/me` → expect **401**.
- New login works: `POST /api/auth/login` with a known dev account → **200** + token; `GET /api/auth/me` with it → **200**.
- Config sanity: `backend/src/index.js` fails closed in production if the placeholder is still present (existing behaviour, covered by `security-hardening.test.mjs`).
- No leakage: the new value must not appear in any file except `backend/.env` (exact-match scan, value handled via shell variable).

### 6.2 HF token
- Authenticated identity check: request the provider's `whoami` endpoint with the token from the environment → expect **200**.
- Functional check (optional, costs credits): one Garden Builder generation → `provider: "huggingface"` only if Leonardo is unconfigured; otherwise the fallback path must be forced. Prefer the identity check for routine verification.
- Failure mode is honest: with the token removed, generation returns `generation_failed` / `not_configured`, not a fabricated success.

### 6.3 Old-credential death
- Old HF token → provider returns **401/403**. Recorded as "old credential invalid", only after the provider response is observed.
- Never report a credential as rotated on the basis of a file edit.

### 6.4 Preservation
- `node backend/test/demo-seed-guard.test.mjs` → 77 passed, 0 failed.
- `node backend/test/garden-service.test.mjs` → 5 passed, 0 failed.
- `curl /health` → 200 when the server runs.
- Git state unchanged apart from intended files; no secret in `git status` output.

---

## 7. Configuration surface that must stay in sync

| File / panel | Contains | Change needed |
|---|---|---|
| `backend/.env` | Real local values (`JWT_SECRET`, `GEMINI_API_KEY`, `HF_TOKEN`) | C1, C2 (and C3 decisionally). Gitignored; never committed |
| `backend/.env.example` | Placeholders only | None for rotation. **Separate P1 gap:** it still lacks `DATABASE_SSL`, pool/timeout and `PUBLIC_READ_RATE_LIMIT` from I2d/I2e |
| `render.yaml` | `sync: false` / `generateValue: true` references, no values | **No change** — it is correct by construction |
| Host secret panel (Render, if ever created) | Deployment values | Would need C2 (and C5 at provisioning) |
| `frontend/` | Nothing | **No change** — the frontend never receives a server secret |
| `database/` | No secrets; scripts read env | No change |
| Backups / evidence zips | Verified to contain only `.env.example` | No change; keep excluding `.env` |

---

## 8. Local development impact

- **C1:** every existing dev session and browser tab with a stored token is logged out on next request. Users must sign in again. No data loss; the embedded Postgres and its rows are untouched.
- **C2:** Garden Builder works only if a token is present; the honest "AI not configured" state is already a supported UI path.
- **C7:** demo logins change; anyone relying on the old credentials must be told, or the accounts retired.
- **No change** to database content, schema, migrations, ports or startup commands.

---

## 9. Deployment impact

- **Nothing is deployed**, so there is no live rotation and no production downtime to schedule in this batch.
- On a future deployment, `JWT_SECRET` is generated by the platform (`generateValue: true`) — a local rotation is unrelated to production.
- `HF_TOKEN` and `LEONARDO_API_KEY` are `sync: false`, so a deploy cannot overwrite them; they are set once in the dashboard.
- Rotating a deployment's `JWT_SECRET` logs out every user at once — schedule it with the revocation work, not casually.
- No DNS, certificate, or gateway configuration is touched.

---

## 10. Rollback strategy

| Credential | Rollback | Acceptable? |
|---|---|---|
| C1 local JWT | Restore the previous value from a password manager | Yes, development only |
| C2 HF token | Re-enable the old token **only if it has not been revoked** — hence create→verify→revoke ordering | No, after revocation |
| C5 DB password | Keep the old role alive until the new one is verified | Yes |
| C7 account passwords | Admin-side reset via `PATCH /api/auth/me`; requires access | Yes |
| C3 Gemini | Restore the line from `backend/.env` (unchanged unless revoked) | Yes, if the line was not deleted |
| Any credential | **Never** re-commit a value to a file, doc, chat or backup | — |

---

## 11. Exact actions requiring approval (Step 4)

No action below has been taken. Each needs an explicit decision.

| # | Action | Type | Reversible? | Who can execute |
|---|---|---|---|---|
| **A1** | Generate a random 64-hex value and replace `JWT_SECRET` in `backend/.env`, then restart the local backend | Local credential change | Yes | **APPROVED & DONE 2026-11-04** — see §13 |
| **A2** | Create a new Hugging Face read token and install it in `backend/.env` | **Provider login required** | Yes until revoked | Owner (approved in principle; awaiting the new token — I cannot sign in) |
| **A3** | Revoke the previous Hugging Face token at the provider | **Irreversible provider-side** | **No** | Owner; only after A2 is verified |
| **A4** | Rotate demo/admin account passwords | Requires a running database (currently stopped) | Yes | **DEFERRED by owner** until a database is authorized and token revocation ships |
| **A5** | Decide the fate of `GEMINI_API_KEY` (keep / establish provenance / revoke at provider) | May become irreversible | Depends | **DECIDED: keep the line, recorded as unverified/unused** until its project is confirmed |
| **A6** | Read or modify Render dashboard secrets | Provider login + deployment | — | Owner (nothing is deployed; not proposed) |

**Explicitly not requested, not performed, and not proposed in this batch:** Razorpay changes (no integration exists), database password changes (no database exists), production restarts, deployments, database recovery, and removal of the Gemini line.

---

## 12. Reporting checklist after execution

For each rotated credential, record only:

1. Credential name and location.
2. Date and time (local + UTC).
3. Who executed it.
4. Verification result (status codes observed).
5. Whether the old value was proven invalid **by the provider**, with the observed status.
6. Downtime observed (expected: none for C1).
7. Residual risk if any step was skipped.

A credential is reported as **rotated** only when all of 2–5 hold. Otherwise it is **pending** or **partially complete**.

---

## 13. Execution log

### A1 — local `JWT_SECRET` — EXECUTED 2026-11-04

**Approval:** owner selected *"Yes — generate it, write it to backend/.env, and verify old-secret tokens are now rejected"*.

| Item | Result |
|---|---|
| Method | Value generated in-process with `crypto.randomBytes(32).toString('hex')` and substituted in place; never echoed to stdout, logs or this document |
| New value length | 64 hex characters (256 bits) |
| Key set in `backend/.env` | `JWT_SECRET`, `GEMINI_API_KEY`, `HF_TOKEN` — identical before and after |
| Other values | Untouched (`GEMINI_API_KEY` and `HF_TOKEN` bytes unchanged) |
| Line endings / size | LF preserved; file 169 → 193 bytes (+24 = 40 → 64 chars) |
| Token signed with the **old** public placeholder | **Rejected** by `jwt.verify` against the new secret — `JsonWebTokenError` (invalid signature) |
| Token signed with the **new** secret | **Accepted**; `sub` claim intact |
| Value confined to `backend/.env` | **Verified** — exact-match search over `backend/src`, `backend/scripts`, `backend/test`, `database`, `frontend/src`, root Markdown, `render.yaml`, `backend/.env.example` found no occurrence |
| Production start-up guards | Unaffected: new secret is not the blocklisted placeholder and is ≥ 32 chars, so both `backend/src/index.js` production checks pass |
| Git | `backend/.env` remains gitignored; no tracked file changed for this action |
| Downtime | **None** — no server was running; any previously issued local token is now invalid (expected) |
| Rollback | Not performed and not needed. The previous value is the public placeholder and is recoverable from `backend/dev-db.mjs` if a rollback were ever wanted in development |

**Incidental fix in the same scope:** `backend/dev-db.mjs` had a mangled comment (two comment lines concatenated) and told operators to set `JWT_SECRET` in `server/.env`, a directory that does not exist. Both corrected to describe `backend/.env`. Syntax re-checked with `node --check`. No behaviour change.

### Not executed (and not claimed)

- **A2/A3 — Hugging Face token:** no new token created, nothing revoked. Requires owner sign-in. The old token remains valid and in use.
- **A4 — demo/admin passwords:** deferred by owner; needs a running database and is only *partially* effective until token revocation exists.
- **A5 — Gemini:** retained deliberately as unverified/unused; nothing revoked or deleted.
- **C4/C5:** no Razorpay or database credential exists to act on.
- No deployment, no database recovery, no unrelated change.

### Residual risk after this batch

1. The Hugging Face token is still the original and has never been rotated. Unknown exposure window; treat as the top remaining credential risk.
2. Demo/admin accounts in any existing database still accept historically published passwords, and password changes would not invalidate already-issued tokens (I2c gap).
3. `GEMINI_API_KEY` is an unreferenced credential of unknown provenance — it cannot be revoked by this project until its owning account is identified.
4. Local development tokens issued before this rotation are invalid; developers must sign in again.

---

## 14. Batch I3-A — JWT startup verification (Part A)

### 14.1 Defect found

Both entrypoints used `import 'dotenv/config'`, which resolves `.env` against **`process.cwd()`**. The npm scripts happen to run with `cwd=backend/`, so the normal workflow worked — but any other invocation silently loaded nothing:

| Invocation | Before I3-A | Effect |
|---|---|---|
| `npm start` / `npm run start:external-db` (cwd = `backend/`) | `.env` found | correct |
| `node backend/src/index.js` (cwd = repo root) | no `.env` | app aborted with “Missing JWT_SECRET” — safe but misleading |
| `node backend/dev-db.mjs` (cwd = repo root) | no `.env` | **installed the published development secret** — every token forgeable |

So the new secret was in fact used by the normal workflow, but *not* by every startup path, and one of them fell back to a publicly known secret.

### 14.2 Fix

- **New `backend/src/env.js`** resolves `backend/.env` from its own module location (`import.meta.url`), not the shell's cwd, and is imported first by `src/index.js` and `dev-db.mjs`. It is also the single definition of the public literal (`PUBLIC_DEV_SECRET`), which `src/index.js` now imports instead of repeating the string.
- **`NIVA_ENV_FILE`** (optional) points the loader at another file; it exists so the regression suite can test the missing-file case without reading or depending on the developer's real `.env`. Local-development escape hatch only.
- **The development fallback is now random**: a missing `JWT_SECRET` yields `crypto.randomBytes(32).toString('hex')` for that process only, plus a warning that tokens will not survive a restart. Zero-configuration development still works; a stolen token is worthless after a restart. `dev-db.mjs` no longer contains the literal at all.

### 14.3 Verification

| Check | Result |
|---|---|
| `.env` loaded from the repository root (the previously broken invocation) | secret present, 64 chars, not the public literal, no value printed |
| Live instance: token signed with the configured secret → `GET /api/auth/me` | **HTTP 200** |
| Same endpoint, token signed with the **public literal** | **HTTP 401** |
| Expired token (configured secret) | **HTTP 401** |
| Malformed token | **HTTP 401** |
| Missing `JWT_SECRET` (empty env file) | exit 1, “Missing JWT_SECRET”, no listener |
| Production + public secret | refused — “development fallback” |
| Normal workflow (`npm start`) | embedded Postgres on 5433 + API on 127.0.0.1:4000, `env=development`, no fallback warning (secret came from `.env`) |
| New suite `backend/test/jwt-config.test.mjs` | **17 passed, 0 failed** (DB-free) |
| Existing DB-free suites | `demo-seed-guard` 77/0, `garden-service` 5/5 |

### 14.4 Unrelated defect observed (not fixed — needs a database change)

`GET /api/plants` returns **500** on the embedded dev database: PostgreSQL `42703`, `column p.archived_at does not exist`. The column is declared in `database/migrations/expected-schema.mjs` and created by `database/migrations/migrate-admin-safety.mjs`, but the embedded cluster has **no migration ledger** at all — it was created from an older `schema.sql` and never migrated. This predates I3-A, is independent of the env-loading change, and fixing it requires applying a migration (a database change, excluded from this batch).

---

## 15. Hugging Face token — inventory (Part B)

### 15.1 Consumers

| Location | Use |
|---|---|
| `backend/src/services/garden/HuggingFaceProvider.js:15` | `isHuggingFaceConfigured()` → `Boolean(process.env.HF_TOKEN)` |
| `backend/src/services/garden/HuggingFaceProvider.js:36` | `new InferenceClient(process.env.HF_TOKEN)` — the only place the value is used |
| `backend/src/routes/garden.routes.js:27` | 503 `AI_NOT_CONFIGURED` when neither Leonardo nor HF is configured |
| `backend/src/services/garden/GardenGenerationService.js:43` | second (fallback) provider call |

Optional, non-secret overrides: `HF_MODEL` (default `black-forest-labs/FLUX.2-klein-9B`), `HF_PROVIDER` (default `fal-ai`).

### 15.2 What depends on it

Only the **Garden Builder**: `POST /api/garden/recreate` (auth + rate limit + image upload) and the saved generation history. Flow: Leonardo (primary) → Hugging Face (single fallback) → `generation_failed`. `LEONARDO_API_KEY` is unset in this environment, so **Hugging Face is currently the only working image provider**.

### 15.3 Blast radius

No other feature reads the token: catalogue, auth, orders, lend/borrow, tracking and waitlist are unaffected. With HF unreachable or the token invalid, only garden generation fails — a recorded `generation_failed` and a 502 (`503` if it is also unconfigured). Every request is a single attempt with a 180 s timeout, no retries.

### 15.4 Permissions required (verified on the live token)

`GET /api/whoami-v2` reports a **fine-grained** token named `niva-image-generation` with exactly one scope:

```
user <account> => ["inference.serverless.write"]
```

So the new token needs **only** “Make calls to Inference Providers”. No `read` scope is needed — the model is public (its API returns 200 unauthenticated) — and no gated-repo access is required. Anything broader is over-privileged.

### 15.5 Failure handling (verified, no credits spent)

With a deliberately invalid token, the real provider path returns `success=false` and a generic provider message; the token does not appear in the error, and `isHuggingFaceConfigured()` still reports `true` (it only checks presence). No image is generated, so nothing is billed.

---

## 16. Hugging Face rotation — operator checklist (Part C)

Account actions cannot be performed by the agent; these steps need the owner's browser session. **The token goes straight into `backend/.env` — never into a chat, ticket or document.**

1. Sign in at <https://huggingface.co/settings/tokens>.
2. **Create new token** → name it e.g. `niva-image-generation-2` (distinct from the current one so revocation is unambiguous).
3. Choose **Fine-grained**, not “Read”/“Write”.
4. Under *Permissions*, enable only **“Make calls to Inference Providers”** (`inference.serverless.write`). Leave repository read/write and gated-repo access off.
5. (Optional) set an expiry — any value is fine; short is better, but it forces a repeat of this procedure.
6. Copy the value once, then in `backend/.env` replace the single line `HF_TOKEN=...` with the new value. Keep the key name and leave the other lines untouched.
7. Tell the agent it is in place. Verification will confirm: provider identity 200, Garden Builder succeeds through the HF path, log/console cleanliness, and failure handling — all without printing the token.
8. Only after that passes, and with explicit approval, revoke `niva-image-generation` (the old token) in the same settings page.

> Do **not** revoke the old token first: until the new one is verified, HF is the only working image provider.

---

## 17. Batch I3-A status

| Item | Status |
|---|---|
| A — JWT startup verification | **COMPLETE** — defect fixed, 17-check DB-free suite added, live 200/401 proof recorded |
| B — HF inventory | **COMPLETE** — single consumer path, Garden Builder only, one required scope |
| C — rotation checklist | **COMPLETE** — §16 |
| D — new-token verification | **BLOCKED** — awaiting the owner's new token in `backend/.env` |
| E — old-token revocation | **NOT STARTED** — requires D to pass and explicit approval |
