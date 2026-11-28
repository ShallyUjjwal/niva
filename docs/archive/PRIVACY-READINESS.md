# NIVA — Cookie & Privacy Readiness

**Audit date:** 26 October 2026 · **Scope:** React + Vite frontend, Express + PostgreSQL backend,
auth, analytics/tracking, deployment config (`render.yaml`, `frontend/vercel.json`).
**Method:** every claim below comes from searching this repository and from observing a live
browser session — nothing is assumed from the framework's reputation.

---

## 1. Findings — what actually exists

### 1.1 Cookies: none, anywhere

| Probe | Result |
|---|---|
| `res.cookie` / `Set-Cookie` / `cookie-parser` in `backend/src/**` | **0 matches** (only `raw/package.json`, an archived copy) |
| `document.cookie` in `frontend/src/**` | **0 matches** |
| Live response headers from `GET /health` | no `Set-Cookie` |
| `document.cookie` in the browser after full flows | `""` (empty) |

There is therefore **no session cookie to harden** and **no cookie banner liability from our own
code**. Sign-in is a signed JWT sent as an `Authorization: Bearer` header.

### 1.2 Browser storage inventory (purpose · data · lifetime · classification)

| Key | Store | Purpose / data collected | Expiration | Class |
|---|---|---|---|---|
| `niva_token` | localStorage | JWT session (sub, role, email, iat/exp) | Cleared on logout; rejected+cleared on 401; token expiry `JWT_EXPIRES_IN` (default **7d**) | **Essential** |
| `niva.guest.cart` | localStorage | Guest cart lines (product id, qty) until sign-in merges them | Until merge at login or manual clear | **Essential** (req. 6: cart must never be blocked) |
| `niva.guest.wishlist` | localStorage | Guest wishlist ids | Until merge at login or manual clear | **Essential** |
| `niva.consent` | localStorage | The consent decision `{version, necessary, preferences, analytics, decidedAt}` | Until browser storage is cleared (clearing it re-shows the banner) | **Essential** (proof of choice) |
| `niva.location` | localStorage | Chosen city + society (no GPS coordinates) | Until cleared — **deleted automatically when Preferences are withdrawn** | **Optional — Preferences** |
| `niva.tab`, `niva.vendor` | sessionStorage | Last section / open storefront | Session (tab close) | Essential (functional) |
| `niva.shop.preset`, `niva.shop.sort`, `niva.service.preset` | sessionStorage | One-shot deep-link presets written by footer/home links | Session (consumed on mount) | Essential (functional) |
| `urvana_*` (3 keys) | — | **Dead code** in `frontend/src/data/vendors.js` (legacy simulated vendor portal; the credential list, its demo passwords and the login/registration functions were removed in Batch B.1) | — | Not shipped: the module is imported only by Node seed scripts, never by any component. No session or credential key remains. |

### 1.3 Analytics / advertising / tracking: **none installed**

Searched markup, all frontend source and the dependency list for: `gtag`, `googletagmanager`,
`google-analytics`, `fbq`/Meta Pixel, `hotjar`, `clarity.ms`, `mixpanel`, `segment`, `posthog`,
`amplitude`, `plausible`, `umami`, `heap`, `fullstory`, `matomo`, `intercom`, `sentry`,
`dataLayer`, `sendBeacon`, `serviceWorker`, `indexedDB`, `manifest.json` → **no real matches**
(only `es-set-tostringtag` integrity hashes in lockfiles and a "no monitoring" note in
`LAUNCH-READINESS.md`).

Observed third-party **requests** in a live session (content, not tracking):

| Domain | Why it loads | When |
|---|---|---|
| `fonts.googleapis.com` / `fonts.gstatic.com` | Typefaces (`<link>` in `index.html`) | Every page load |
| `images.unsplash.com` | Demo/hero/fallback imagery in seed data | When such an image renders |
| `google.com/maps` | "Directions" link on a storefront | Only on click |

Server-side third parties (data leaves the browser via our API, not via trackers):

- **Garden Builder** (`backend/src/routes/garden.routes.js`) sends your uploaded photo + wizard
  answers to **Leonardo AI**, falling back to **Hugging Face**.
- Planned hosting: API on **Render** (`render.yaml`), frontend on **Vercel**
  (`frontend/vercel.json`) — both process IPs in access logs.
- Local dev runs an embedded PostgreSQL (`backend/.pgdata`); no cloud DB traffic.

### 1.4 Auth, CSRF, CORS, HTTPS (requirement 7)

| Area | Current state (verified) | Verdict |
|---|---|---|
| Session storage | JWT in `localStorage`, sent as `Bearer`; restored via `GET /api/auth/me`; 401 clears it | Functional, but **readable by any XSS** — see §2 |
| Cookie settings | None exist (no cookies) | Nothing to configure today |
| CSRF | Not applicable today: the browser attaches no ambient credentials, every request needs an explicit JS-set header. Mutations are same-origin-ish and CORS-restricted in prod | Safe **while** auth stays header-based; must be added **before** any cookie session |
| CORS | `cors({ origin: allowedOrigins })`; production **refuses to boot** without `ALLOWED_ORIGIN` (`backend/src/index.js`); no `credentials: true`, so browsers can never send cookies cross-origin. Dev is open (`Access-Control-Allow-Origin: *` observed locally) | Fail-closed in prod ✓ |
| HTTPS | Helmet sends `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN`, COOP/COEP ✓. TLS terminated by Render/Vercel | API side ✓; frontend-host CSP still to add |
| Passwords | bcrypt cost 10, timing-equalised login, rate-limited (per IP+email for login, per IP for signup) | ✓ |
| JWT hygiene | HS256, server refuses the dev fallback secret or a <32-char secret in production, `maxAge` enforced, role re-read from DB on every request | ✓ |
| Uploads | `/uploads` served with `nosniff` + `default-src 'none'; img-src 'self'` | ✓ |

---

## 2. Recommended production session approach (documented plan — **not migrated**)

Per the requirement, authentication was left exactly as it is. This is the plan to execute later:

**Target:** `httpOnly; Secure; SameSite=Lax; Path=/` session cookie holding an opaque session id
(or a short-lived JWT), server-side session rows in Postgres, Bearer header removed.

| Phase | Change | Why |
|---|---|---|
| 0 (now) | Keep header-based auth; keep `JWT_EXPIRES_IN` ≤ 7d; never log tokens (already true) | Zero CSRF surface; no code churn |
| 1 | Add `sessions` table (id, user_id, created_at, expires_at, revoked_at) + `POST /api/auth/logout` revocation | Server-side revocation is impossible today (stateless JWT) |
| 2 | On login/signup set `Set-Cookie: niva_session=…; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`; frontend stops reading/writing `localStorage.niva_token` and drops the `Authorization` header | Removes the token from JS reach (XSS-proof); `SameSite=Lax` blocks cross-site POSTs |
| 3 | Add CSRF defence for the cookie era: verify `Origin`/`Sec-Fetch-Site` on every mutation, plus a double-submit token for any cross-subdomain case; keep `cors` **without** `credentials` | Required the moment cookies carry auth |
| 4 | Rotate to short-lived access (15 min, in memory) + `HttpOnly` refresh cookie if an SPA must stay signed in for weeks | Limits stolen-token window |
| 5 | Tests: logout revocation, expired session, cross-origin 403, two-account isolation re-run, `SameSite` assertions; then remove the localStorage path | Prevents a regression to the old scheme |

**Why not do it in this task:** the brief says *do not migrate authentication without a
documented plan*; the migration touches login/signup/logout, `frontend/src/lib/api.js`, every
authed call site, and ~394 backend assertions, and must be scheduled as its own change.

**Interim hardening (cheap, optional):** ship a Content-Security-Policy with the frontend build
(no `unsafe-eval`), and consider reducing default token life to 24h once a refresh path exists.

---

## 3. What was implemented in this pass

| File | Change |
|---|---|
| `frontend/src/lib/consent.js` | **New.** Consent model (categories, defaults, validation), persistence in `localStorage.niva.consent`, `subscribeConsent` + `useConsent`, equal-weight `acceptAll`/`rejectAll`/`saveConsent`, deletion of preference data on withdrawal, and an **intentionally empty tracker registry** (`TRACKERS = []`) whose `syncTrackers()` injects a script only after matching consent — the single sanctioned place a future tracker may be added |
| `frontend/src/components/common/ConsentBanner.jsx` | **New.** First-visit banner (Accept all / Reject all / Manage preferences, identical size, weight and spacing) + preference panel dialog with one row per category, "always on" for strictly necessary, toggles for the optional ones, Save/Accept/Reject actions, and a link to the Cookie Policy. Sits above the fixed mobile nav |
| `frontend/src/components/legal/LegalPage.jsx` | **New.** Shared shell: review-status banner, "Change cookie preferences" button, cross-links |
| `frontend/src/components/legal/PrivacyPolicy.jsx` | **New.** Privacy Policy written only from verified code behaviour; every unverifiable/legal item is marked **⚠ needs professional review** (9 occurrences) — no compliance claims |
| `frontend/src/components/legal/CookiePolicy.jsx` | **New.** Cookie Policy: "no cookies" statement, full storage table (name/purpose/kind/expiry), how to change the choice, "no analytics installed" with the search that proves it, third-party content list |
| `frontend/src/App.jsx` | Mount `<ConsentBanner />`; render `privacy` / `cookies` routes |
| `frontend/src/lib/router.js` | `privacy: '#/privacy'`, `cookies: '#/cookies'` routes |
| `frontend/src/components/common/Footer.jsx` | Bottom bar now offers **Privacy Policy**, **Cookie Policy**, **Cookie preferences** (reopens the panel), Terms, Shipping & Refunds |
| `frontend/src/context/GardenContext.jsx` | `niva.location` is now read/written only when the **Preferences** consent is granted, and re-written the moment consent is granted; guest cart/wishlist deliberately untouched |

No backend code, schema or auth behaviour changed. No tracking was added. Nothing deployed.

---

## 4. Test results

**Backend** (`node test/*.test.mjs`, backend running on `:4000`) — **394 assertions, 0 failures**:

`auth-security` 27 ✓ · `checkout-integrity` 63 ✓ · `garden-service` 5 ✓ · `guest-api` 14 ✓ ·
`locations-api` 23 ✓ · `order-totals` 40 ✓ · `orders-api` 51 ✓ · `services-api` 41 ✓ ·
`tracking-api` 91 ✓ · `waitlist-api` 39 ✓

**Frontend:** `npm run lint` (oxlint) → **0 errors** (124 pre-existing warnings, unchanged);
`npx oxlint` on the 5 new/edited files → **0 warnings, 0 errors**; `npm run build` → **✓ built in
1.66 s**.

**Browser flows** (localhost:5173, live API):

| Scenario | Result |
|---|---|
| First visit | Banner shown; `niva.consent` absent; `niva.location` absent; `document.cookie === ""`; **0 tracker scripts** |
| Reject all | Record `{preferences:false, analytics:false}` saved; banner hidden; after reload still hidden; guest cart/wishlist still written (essential works) |
| Accept all (from footer → panel) | Record `{preferences:true, analytics:true}`; `niva.location` written immediately |
| Customise + Save (Preferences off) | Record updated; **`niva.location` deleted on withdrawal** |
| Page refresh | Consent persists; banner does not reappear; clean console |
| Login | `niva_token` stored, session restored; **consent record untouched by login/logout** |
| Logout | Token cleared, consent retained, banner does **not** come back |
| Cart + checkout **with Preferences rejected** | Added item → server cart → address → slot → COD → **order `D6BBD393` created** (₹248) — optional-consent rejection blocks nothing |
| Policy pages | `#/privacy` and `#/cookies` render; footer links and the in-page "Change cookie preferences" button work |
| Network watch | Only `fonts.*`, `images.unsplash.com` and first-party `/api` traffic — **no analytics/marketing requests before or after consent** |

---

## 5. Open decisions — legal / configuration (not decided by this task)

1. **Adoption of any analytics vendor** — requires lawful-basis review, DPA and a policy update;
   the registry in `consent.js` is the only place it may be wired in.
2. **Google Fonts self-hosting** — removing the `fonts.googleapis.com` request is the recommended
   hardening; needs a decision (adds font files) and re-audit of the Cookie Policy.
3. **Unsplash imagery** — decide whether to keep CDN images for seed/demo content or self-host.
4. **Retention schedule + account-deletion workflow** — none defined today; must be written and
   tested before publishing the Privacy Policy.
5. **DPDP Act 2023 wording**, grievance officer, response timelines — counsel must supply.
6. **AI-provider disclosures** (Leonardo / Hugging Face) — lawful basis and vendor terms for
   processing user photos.
7. **Frontend CSP/HSTS at the hosting layer** — verify what Vercel serves in production.
8. **Dead code removal** — `frontend/src/data/vendors.js` `urvana_*` localStorage module; the
   credential list and auth functions are gone (Batch B.1), so only unused prototype helpers remain
   for the seed scripts to import.
9. **Session migration (§2)** — schedule as its own change; do not ship cookies for auth before
   the CSRF phase lands.
