# NIVA — Complete Website Audit, Product Status & Future Scope

| | |
|---|---|
| **Audited by** | Claude (acting as Senior PM / Technical Product Analyst / QA Analyst) |
| **Audit date** | 2026-12-08 |
| **Live application** | https://niva-yssi.onrender.com/#/ |
| **Repository** | `main` @ `f057a3b` (working tree has an uncommitted `render.yaml` change and untracked files; none were touched) |
| **Type** | **Audit and documentation only.** No application code, database, environment variable, Git history, deployment or existing document was modified. Two new artefacts were created: this file and the folder `NIVA_AUDIT_SCREENSHOTS/` (16 images). |
| **Related** | `NIVA_PRD.md` v2.0 is derived from this audit (an earlier PRD was replaced). `NIVA_PRD_Presentation.pptx/.pdf` is built from that PRD. |

---

## 0. Read this first — scope, method, limitations

**Instruction gap.** The brief arrived truncated: it says *three* features are planned for the next stage, but only **Feature 1 (Society Borrowing & Lending)** and **Feature 2 (AI Garden Image Generation API)** were included. **Feature 3 was missing from the text I received.** It was later supplied as Razorpay payment integration and is analysed in `NIVA_PRD.md` §7.3 (code-read; not part of the original live inspection). The brief also did not name an output file, so I chose this one.

**What I actually did**

| Activity | How | Result |
|---|---|---|
| Open and scroll the live site | Headless Chromium (Playwright) against the deployed URL; scrolled every main page top to bottom; 28 routes at 1440 px, 8 routes at 390 px (mobile) | Done — §2 |
| Click navigation, footer, modals | Scripted clicks on nav, footer links, cart, auth modals, booking modal, search | Done — §2 |
| Open forms and inspect fields | Login, sign-up, vendor registration, admin login, service booking, Build It wizard | Fields/labels recorded. **No form was submitted.** |
| Image-upload UI test | Selected a 1×1 PNG and a `.txt` file in Build It step 6 (client only; the final "Generate" request was never sent) | Done — §4 |
| Broken-link check | Footer + nav + 28 hash routes, 4 unauthenticated API probes | Done — §2 |
| Source code | Frontend, backend routes/services, schema, migrations, tests, deploy config, adapters | Done — §3–§4 |
| Run backend/e2e tests | **Not re-run.** Recorded logs in `qa/` are from Oct–Nov 2026 (stale) and are cited only as history. | Limitation |

**What I could not inspect (no credentials; I did not create accounts, place orders, book services or submit anything).** Everything behind login: customer orders/profile/addresses/wishlist/server cart, checkout completion, order tracking, the **vendor portal** (every page redirects to *Vendor Log In*), the **admin console** (shows *Admin access* gate), community posting, **Lend & Borrow** content (gated by "Sign in to continue"), Build It generation and generation history, real email/payment/AI-provider behaviour. These are marked **Not verified** below and the code-level assessment is given separately. Loading spinners and server error states were not triggered (pages loaded fast; I did not induce failures).

**Source of truth.** The running app and its code. Existing documents were treated as claims to check (§8 lists where they are wrong).

---

## 1. Executive summary

- **Overall:** a substantial, real marketplace — public browsing, location-aware catalogue, vendor directory, service catalogue and booking UI, community — is live and works; the backend behind it is genuine (transactional orders, server-side pricing, ledger, role checks). Only **Cash on Delivery** can be used for real; online payments are built but switched off (`/api/orders/config` → `onlinePaymentsEnabled:false`).
- **Verified live working (9 of 36 features):** public browse/search/filter/detail, location picker, vendor directory, guest cart, Build It wizard UI, policy pages, mobile layout, security headers/API guards, health/deployment.
- **Not working or unusable as shipped (3):** Build It AI generation, online payments, email-dependent flows (password reset / verification).
- **Partial / UI-only (9):** My Garden, community extras, vendor analytics, payouts, refunds, services (no payment), newsletter, help/policy content, community feed.
- **Not verified live (15):** every authenticated flow — code looks sound and has automated tests, but I did not exercise them live.
- **Biggest product risks seen on the live site:** 25 of 29 public vendors are obvious test records ("Ramesh Plant Depot <number>"); the home hero advertises "4.9★ Rated by 12,000+ Society Residents" and "14-Day Free Replacement" with nothing in the product to support either; "My Garden" shows a developer's sample profile to every visitor; policy text contradicts itself and describes features (claims, invoices, replacement) that do not exist.
- **Build It:** UI and backend are real and not mocked, but **no AI image has ever been generated through this deployment as far as this audit can tell**: no provider key exists in the repo, local env or deploy blueprint, and the route returns `503 AI_NOT_CONFIGURED` without one. The live key state could not be read without logging in. Details §4.

---

## 2. Live website inspection report

Screenshots are in `NIVA_AUDIT_SCREENSHOTS/` (file names given in brackets).

### 2.1 Navigation inventory (as observed)

- **Header (desktop):** NIVA logo · *Delivery location* picker (default **ATS Village**, no selection required) · search box · **Shop** (Plants, Seeds, Pots) · **Inspo** (Vendors, Community) · **Sell** (vendor-portal entry) · **Build** (Build It) · **Garden** (My Garden, Services) · account icon (Log In / Sign Up) · wishlist heart · cart (₹ total).
- **Header (mobile 390 px):** logo, search, wishlist, cart; bottom bar **Explore · Inspo · BUILD · Garden · Account**.
- **Footer:** Shop (Plants, Seeds, Pots & Supplies) · Grow (Build My Garden, My Garden, Plant Care, Plant Doctor) · Services (Gardener, Garden Setup, Maintenance) · Community (NIVA Community, Become a Vendor) · Help (Track Order, Shipping & Returns, FAQs, Contact) · newsletter box · legal line (Privacy Policy, Cookie Policy, Cookie preferences, Terms, Shipping & Refunds) · "© 2026 NIVA Living Technologies Pvt. Ltd.".
- **User roles visible:** customer (modal login), vendor (`#/vendor/login`, `#/vendor/register`), admin (`#/admin/login`, door says "admin-only").

### 2.2 Page-by-page table

| Page / Section | Visible elements | Available actions | Observed behaviour | Issues |
|---|---|---|---|---|
| **Home** `#/` [01, 02] | Hero ("Grow a little wild."), trust strip, collections ("What are you looking for?": Indoor, Balcony, Flowering, Low Light, Pet Friendly, Air Purifying, Herbs & Seeds, Beginner), "Build your garden." CTA band, Trending Plants (4), Garden Inspiration & "Shop The Look", Doorstep Garden Care & Installation, Gardens & Plant Exchange Near You, value-prop strip, footer. Page height ≈ 5,850 px | Explore Plants, Get Garden Ideas, Build My Garden, collection tiles, plant cards, service cards, society card | Loads, no console errors, no failed requests | Hero badge **"4.9★ Rated by 12,000+ Society Residents"** and **"14-Day Free Replacement"** are hard-coded (`HeroSection.jsx:94`) with no backing data; "4h Delivery" badge is static; "NIVA Care – monthly gardener visits" strip promises an unbuilt subscription |
| **Shop** `#/plants`, `#/seeds` [03] | Sort (Most Popular, Highest Rated, Price ↑↓, New), tabs Plants / Seeds / Pots, filter panel (category, max price ₹2000, sunlight, care level, Pet Safe, NASA Air Purifier, Delhi Summer Survivor), plant cards with **Add** buttons | Filter, sort, search, Add to cart, open detail, wishlist heart | Works. Search "zzzzqq" → "Showing 0 plants · No exact match found · Clear All Filters" (good empty state). Seeds tab: "Showing 5 seed packs" with a seed-type filter (Herbs, Vegetables, Flowers, Microgreens) | None observed |
| **Plant detail** `#/plants/<uuid>` | Opens detail view from card click or deep link | Add to cart, vendor info | Deep link resolves | Not exercised further |
| **Vendors** `#/vendors` [04] | "Plant stores near you — 29 local vendors", sort (Nearest, Top Rated, Most Plants, Open Now), vendor cards with distance, rating, plant count, "Delivers", View Store; "Services from NIVA partners"; "Run a plant nursery or store?" CTA | Sort, View Store, book a service | Works; real distances shown (e.g. 3.33 km) | **25 of 29 vendors are test data** named *Ramesh Plant Depot 17919…* (API `/api/vendors`); only 4 look real (Green Leaf Nursery, The Potting Shed, Urban Plants Co., Garden House) |
| **Services** `#/gardener` [05] | "NIVA Guaranteed Services — Urban Gardening & Installation Services", How booking works ("Pay after the service is done — no advance", slot confirmed by vendor, price validated), service cards: Plant Consultation (₹199, 30 min), Repotting & Soil Refresh, Pruning & Plant Grooming, Plant Care Visit (₹399/60 min), Pest Control, Balcony Garden Setup (₹1,499, 2–3 h) … each with **Book Slot** | Book Slot → 4-step modal: Date & Time (Today Express + 7 days, slots 09:00–17:00) → Location → Notes → Confirm | Booking modal renders with correct vendor/price. **Not submitted.** Modal says **"Free cancellation up to 2 hrs before the slot"** | Footer Help says service bookings can be cancelled "up to 12 hours before the slot" — **contradiction**. Booking modal stays open when the hash route is changed by URL (observed under automation) |
| **Community** `#/community` [06] | "The Plant Lovers Circle", tabs: For You, Inspiration, ATS Village Club, **Lend & Borrow**, Plant Q&A & Doctor, Community Challenges; "The feed is quiet — share the first balcony photo"; Resident Club card; "30-Day Balcony Green Challenge" | Share Balcony Setup, Enter Society Lounge, Join Challenge | Empty feed (no posts) | Challenge/RSVP are browser-state only (code); feed is empty so community appears abandoned |
| **Lend & Borrow** (tab in Community) [07] | Heading "Lend & Borrow — Lend a tool, borrow a planter, or offer cuttings to the neighbours in your society." + "Sign in to continue" | Sign in | Gated for guests; API `/api/lend/listings` → 401 without token | Content not inspected (login required) |
| **Explore / Inspo** `#/explore`, `#/inspo` | "Explore Green Living" filters (All, Indoor, Outdoor, Beginner Friendly, Unkillable, Pet Safe, Air Purifier, Under ₹499), 28 catalogue varieties, "Apartment Garden Transformations", "Popular Gardening Services", Browse Lookbooks | Filter, Add, Browse Lookbooks | Works. `#/inspo` renders the Community page (legacy alias) | Lookbooks are static data (code) |
| **Build It** `#/builder` [08, 16] | 7-step wizard: 1 Where (7 spaces), 2 Sunlight (5), 3 Size (4), 4 Time (3), 5 Style (7), 6 Photo, 7 Budget (4); progress bar; sample-space buttons | Select options, upload photo or pick sample, Continue/Back, Generate | Wizard fully navigable as a guest. Step 6 blocks Continue without a photo ("Add a photo of your space…"). Upload accepts PNG; **also accepts a `.txt` file** and shows "Photo ready" [09] | No sign-in prompt until after all 7 steps; no client-side file validation. Generation itself **not run** (§4) |
| **My Garden** `#/garden` [10] | **"Shally's Balcony Garden @shallysgarden — ATS Village, Sector 93A, Noida · 3 Active Plants · Avg Health 93% · Care Plus Member"**, plants "Monty / Sanju / Lata", Water/Nutrients buttons, tabs: Growth Journal, Achievements (3/7), Care Subscription (Care Plus), AI Design History | Water All, Add Your Plant, tab switching | Shows the **same sample profile to a logged-out visitor** (static data) | Presents fake personal data/membership as if real; developer's name exposed; none of it persists |
| **Wishlist** `#/wishlist` [11] | Blank page body with header and footer only | — | Empty main area, no message | Missing guest empty-state/login prompt |
| **Cart** (drawer) `#/cart` | Opens Shop with cart drawer; guest add shows badge "1 ₹248" | Add, open cart | Guest cart works | — |
| **Checkout** `#/checkout` | Opens Shop + **login modal "Welcome back"** | Log In / Create account / Vendor portal | Correctly requires login; order **not placed** | — |
| **Orders** `#/orders` [12] | "Your order history lives here — Log in to see your orders, track deliveries and **download invoices**." | Log In | Guest gate | **Invoices do not exist anywhere in the code** (only this sentence) |
| **Profile** `#/profile` | Blank body (like wishlist) | — | Needs login | Same as wishlist |
| **Auth modal** [13] | Login: email, password, Forgot password?, Show password, Create an account, Vendor portal link. Sign-up: Full name, Phone (optional), Email, Password | Not submitted | Fields and links render | Forgot-password promises "a reset link has been sent" regardless of whether email is configured; blueprint sets email provider `disabled` (live value not readable) |
| **Vendor login** `#/vendor/login` | "Vendor Log In — Manage your store, products, orders and customers", email/password, Create vendor account, Customer? Log in here | Not submitted | Guard works: `#/vendor`, `/products`, `/orders`, `/earnings` all redirect here | Vendor portal interior not inspected |
| **Vendor register** `#/vendor/register` [14] | Store name, Owner name, Email, Password, Phone, WhatsApp, Shop address, Area, City, Pincode, optional service checklist (Plant Care, Repotting, Pruning, Pest Control, Balcony/Terrace Setup, Garden Maintenance, Plant Consultation, …), Create my store | Not submitted | Renders; same on mobile | No bank/KYC fields (consistent with code) |
| **Admin** `#/admin`, `#/admin/login` [15] | Admin shell sidebar (Dashboard, Orders, Plants, Vendors, Customers, Payments, Settlements, Categories, Community, Settings) behind an "Admin access" gate; login door with placeholder `admin@niva.com` | Go to Admin Login | Guard works for guests; API `/api/admin/stats` → 401 | Interior not inspected; placeholder reveals the admin address convention (low) |
| **Privacy / Cookie policy** `#/privacy`, `#/cookies` | Full policy text; cookie banner with Reject all | Read | Render | **Both pages publicly display an internal "⚠ Needs professional review" note** (legal text still a draft) |
| **Footer Help** | Shipping & Returns, FAQs, Contact open a text panel on Home; **Terms opens the Contact panel**; Track Order → `#/orders`; Plant Doctor → Community; Plant Care/Garden Setup → booking modal | Click | No link is broken (no 404) | **No Terms page exists**; "FAQs" is one sentence, no FAQs; "Start a claim from Track Order" refers to a feature that does not exist; Shipping says "14-day transit guarantee across Noida, Delhi NCR, Bengaluru & Mumbai" |
| **Unknown route** `#/nonexistent-page` | Renders Home | — | No 404 page | Silent fallback (low) |
| **Newsletter** (footer) | Email + Subscribe | Subscribe (not clicked) | Code shows button turns to "Welcome aboard" with no network call | Email is discarded |
| **Mobile 390 px** (8 routes) [02, 16] | Bottom nav, stacked layouts | — | **No horizontal overflow** on any tested route | Not tested: tablet, landscape |

**Console/network:** 0 console errors/warnings and 0 failed (≥400) requests on all 36 page loads.
**Security headers observed:** `Content-Security-Policy`, `Strict-Transport-Security` (1 year), `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy: no-referrer`.
**Unauthenticated API probes:** `/health` → `{"ok":true,"db":"up"}`; `/api/admin/stats`, `/api/my-plants`, `/api/lend/listings`, `/api/garden/recreate`, `/api/garden/generations` → 401; `/api/orders/config` → `{"onlinePaymentsEnabled":false,"demoPaymentsEnabled":false,"provider":null}`; `/api/plants` → 24 plants; `/api/locations/cities` → Bengaluru, Greater Noida West, Gurugram, Mumbai, Noida.

---

## 3. Source-code findings (summary)

- **Frontend:** React 19 + Vite 8 SPA, hash routing (`frontend/src/routes.js`, `lib/router.js`), one `GardenContext`, three "chromes" (customer, vendor shell, admin shell).
- **Backend:** Express 5 (`backend/src/app.js`, 23 route modules incl. auth, plants, vendors, orders, payments, webhooks, services, community, lend, garden, admin, settlements), raw `pg`, Socket.IO (lend chat), JWT HS256 (7-day) with `token_version` revocation, bcrypt, helmet CSP, per-account rate limiters (in-memory), S3/local storage adapter with signed private-image links.
- **Database:** PostgreSQL, schema `database/schema/schema.sql` + checksummed migrations (explicit, not on boot). Money tables: `orders`, `order_items`, `order_events`, `vendor_ledger_entries` (immutable), payouts, refunds. Lend tables: `lend_listings`, `lend_requests`, `lend_conversations`, `lend_messages`. AI table: `garden_generations`.
- **Order & money logic (code-read):** server-side pricing; one order per vendor; idempotency by `client_reference`; stock locked in a transaction; 8-state lifecycle; customer cancel only in `pending`/`accepted`; commission default 10 % per vendor (admin-editable); ledger sale/commission entries; payouts are admin-created records — **no bank details, no transfer**.
- **Integrations:** Razorpay (adapter + webhook, disabled live), mock payment provider (non-production), Resend email (provider `disabled` in blueprint), Leonardo + Hugging Face (AI, keys unset in blueprint), S3-compatible storage.
- **Tests:** 25 backend suites and Playwright e2e exist; recorded results are old and were not re-run (§0).

---

## 4. Build It — detailed audit

### A. Existing UI functionality (observed live + code)
- Page exists (`#/builder`, `GardenBuilder.jsx`); entered from 6 places (hero, home CTA band, navbar *Build*, mobile bottom nav, footer, empty cart).
- **Garden styles are selectable** — 7: Minimalist Zen, Lush Tropical, Urban Jungle, Vibrant Floral, Japanese Bonsai & Zen, Rustic Cottage Herbary, Architectural Modern (`data/categories.js`). Plus space (7), sunlight (5), size (4), time (3), budget (4).
- **Upload works as a UI**: file picker → preview + "Photo ready"; step 6 blocks without a photo. Three sample "standard apartment" photos can be used instead.
- Result screen (progress stages, error + Retry, image + Download/Regenerate, curated bundle with live-catalogue prices, Add to Cart, Book Installation) and a history tab (My Garden → AI Design History) exist.
- **Defects:** a `.txt` file is accepted (no client-side type/size check); login is demanded only at the end; the "AI Recreated — The AI has recreated your exact space…" banner is shown even while generating or after a failure (`GardenBuilder.jsx:871,881`); stage messages are timer-driven, not real progress; "Free delivery to your society included" is static text that conflicts with the ₹99 delivery rule.

### B. Existing backend functionality (code-read)
`POST /api/garden/recreate` (`garden.routes.js`): auth → rate limit 5/hour/user → multer memory upload (≤ 5 MB; JPEG/PNG/WebP/GIF/AVIF) → magic-byte check → answers sanitised → reference photo stored privately → provider call → result stored privately → DB row → `201` with a 1-hour signed link. Plus history endpoints (`GET/POST/DELETE /api/garden/generations`). Provider adapters: **Leonardo** (init-image → presigned PUT → generations → poll, 150 s) primary, **Hugging Face** `FLUX.2-klein-9B` via `fal-ai` fallback (180 s). Style and answers reach the AI only as text lines in the prompt (`promptBuilder.js`), as ids such as `tropical`, `3000-5000`.

### C. Missing or broken AI integration — what prevents generation
1. **No credentials anywhere.** Neither `LEONARDO_API_KEY` nor `HF_TOKEN` is in the repo, the local `backend/.env`, or `render.yaml` (both `sync: false`, "leave unset for the honest AI-not-configured state"). With neither set the route returns **`503 AI_NOT_CONFIGURED`** (`garden.routes.js:51-56`) and the UI shows "We couldn't recreate this space". → *Most likely cause of the reported failure.*
2. **Live state unobservable** without a login (route returns 401 to guests). A key could be set on Render without being visible in the repo.
3. **If keys are set:** provider errors collapse into a generic `502`; `AI_QUOTA_EXHAUSTED` is handled in the UI but never emitted by the backend; storage is written *before* the AI call, so a missing `S3_BUCKET` fails first; client timeout (180 s) is shorter than the server's worst case (~330 s).
4. **Real-API behaviour never verified:** Leonardo Phoenix + `init_image_id` + `alchemy`, and the HF model/provider combination, were never run against the real services here (no paid API calls, per the brief).

**Evidence of what ran:** `garden-service` unit tests 5/5 pass (providers mocked); `LeonardoProvider` against the repo's local mock server returned success (proves call sequencing only); with no key it returns "LEONARDO_API_KEY is not configured". **No end-to-end generation was achieved or claimed.**

### D. Future AI image-generation work
See §7.2 — the planned Future Feature 2, including what already exists.

---

## 5. Part 1 — What has already been built

Statuses (only these four): **Completed and working** · **Partially implemented** · **Implemented but not working** · **Not verified**.
"Verification" states exactly what was done. *Live* = observed on the deployed site during this audit. *Code* = source read. "Tests exist" = automated tests in the repo, **not re-run**.

| # | Feature | What is actually built | Evidence | Verification | Status |
|---|---|---|---|---|---|
| 1 | Location & society selection | City/society picker (default ATS Village); location data; coverage rules scoping products by vendor city and services by service area | Header picker; `GET /api/locations/cities` (5 cities); `location/coverage.js` | Live: picker + cities API. Code: coverage. Delivery-block behaviour not exercised | Completed and working |
| 2 | Catalogue browse, search, filter, sort, detail (Plants/Seeds/Pots) | DB-backed catalogue, 24 plants live, filters, sort, empty state, detail deep link | `#/plants`, `#/seeds`, `GET /api/plants`, `plants.routes.js` | Live: browse, filter, search "zzzzqq" empty state, detail `#/plants/<uuid>` | Completed and working |
| 3 | Vendor directory | 29 vendors with distance/rating/open-now/sort | `#/vendors`, `GET /api/vendors` | Live observed. **Data quality issue** (25 test vendors) tracked in Part 2 | Completed and working |
| 4 | Vendor storefront | Per-vendor page, deep-linkable | `VendorStorefront.jsx`, `#/vendors/:slug` | Code only; not opened in this audit | Not verified |
| 5 | Guest cart | Add to cart, badge/total, drawer | `GardenContext.jsx`; header badge "1 ₹248" | Live: add + badge | Completed and working |
| 6 | Wishlist, saved addresses, server cart (logged in) | Account-scoped endpoints; guest cart merge | `/api/account/cart|wishlist|addresses`, `account.routes.js` | Code only (login). Guest `#/wishlist` renders blank (see Part 2) | Not verified |
| 7 | Sign-up / log-in / session | Modal forms, JWT, bcrypt, revocation (`logout-all`) | AuthModal fields observed; `auth.routes.js`, `middleware/auth.js` | Live: fields render. No account created. Tests exist | Not verified |
| 8 | Password reset & email verification | Token flows + Resend adapter | `auth.routes.js` (`/forgot-password`, `/reset-password`, `/verify-email`); `render.yaml` `EMAIL_PROVIDER` | Code: provider `disabled` in blueprint, so no email is sent while the endpoint still answers "reset link has been sent". Live env not readable | Implemented but not working |
| 9 | Checkout & order placement | Per-vendor split, server-side pricing, delivery/discount/installation rules, stock locks, idempotency | `POST /api/orders`, `orders.routes.js`, `pricing.js` | Live: guest checkout opens login. Order not placed. Tests exist | Not verified |
| 10 | Cash on Delivery | Only live payment mode; completion marks paid | `/api/orders/config` | Live: config endpoint. No order placed | Not verified |
| 11 | Online payment (Razorpay) & mock provider | Adapter, order init, signed webhook, verify, refund; mock provider for non-production | `payments.routes.js`, `webhooks.routes.js`; live `onlinePaymentsEnabled:false` | Live: disabled confirmed. Code: complete. Never run against Razorpay here | Implemented but not working |
| 12 | Order tracking, lifecycle, cancellation | 8 states, timeline, customer cancel in pending/accepted | `orders/lifecycle.js`, `#/orders/<id>` | Code only (login). Tests exist | Not verified |
| 13 | Vendor registration & approval gate | Registration form → `pending` → admin approve/reject/suspend | `#/vendor/register`, `POST /api/vendors` | Live: form fields observed, not submitted | Not verified |
| 14 | Vendor portal | Dashboard, products/inventory, orders, enquiries, reviews, store profile, settings, installers, services, earnings | `VendorShell`, `/api/vendors/me`, `/api/my-plants`, `vendor-me.routes.js` | Live: every route redirects to Vendor Log In (guard works). Interior not inspected | Not verified |
| 15 | Vendor analytics page | Page exists; store/product views hard-coded to 0 | `vendor-me.routes.js` (`storeViews`, `productViews` = 0) | Code only | Partially implemented |
| 16 | Commission ledger & vendor earnings | Immutable ledger (sale +, commission −), snapshotted % (default 10), read-only earnings | `services/finance.js`, `vendor_ledger_entries`, `/api/vendors/me/earnings` | Code only; tests exist | Not verified |
| 17 | Vendor payouts | Admin reserves available balance, sets processing/paid/failed. No bank details, no transfer | `settlements.routes.js`, `finance.js` | Code only | Partially implemented |
| 18 | Refunds & reconciliation | Admin-initiated full/partial refund with ledger reversal; reconciliation report; no automatic refund on cancel | `payments.routes.js`, `reconciliationReport` | Code only | Partially implemented |
| 19 | Admin console & audit log | Dashboard, orders, plants, vendors, users, categories, community, payments, settlements; audit trail | `admin.routes.js`, `adminAudit.js`, `#/admin/*` | Live: gate + 401 on API. Interior not inspected | Not verified |
| 20 | Waitlist for uncovered areas | Capture + admin management | `waitlist.routes.js` | Code only | Not verified |
| 21 | Gardening services & booking | Service catalogue, vendor services/areas/slots, 4-step booking modal, lifecycle, per-day caps. **No payment, commission or notifications** | `#/gardener`, `services.routes.js` | Live: catalogue + booking modal observed, not submitted | Partially implemented |
| 22 | Reviews & vendor enquiries | Product/vendor/service reviews; enquiry inbox | `reviews.routes.js`, `enquiries.routes.js` | Code only | Not verified |
| 23 | Community feed | Posts, likes, comments, moderation persisted | `community.routes.js` | Live: feed empty, posting not tested | Partially implemented |
| 24 | Community extras & lookbooks | RSVP, challenges, Explore lookbooks held in browser state / static data | `CommunityView.jsx`, `mockData.js`; "Join Challenge" | Live observed UI; code shows no backend | Partially implemented |
| 25 | Lend & Borrow (as currently coded) | Society-scoped listings, requests, accept/decline/cancel, DM chat | `lend.routes.js`, `lend_*` tables, `LendBorrowExchange.jsx`, Socket.IO | Live: sign-in gate only. Tests exist. **Treated as future scope (§7.1); not independently verified live** | Not verified |
| 26 | Build It — wizard, styles, upload UI | 7-step wizard, 7 styles, upload/preview, sample photos, step gating | `#/builder`, `GardenBuilder.jsx` | Live: walked steps 1–6, upload tested (PNG and `.txt`) | Completed and working |
| 27 | Build It — AI generation backend | Real endpoint + Leonardo/Hugging Face adapters + storage + history | `garden.routes.js`, `GardenGenerationService.js`, `LeonardoProvider.js`, `HuggingFaceProvider.js` | No key in repo/env/blueprint → `503 AI_NOT_CONFIGURED`; unit tests with mocks pass; **no real generation achieved**; live key state unknown | Implemented but not working |
| 28 | Build It — result, bundle, history | Result view, curated bundle at live prices, add-to-cart, installation booking, per-user history | `GardenBuilder.jsx`, `GardenHistory.jsx`, `/api/garden/generations` | Code only (needs login + generation) | Not verified |
| 29 | My Garden dashboard | Static sample profile, plants, journal, badges, "Care Plus" subscription | `#/garden`, `USER_INITIAL_GARDEN`/`SUBSCRIPTIONS_DATA`; `user_garden_plants` table unused by any API | Live: sample profile shown to guests. UI-only | Partially implemented |
| 30 | Newsletter subscribe | Button flips to "Welcome aboard"; no request sent | `Footer.jsx` `joinNewsletter` | Code read | Partially implemented |
| 31 | Privacy & Cookie pages, consent banner | Full text, cookie banner with Reject all | `#/privacy`, `#/cookies` | Live observed. Note: pages show internal "Needs professional review" text | Completed and working |
| 32 | Help content | Shipping/Returns/FAQ/Contact as text panels; no Terms page; Terms link shows Contact | `Footer.jsx` `INFO_PANELS` | Live: clicked each | Partially implemented |
| 33 | Responsive/mobile layout | Bottom nav, stacked layouts | 8 routes at 390 px | Live: no horizontal overflow | Completed and working |
| 34 | Security headers & API guards | CSP, HSTS, nosniff, frame, referrer; protected endpoints return 401 | Live response headers; 5 endpoint probes | Live observed | Completed and working |
| 35 | Deployment & health | Single-origin Render service; `/health` checks DB | `GET /health` → `{"ok":true,"db":"up"}` | Live observed | Completed and working |
| 36 | Private image storage & signed links | S3/local adapter, owner-scoped expiring links, magic-byte validation | `storage/*`, `imageAccess.js`, `upload.js` | Code only; tests exist; bucket state unknown | Not verified |

**Tally:** Completed and working **9** · Partially implemented **9** · Implemented but not working **3** · Not verified **15** (36 features). *Update: Razorpay online payment (one of the three) is treated as a future improvement in `NIVA_PRD.md` §7.3, so the MVP tally there is 9 / 9 / 2 / 15 across 35 features.* *Not verified ≠ broken: it means I could not exercise it live.*

---

## 6. Part 2 — What is left to complete the existing MVP

*(Future Features 1–3 excluded. Build It items below are existing-UI honesty fixes only; the AI integration itself is §7.2.)*

| ID | Module | Current status | Exact missing functionality | Why it matters | Required completion work | Priority |
|---|---|---|---|---|---|---|
| M1 | Live catalogue / vendors | 25 of 29 public vendors are test records (*Ramesh Plant Depot <number>*) | Test data not purged; no production data hygiene | Customers see fake stores in the main directory; destroys trust | Remove or archive test vendors/listings from the live database via the approved admin/DB process; add a guard against test-pattern names in production | **Critical** |
| M2 | Public claims | Unsupported claims shown | "4.9★ Rated by 12,000+ Society Residents", "14-Day Free Replacement/Guarantee", "NIVA Care – monthly gardener visits", "download invoices", "Start a claim from Track Order", "Free delivery to your society included", "14-day transit guarantee across Noida, Delhi NCR, Bengaluru & Mumbai" | Consumer-protection and trust risk; features behind the claims (replacement, claims, invoices, care subscription) do not exist | For each claim: either build the underlying capability or remove/reword the copy; source any rating from real data | **Critical** |
| M3 | Policy content | Contradictory / incomplete | Service cancellation "2 hrs" (booking modal) vs "12 hours" (footer); order cancellation "before dispatch" vs code (customer can cancel only pending/accepted); no Terms page (link opens Contact); FAQs have no content; Privacy/Cookie pages show internal "Needs professional review" notes | Users cannot know the real rules; draft legal notes are public | Decide the true rules, make UI/policy/code agree, publish Terms, write FAQs, complete legal review and remove drafting notes | **High** |
| M4 | Notifications | Not built | No order-placed/accepted/status or booking notifications to customers or vendors (only account emails exist, and email is disabled) | Vendors must poll their dashboard; customers get no updates; orders will be missed | Enable an email provider, send order/booking events (vendor + customer), verify delivery | **High** |
| M5 | Email-dependent accounts | Implemented but not working | Provider `disabled`; forgot-password reports "reset link has been sent" though nothing is sent; verification gate off | Locked-out users cannot recover accounts | Configure + verify the email provider (sender domain), test reset and verification end to end; until then state honestly that reset is unavailable | **High** |
| M6 | My Garden | UI only, fake data | Sample profile ("Shally's Balcony Garden", Care Plus) shown to everyone; nothing persists; no API | Misleading; exposes a developer's name; implies a subscription that does not exist | Either hide the page behind "coming soon", or persist plants/care per account (existing `user_garden_plants` table is unused) | **High** |
| M7 | Payments | COD only live; online disabled | No verified online payment path; COD commission settlement undefined (per the code, the vendor collects the cash and the ledger releases the vendor payable when a COD order completes — the direction of settlement/commission collection is not defined) | Money handling for the only live payment mode is unresolved | Decide pilot policy (COD-only vs online); define how commission is collected on COD; if online is needed, complete sandbox → live verification of Razorpay checkout, webhook, refund | **High** |
| M8 | Returns / refunds | Manual only | No return/claim/replacement request flow; refunds admin-initiated; no refund when a paid order is cancelled | Needed to honour any guarantee shown in M2 | Build a claim workflow (or remove the guarantee) and auto-trigger refund on cancel of a paid order | **High** |
| M9 | Verification of logged-in journeys | Never exercised live | Customer checkout→tracking, vendor portal, admin console, lend, community posting were not run on the deployment | 15 features are "Not verified" | Run a UAT pass with authorised test accounts on staging/live; record results; re-run backend and e2e suites | **High** |
| M10 | Operations readiness | Unverified | Backups, restore drill, monitoring/alerts; `render.yaml` has uncommitted edits; live env vars (keys, storage bucket, email) unconfirmed | A production incident would be unrecoverable or invisible | Verify scheduled backups + one restore, add monitoring, commit/review blueprint, document live env checklist | **High** |
| M11 | Build It — UI honesty | Defective states | Result banner claims "AI recreated your space" regardless of outcome; sign-in only after 7 steps; no client file validation (`.txt` accepted); entry points still shown when AI is not configured | Users spend effort then hit a contradictory failure | Show the banner only on success; prompt sign-in at start (keep answers); validate type/size before upload; hide or label the feature when unconfigured | **Medium** |
| M12 | Vendor analytics | Shows zeros | Store/product views hard-coded 0; no tracking | Vendors read zeros as "no interest" | Hide the page or implement real view tracking | **Medium** |
| M13 | Newsletter | Fake success | Email discarded; button says "Welcome aboard" | Misleads users; collects nothing | Wire to a real list or remove the box | **Medium** |
| M14 | Guest empty states & routing | Blank / silent | `#/wishlist` and `#/profile` show an empty page to guests; unknown routes silently show Home; booking modal can persist across route changes | Dead-end screens, confusing navigation | Add login prompts/empty states, a 404 view, close modals on route change | **Medium** |
| M15 | Services scope | Partial | No payment/commission/notification; footer promises differ from modal | Revenue not captured; partners get no alerts | Follows M3/M4; payment/commission only if decided in M7 | **Medium** |
| M16 | Rate limiting & session storage | Known limits | Limiters are in-memory (not shared across instances); JWT stored in `localStorage` | Weakens abuse protection if scaled out | Shared limiter store before multi-instance; consider httpOnly cookies | **Medium** |
| M17 | Admin login placeholder | Info leak (minor) | Placeholder `admin@niva.com` | Reveals admin address convention | Use a neutral placeholder | **Low** |
| M18 | Documentation accuracy | Out of date | e.g. `docs/NIVA-COMPLETION-AUDIT.md` says "no magic-byte sniffing", "no revocation", "no email provider", all contradicted by code (§8) | Misleads engineers/reviewers | Correct or archive stale documents | **Low** |

---

## 7. Part 3 — Future scope (documented separately from the MVP)

### 7.1 Future Feature 1 — Society Borrowing and Lending System

**Important:** the brief says to treat this as future scope unless implementation is independently verified. I inspected the code: **a substantial first implementation already exists in the repository** (routes, tables, UI, tests), but I could **not** verify it live (the tab asks guests to sign in). So it remains future scope in this document, with the existing code recorded below as a head start.

| Planned capability | What the code already does | Gap to the plan | Evidence |
|---|---|---|---|
| Residents list items they will lend | Create/edit/delete listing with title, description, image; status `available → requested → reserved → completed` | None for basic listing | `POST/PATCH/DELETE /api/lend/listings`, `lend_listings` |
| Others browse available items | Society-scoped list with filter all/available/mine | List is capped at 100 rows; no search, category or pagination in the route | `GET /api/lend/listings` |
| Send borrowing requests | One pending request per user per listing, with message | None for basic request | `POST /api/lend/listings/:id/requests`, `lend_requests_pending_uidx` |
| Owner approves / rejects | Accept (declines other pending requests, reserves item) and decline; requester can cancel; row-locked transactions | None | `POST /requests/:id/accept|decline|cancel` |
| **Track borrowing duration** | **Not built** — no start/due date or duration columns | Pickup date, due date, extension, reminders | `lend_requests`/`lend_listings` schema |
| **Track return status** | Only listing status `reserved`/`completed`; no return confirmation by both parties, no overdue state | Return workflow, overdue handling, dispute path | `lend.routes.js` state machine |
| **Maintain borrowing history** | Request list shows statuses; no dedicated per-item or per-resident loan history | History view/export, ratings or reliability signal | `GET /api/lend/requests` |
| **Resident & society-based access control** | Listings are scoped server-side by `users.society_id`; chat is participant-only | **Society membership is self-declared**: the server accepts a claimed society id and writes it to the user's profile, so any account can join any society's lending pool; no verification, invite, admin approval, blocking, reporting or moderation | `resolveSociety()` in `lend.routes.js`; `users.society_id` |
| Safety | Conversation access limited to the two participants | Abuse reporting, blocklist, moderation queue, liability/terms for lent items | none found in the code read |
| Messaging | Per-listing DM over Socket.IO | Notifications for new requests/messages | `lend_conversations`, `lend_messages` |

**Dependencies:** a society-verification model (decision needed), notification channel (M4), moderation policy, terms for peer-to-peer lending. Existing automated tests: `backend/test/lend-api.test.mjs`, `lend-socket.test.mjs` (not re-run).

### 7.2 Future Feature 2 — AI-Powered Garden Image Generation API

| Planned step | Current state | Remaining work |
|---|---|---|
| Integrate a working AI image-generation API | Two provider adapters coded (Leonardo primary, Hugging Face fallback); **no credentials; never run against the real services** | Obtain and configure credentials/plan and spend limits; run one real end-to-end generation; confirm model/endpoint behaviour (Phoenix + init image; FLUX.2 via fal-ai); keep only providers that pass |
| Pass uploaded image + selected style | Image sent as bytes; style sent as a text id (`Style: tropical`), without the style description | Send human-readable style/space descriptors; consider reflecting the recommended plants; tune `init_strength` for space preservation |
| Generate redesigned visualisation | Coded end to end, including fallback and private storage | Real error taxonomy (`AI_QUOTA_EXHAUSTED` is never emitted), one enforced time budget (client 180 s vs server ~330 s), alerting on quota/auth failure |
| Return and display the result | Signed 1-hour link, display, download, history | Truthful progress, success-rate and cost tracking |
| Operating conditions | 5 generations/hour/user, 5 MB upload | HEIC support/resize, in-flow consent for third-party processing (the privacy policy discloses it but flags it as needing legal review), retention policy |

### 7.3 Future Feature 3 — Razorpay payment integration

Supplied after this audit was written. The existing-code-versus-planned analysis (Payment Links adapter, webhook, refunds; gaps P1 to P11) is in `NIVA_PRD.md` §7.3. Status stays **Implemented but not working**: disabled live, no credentials, never run against Razorpay.

---

## 8. Existing documentation vs reality

- **Committed docs** (`docs/product/*`, 106 files, dated 2026-11-24/28) are generally candid: they label features "PARTIALLY IMPLEMENTED", mark My Garden "MOCKED / DEMO", and the AI feature "provider UNVERIFIED". Their gaps: no mention of the live test-data problem, the unsupported hero/guarantee claims, the contradictory cancellation rules, the fake newsletter, or the missing Terms page.
- **`docs/NIVA-COMPLETION-AUDIT.md` is stale/inconsistent**: it says "no magic-byte sniffing" and "no revocation" in one row while the code (`upload.js` `isValidImageBuffer`, `token_version`) has both; and "no email provider" while a Resend adapter exists.
- **`NIVA_PRD.md`** (repo root, v2.0) is derived from this audit and is untracked, so it is **not an independent baseline**. The independent baseline is `docs/product/`. (An earlier self-written PRD was deleted.)
- The four-report plan from the earlier gap-analysis request (`NIVA_PRD_GAP_ANALYSIS.md`, `NIVA_MISSING_REQUIREMENTS.md`, `NIVA_PRODUCT_AUDIT.md`, `NIVA_BUILD_IT_AI_AUDIT.md`) was **not produced**; this message replaced it. The material overlaps and can be split into those files on request.

---

## 9. Evidence log (what was run, read-only)

| Check | Result |
|---|---|
| Headless browser crawl of 28 hash routes (desktop) + 8 routes (390 px) | 0 console errors; 0 failed requests; no horizontal overflow on mobile |
| Interaction scripts: footer links, booking modal, search, guest cart, auth modals, Build It steps 1–6, upload UI | Observations in §2/§4; **no form submitted; no non-GET API request was made** by the upload test (verified) |
| `GET /health`, `/api/orders/config`, `/api/plants`, `/api/vendors`, `/api/locations/cities` | As quoted in §2 |
| `GET/POST` on 5 protected endpoints, no token | All 401 |
| `node --test test/garden-service.test.mjs` | 5/5 pass (mocked providers) |
| `LeonardoProvider` vs local mock server / without key | success vs mock only / "not configured" |
| Backend/e2e suites | **Not re-run** (stale logs from Oct–Nov 2026 exist in `qa/`) |
| Paid APIs / account creation / purchases / form submissions | **None** |
