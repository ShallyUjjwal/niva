# NIVA — Security Audit

**Date:** 2026-11-12
**Scope:** Express API, authentication/authorization, database access, uploads, realtime, frontend session handling, secrets and deployment configuration.
**Method:** source inspection of the auth middleware, startup guards, CORS/Helmet configuration, every route's guards, upload handling, storage signing, and the database access layer; repository scans for committed secrets; the existing security test suites; `npm audit`.
**No secret values are reproduced in this document.** Findings are recorded even where the fix is outside this pass.

---

## 1. Summary

| Area | Rating | Notes |
|---|---|---|
| Authentication | **Medium risk** | Strong password hashing, pinned JWT, mandatory production config; token revocation and logout-all added in this pass; no email verification/MFA |
| Authorization | **Low risk** | Role re-read per request, per-row ownership checks, last-admin protection, admin audit |
| Input/SQL | **Low risk** | Parameterised queries throughout; validation on auth, uploads and order bodies; no raw SQL string interpolation of user input found |
| File uploads | **Medium risk** | Memory storage, MIME allow-list, size cap, random keys, signed private images; no magic-byte sniffing |
| Transport/CORS | **Low risk** | Helmet CSP, CORS allow-list, HSTS in production, proxy-hop configuration |
| Secrets | **Low risk** | No `.env` tracked, no default admin, demo accounts opt-in; credentials remain only in local `.env`/host secrets |
| Payments | **High risk (by design)** | No gateway; live mode refused at startup; online methods are `test`, never `paid` |
| Monitoring | **Medium risk** | Structured logs, but no error tracker or uptime alerting |

**No critical code-execution or SQL-injection issue was found.** The launch-blocking risks are product/operations: payments, account recovery, email verification, payout accounting and backups.

---

## 2. What was verified

### 2.1 Secrets and repository hygiene

- `git ls-files` contains `backend/.env.example` and `frontend/.env.example`; **no real `.env` is tracked**.
- No `sk-…`, `hf_…`, `ghp_…` or `AKIA…` live credential was found in tracked files; the release preflight scans for these patterns and for non-loopback database URLs with non-placeholder passwords.
- The published development JWT secret is recognised at startup and refused in production; development falls back to a random per-run secret.
- No default administrator is seeded. The first public signup is always a `customer`; admin creation requires the operator script with an explicit password.
- Demo accounts require both `ENABLE_DEMO_ACCOUNTS=true` and a caller-supplied password ≥ 8 characters, and are refused when `NODE_ENV=production`.
- `.gitignore` excludes `.env*`, local database data, uploads, dumps, backups and storage-migration reports.

### 2.2 Authentication

- Passwords: bcrypt cost 10; dummy-hash comparison for unknown emails to reduce timing-based account enumeration; 8–128 character bounds.
- JWT: HS256 pinned on sign and verify, expiry (`JWT_EXPIRES_IN`, default 7d), `maxAge` backstop, secret length ≥ 32 enforced in production.
- Startup refuses missing `NODE_ENV`, missing `DATABASE_URL`/`JWT_SECRET`, the public dev secret, a short secret, empty `ALLOWED_ORIGIN`, invalid boolean flags, and `PAYMENTS_LIVE=true` without a gateway.
- **New in this pass:** `users.token_version` (migration `0014`) embedded in the token as `tv`. `requireAuth` and `optionalAuth` compare it with the current row. `POST /api/auth/logout-all` increments it; a password change increments it and returns a replacement token. A revoked token now fails with 401 immediately.
- `optionalAuth` re-reads the role and token version; a deleted user becomes anonymous; a demoted user loses the old role immediately.

### 2.3 Authorization

- `requireAuth` re-reads `role` and `token_version` from the database per request.
- `requireRole` guards admin and vendor routes.
- Ownership checks exist on orders (`customer_id`/vendor), bookings, addresses, wishlists, cart items, community posts, lend listings/requests/conversations and garden generations.
- Last-admin protection prevents removing or demoting the final administrator; admin role changes and moderation are audited in `admin_audit` (append-only).
- Tests: `auth-security` 28, `admin-safety` 113, `admin-audit` 191, `security-hardening` 71, `image-privacy` 34 checks.

### 2.4 Web and API hardening

- Helmet CSP: `script-src 'self'`, `script-src-attr 'none'`, `frame-ancestors 'none'`, `object-src 'none'`; `style-src` allows inline styles because the UI uses them heavily (documented residual risk).
- CORS: exact `scheme://host[:port]` allow-list; wildcards, paths and trailing slashes rejected; production refuses an empty list. `credentials: false` (Bearer tokens only).
- Rate limits: auth login/signup (IP + email), public catalogue reads (IP), per-account write budgets, socket connection/message caps. **In-memory per instance** — correct for one instance, not a cluster.
- `trust proxy` is a validated hop count, not `true`; the client IP cannot be spoofed through arbitrary `X-Forwarded-For`.
- Request logging includes method/path/status/duration/request id and excludes query strings, bodies, IP, user-agent and Authorization headers.
- Central error handler hides stack traces and maps Postgres constraint codes to safe 4xx/5xx responses.
- `/health` probes the pool and returns 503 when the database is down; it does not leak driver errors.
- Uploads: `multer` memory storage (no temp files), 5 MB cap, image MIME allow-list, extension derived from MIME, server-generated keys, traversal/NUL/nested-path rejection, `nosniff` and an image-only CSP on delivery.
- Private images (`garden-*`, `gardenref-*`) require a short-lived HMAC capability bound to the owner; catalog images remain public. Storage keys are never accepted from the client.

### 2.5 Database

- All queries use bound parameters; no user input is concatenated into SQL in the inspected routes.
- One trusted service account; authorization is enforced in the API, so database credentials must remain server-side only.
- `statement_timeout`, `query_timeout`, connect/idle timeouts and a bounded pool prevent a single query or burst from exhausting connections.
- TLS is opt-in for the application pool (`DATABASE_SSL=true|no-verify`). Render's **internal** URL is on a private network and does not use TLS; the **external** URL used for migrations requires `?sslmode=require`.
- Migrations are checksum-guarded; the runner refuses edited history.

### 2.6 Dependency audit

`npm audit` and `npm audit --omit=dev`: **0 vulnerabilities** at the time of this audit. This is a point-in-time result, not a guarantee.

---

## 3. Findings register

| ID | Severity | Finding | Status | Evidence / action |
|---|---|---|---|---|
| S-01 | **High** | No online payment gateway; online methods are simulated (`test`) | **Open — owner decision** | `PAYMENTS_LIVE=true` refused at startup; checkout/success UI explicitly says not charged. Keep false until a verified gateway + webhook path exists. |
| S-02 | **High** | No vendor commission/settlement ledger; marketplace cannot pay vendors | **Open** | No payout/commission schema or route. Design before launch. |
| S-03 | **High** | No email verification, password reset or account-recovery flow | **Open — needs email provider** | Offline support text only. Choose a provider; add single-use, expiring tokens. |
| S-04 | Medium | Tokens stored in `localStorage`; XSS could exfiltrate them | **Mitigated, not eliminated** | CSP blocks inline script; revocation now limits the window. Consider httpOnly refresh cookies later. |
| S-05 | Medium | Upload validation trusts the declared MIME type (no magic bytes) | **Open** | Add JPEG/PNG/WebP signature checks; keep size/type caps. |
| S-06 | Medium | Rate limits are in-memory; multiple instances multiply limits | **Accepted for single instance** | Do not scale horizontally until a shared store exists. Documented in `.env.example`. |
| S-07 | Medium | `admin_audit` is write-only (no read API/UI) | **Open** | Add an admin-only paginated read endpoint and UI. |
| S-08 | Medium | No MFA for admin/vendor accounts | **Open** | Optional TOTP before broad launch. |
| S-09 | Medium | SSRF guard rejects literal private hosts but not DNS rebinding | **Partially mitigated** | Provider image fetches use `https` and `redirect: 'error'`; resolve-and-pin if the provider threat model requires it. |
| S-10 | Low | CSP allows `style-src 'unsafe-inline'` | **Accepted** | UI uses inline styles; no script execution path. Revisit during a styling refactor. |
| S-11 | Low | No external error tracking/uptime alerting | **Open** | Add a tracker and an external `/health` check. |
| S-12 | Low | Demo accounts remain possible in development | **By design** | Disabled by default; refused in production; operator script can list/rotate/disable. |
| S-13 | Low | `GEMINI_API_KEY` line exists locally with unverified provenance | **Recorded** | Not used by code; not printed. Owner should establish provenance or revoke at the provider. |
| S-14 | Info | Single DB role has broad access | **Accepted** | API compromise implies DB access; least-privilege DB roles are a future hardening step. |

---

## 4. Changes made in this pass

1. **Token revocation** — additive migration `0014_token_revocation`, `tv` claim, version check in both auth middlewares, `POST /api/auth/logout-all`, password-change invalidation + replacement token, and a dedicated test suite.
2. **Docker runtime hardening** — multi-stage image, production dependencies only, non-root `node` user, health check, no secrets baked in, graceful SIGTERM shutdown.
3. **Dependency portability** — embedded-Postgres packages moved to optional dependencies so the Linux production install cannot fail on a Windows-only binary.
4. **Environment documentation** — DB TLS/pool/timeout variables, public-read limit, object-storage variables and the ephemeral-container warning.
5. **Render topology** — Docker runtime with external object storage instead of a local disk.

---

## 5. Residual risk statement

The application is materially safer than a typical prototype: authorization is server-side and per-row, secrets are not committed, production startup fails closed, and tokens can now be revoked. It is **not** ready for public paid launch because there is no real payment gateway, no payout accounting, no email verification/recovery and no verified backup automation. A controlled COD-only pilot is defensible only after the deployment checklist in `docs/NIVA-PRODUCTION-READINESS.md` is satisfied.

Report security issues privately to the project owner; do not open a public issue containing customer data or credentials.
