# NIVA — Launch Readiness Report

**Date:** 2026-10-19 (last updated by the database, signup, login and account-recognition audit)  
**Audit updates:** 2026-10-21 — independent launch-blocker audit (*Phase 11*) followed by
database/authentication reliability fixes (*Phase 12*); 2026-10-22 — security/authorization
audit and responsive QA (*Phase 15*) and the final launch gate (*Phase 16*); 2026-10-26 —
independent re-audit against the current code (*Phase 17*, current verdict).  
**Verdict (2026-10-19, superseded):** Ready for a limited (single-society) launch. Every
customer-facing flow books, charges and ships against real database rows. Known gaps are
listed under *Remaining risks* — none block a controlled pilot.

**Verdict (2026-10-21, superseded by Phase 16):** **Not launch-ready.** The flows described below are real and
none of them regressed, but this audit found five launch gates (B1–B5 in *Phase 11*): live
seeded admin credentials, simulated payments that are recorded as *paid*, no database backups
whatsoever, no delivery-area enforcement on product orders, and no email-verification /
password-reset / token-revocation path. A controlled internal pilot is still possible; opening
signups to the public is not.

**Phase 12 (2026-10-21):** the authentication/database reliability pass fixed the code behind
B1 — the seed no longer creates or promotes a default admin, and the operator script that
replaces it was itself broken and is now fixed and tested. **The existing `admin@niva.com` row
in this database still accepts the published password**; rotate or delete it before any
non-local deployment.

**Phase 13 (2026-10-21):** checkout/payment integrity pass. Test-mode online payments are no
longer recorded as `paid` (new `test` status; 14 historical fake payments corrected), live
online payment is refused instead of fabricated, concurrent duplicate checkouts replay the
same order, and simultaneous buyers of the last units can no longer oversell stock. B2 is
therefore closed at the “fake paid” level; the remaining work is a real gateway, not data
honesty.

**Phase 14 (2026-10-21):** tracking pass. Order and booking timelines are built only from
persisted events, the customer cancel button now comes from a server-computed flag (it used to
be offered on packed orders the API refused), simultaneous status writes can no longer append
duplicate events or double-restock, and a vendor “Reschedule” now moves the appointment to a
real new date and time instead of just relabelling it. Verified in the running app
(My Orders → Plant Orders / Services → Track Order / Track Booking) and against Postgres rows.

**Phase 15 (2026-10-22):** security/authorization audit plus a 7-viewport responsive sweep.
Verified by live probe: signup cannot mint an admin, customers cannot read another customer’s
order (403), guests get 401, uploads reject non-images, injection attempts return no rows, login
throttles to 429 after ten failures, and production boot refuses missing `ALLOWED_ORIGIN`, short
secrets and the dev fallback. The sweep found and fixed two layout defects (a clipped CTA at
320px and the footer sitting under the mobile bottom bar), a login modal that stayed pinned
across navigation, a stale order confirmation, one-tap order/booking cancellation (now two-step),
and vendor screens that fell back to demo data (including a fabricated “saved” profile) when the
API failed.

**Phase 17 (2026-10-26) — current verdict: NOT READY.** Every automated check was re-run from a
clean start and is green (394 backend checks, 35 end-to-end checks, 39/39 live API probes, 0 lint
errors, production build green), and the customer, vendor and admin API journeys were exercised
against Postgres rows again. The application layer still holds: per-row authorization, server-side
totals, stock locks and honest test payments all reproduced. The launch verdict does not change,
because the five gates below reproduced unchanged — the seeded `admin@niva.com` account still logs
in as admin (B0, proven by the e2e suite this run), there is still no backup/restore, payment
gateway, durable audit trail or account-lifecycle flow — and this pass found a new customer-facing
blocker: **a signed-out visitor can walk the entire checkout and only receives the raw API error
“Missing or malformed Authorization header.” with no sign-in prompt** (NF1). See *Phase 17*.

**Phase 16 (2026-10-22, superseded).** The application layer passes this gate:
customer, vendor and administrator journeys complete against real rows; authorization, totals,
stock and coverage checks hold; 394 backend checks, 35 end-to-end checks, lint and the production
build are all green. It is still **not** pilot-ready: the seeded `admin@niva.com` account logs in
as admin with its development password (B0), and the remaining gates are operational — no
backup/restore capability, no real payment gateway, no durable audit trail, no account
verification/reset/revocation, no migration ledger — so no pilot or public launch is claimed. See
*Phase 16* for the evidence and the exact pilot-enabling checklist.

---

## What was done

Across this effort the app was moved from "demo-grade" to "real": every number, price and
success state a customer sees is now produced by the backend, not fabricated in the client.

### Phase 3 — Real location
Location selection reads real societies/cities from Postgres. The app never claims a
delivery area it cannot serve.

### Phase 4 — Real orders
Order placement, pricing, totals and payment state are computed server-side. The client
never invents an order id, total or payment confirmation.

### Phase 5 — No fake success, no fabricated data
- **Lookbooks (InspoTeaser / InspoDetailModal):** bundle lines resolve against the live
  catalog before being offered. Lines with no catalog row show *Not in stock* and can never
  reach checkout (a single unorderable line used to fail the whole order server-side).
  The fabricated "8% bundle discount" was removed; the total is the live sum.
- **Trending / QuickDiscovery / category cards:** "Near You" and collection counts now come
  from the live catalog. Counts match what the grid actually renders; the unbacked *Rare*
  collection was dropped.
- **Seeds / Pots:** hidden from the shop, navbar and footer — they are static-only and would
  have poisoned checkout the same way. Only orderable plants are reachable.

### Phase 6 — Real services (this session)
Services were the last simulated surface: a fake "Gardener Dispatched 🛵" flow invented a
gardener (name, photo, phone), a live GPS ETA and a dispatch toast, while a complete real
booking API sat unused behind it.

- **Backend:** added public `GET /api/services` — the marketplace aggregate of every active
  service from every approved vendor, cheapest first, each carrying its vendor's service
  areas. Prices are the same rows the booking endpoint validates server-side.
- **BookingModal:** now submits to the real `POST /api/services/bookings`. Real date
  options (today + 7 days), the 9 slots the API accepts, the vendor's actual service areas,
  and the server's own error message surfaced on failure. Confirmation is honest: *"We've
  sent your request to <vendor>. Track it in My Orders → Services."*
- **ServicesView / Explore / ServicesTeaser / VendorsListView / GardenBuilder / Footer:**
  all render the real catalog (vendor, live price, duration, service area). The mock
  `SERVICES_DATA` is no longer rendered anywhere.
- **Removed:** the simulated `bookService` (invented gardener + fake GPS tracker) and the
  `GardenerTracker` component. Customers track genuine status in My Orders → Services.
- **Footer deep-links** now preset real catalog `serviceKey`s, not dead mock ids.

### Phase 6c — Waitlist for unserved societies (this session)
The one dead end left in the flow: a customer outside the four served sectors could pick
their location but nothing could be delivered or booked there, and their demand evaporated.

- **Coverage is now explicit and real.** `GET /api/services/coverage` derives the served
  areas from `service_areas` joined to approved vendors — so it can never claim an area no
  vendor reaches. It also reports a service total that must equal the public catalog, which
  the test suite asserts.
- **Public capture:** `POST /api/waitlist` (name + mobile + society, optional email) writes a
  real `waitlist_signups` row. It is unauthenticated on purpose — the people we cannot serve
  are the least likely to have an account — and guarded by a per-IP rate limiter.
- **Honest numbers, no invented scarcity:** the response carries a real queue position
  (count of earlier waiting signups for that society) and a real total, both computed by the
  server. A repeat signup for the same (phone, society) is recognised via a case-insensitive
  unique index and answered with "you're already on the list" rather than duplicated.
- **Where it appears:** the location selector (both for a listed-but-unserved society and for
  a society we don't even have on file — the customer types it, prefilled from their search),
  the Services page, and the Explore page. Unserved societies in the selector list are marked
  *Not served yet*.
- **Ops side:** `GET /api/admin/waitlist` (+ status filter, search, per-society waiting count)
  and `PATCH /api/admin/waitlist/:id`, plus a `waitlist` block in `/api/admin/stats` — so the
  captured demand is actionable instead of write-only.

### Phase 6b — GardenBuilder (this session)
The headline "Build My Garden" feature assembled bundles from static ids and pushed them
into the real cart — the same checkout-poisoning bug fixed in the lookbooks, plus a
fabricated "Save 18%" discount.

- Bundle lines now resolve against the live catalog (`lib/catalogResolve.js`). Only
  orderable lines count toward the total and reach the cart; pots, soil and stands (which
  have no catalog row) show *Not in stock — not included in your bundle*.
- Live prices replace the static ones (e.g. Monstera is charged at the DB's ₹799, not the
  mock ₹699; Golden Pothos at ₹199, not ₹249).
- The invented 18% discount and struck-through "original" price were removed.
- The *Add to Cart* button is disabled when nothing in the bundle is orderable.

### Phase 7 — No unnecessary right-side popups (this session)

There is no toast library in the project. A single `showToast` in `GardenContext` feeds the
fixed bottom-right `Notification` stack — and it was wired into the shared state mutations
themselves, so **ordinary state changes announced themselves**. Root cause, in order of
impact:

1. `addToCart` / `addMultipleToCart` fired a success toast (plus a "View Cart →" action)
   from the context, so *every* Add button anywhere produced a popup, on top of the card
   already showing a quantity stepper.
2. `toggleWishlist` fired "Saved to Wishlist ❤️" / "Removed from Wishlist" from the
   context while the heart icon and wishlist badge already reflect the change.
3. Garden-care and garden-creation mutations (`waterPlant`, `waterAllPlants`,
   `fertilizePlant`, `addPlantToGarden`, `addCustomPlantToGarden`) toasted a change that is
   rendered on the card itself; `waterPlant` had also been called in a loop by the
   dashboard, which is why one click could stack several popups (that loop was already
   collapsed to one bulk update).
4. Several call sites duplicated the same class of feedback a second time
   (drawer + context: "Wishlist transferred", "Garden lookbook added"), or acknowledged a
   flow that already had a real confirmation view (order placement, service booking).

**Rules applied:** cart, wishlist, quantity, navigation, filters/sort/tabs and location
selection are now silent — the changed UI is the feedback. Forms (login, signup, profile,
service booking, enquiry, GardenBuilder validation) report **inline**, inside the form or
step the customer is looking at. Destructive actions keep their existing behaviour. Genuine
failures keep the small temporary notification: the `Notification` component is retained as
the error channel and was verified with fault injection (see below).

**Fabricated success removed while in the same click paths:**

- The service-booking modal no longer closes on a toast; it renders an in-modal
  confirmation built from the booking row the API returned (vendor, service, real IST date,
  slot, `status`, total, booking ref, "View my bookings").
- Community cards that had no backend behind them (`RSVP Confirmed`, `Group Route Joined`,
  `Message Sent`, `Joined Quest`) now toggle/show their state on the card itself, and the
  neighbour-contact button states the real limitation instead of claiming a message was sent.
- My Garden's "Add Day N Progress Photo" button fabricated a success for a photo that was
  never stored. It is now a real file input that appends a journal entry with the uploaded
  image (verified in-browser: the entry appears and the next milestone renumbers).
- `syncOrderedPlantsToGarden` also produced **duplicate React keys** (`my-order-<order>-<plant>-0`
  twice) when the same plant id appeared in more than one receipt line, which logged a
  React "same key" error on My Garden. Ids now carry a running sequence number.

**Files modified (this task):** `context/GardenContext.jsx`; `components/common/Footer.jsx`,
`components/common/LocationModal.jsx`, `components/auth/{AuthModal,ProfileModal,MyOrdersView}.jsx`,
`components/wishlist/WishlistDrawer.jsx`, `components/shop/PlantDetailPage.jsx`,
`components/myGarden/MyGardenDashboard.jsx`, `components/services/{BookingModal,MyServiceBookings}.jsx`,
`components/vendors/{VendorStorefront,VendorReviews,VendorServiceBookingModal}.jsx`,
`components/community/CommunityView.jsx`, `components/gardenBuilder/GardenBuilder.jsx`,
`components/checkout/OrderDetailsModal.jsx`.
(Working tree also carries the immediately preceding responsive/navigation audit in
`Navbar.jsx`, `Footer.jsx`, `ProductCard.jsx`, `index.css` + `App.jsx`; that work is separate
and is not re-verified here.)

**Retained on purpose:** `Notification.jsx` as the error channel; the order confirmation
modal (`OrderSuccessModal`); the login/signup, profile, booking, enquiry and add-plant
dialogs (they require input); the cart/wishlist drawers and the location/product/inspo
modals (opened only on explicit user intent); admin and vendor-portal operational toasts
(internal tooling, and they are meaningful action results there).

### Phase 8 — Marketplace-style order & service tracking (this session)

Tracking was the last surface where the customer saw a made-up narrative. Product orders
rendered a progress stepper *recomputed from the current status* (a pending order could
read as though it was already being packed), and service bookings had only the deleted fake
gardener tracker. Both now read real persisted history.

**Where the customer finds it**

- My Orders → **Plant Orders** → *Track Order* → `#/orders/<orderId>`.
- My Orders → **Services** → *Track Booking* → `#/bookings/<bookingId>`.
- Both are real hash routes on the existing router, rendered inside My Orders: refresh,
  back/forward and shared links restore the same page, and opening tracking navigates to the
  page — it never opens a drawer, modal or toast.

**Timelines come from persisted history**

- Order stages: Order Placed → Order Confirmed → Packing → Packed & Ready →
  Out for Delivery → Delivered (pickup orders never show *Out for Delivery*).
- Booking stages: Request submitted → Booking confirmed → Appointment scheduled →
  Service provider on the way → Service in progress → Service completed.
- The highlighted row is the **furthest stage the stored status actually reached**; stages
  beyond it are *upcoming* and carry no date at all ("Pending · no date yet"). A submitted
  booking is never called confirmed, and a cancelled order still shows the steps it genuinely
  completed before it stopped.
- Rows are timestamped from `order_events` / `vendor_service_booking_events`. The booking
  events table is new (`migrate:booking-events`), with an honest backfill for bookings that
  predate it: `requested` from `created_at`, and the current status from
  `updated_at`/`completed_at` — no event is invented for a status a booking never reached.

**Every status write records an event, in the same transaction**

- `PATCH /api/orders/:id/status` (vendor/admin, or the customer cancelling a
  pending/accepted order) and the order is validated against `ALLOWED_TRANSITIONS`.
- `PATCH /api/services/my/bookings/:id/status` re-checks **vendor ownership** and the booking
  lifecycle map, requires the §8 completion report to finish, and records a vendor event.
- `PATCH /api/services/bookings/:id/cancel` records the cancellation as a **customer** event.
- `GET /api/orders/:id` and `GET /api/services/bookings/:id` enforce ownership
  (customer / owning vendor / admin) and return the persisted history plus `allowedNext` —
  the server's own transition map — so the UI cannot offer an action the server would reject.

**What is deliberately shown, and what is not**

- Shown: order number and date, per-item image/name/quantity/price, delivery address and
  delivery charge, payment method with the real DB payment status, the recorded-updates list;
  booking reference, service, vendor, appointment date/slot/duration, service address, price
  breakdown and last-updated time.
- Actions come from `allowedNext`: cancel a booking while the lifecycle allows it, cancel an
  order while pending/accepted, rate a completed service, visit the vendor, contact support.
- **Not** shown, because NIVA has none: courier name, tracking number, GPS, arrival estimate,
  delivery promise, gardener name/phone/assignment, or any payment confirmation the database
  does not hold. The page says so in plain words where a customer would expect them.
- Amounts, payment state, ownership and transitions are only ever read from the backend;
  nothing tracking-related is trusted from the client.

**Files:** new `frontend/src/components/orders/OrderTrackingView.jsx`,
`frontend/src/components/services/BookingTrackingView.jsx`, `frontend/src/lib/orderStages.js`,
`frontend/src/lib/bookingStages.js`, `database/migrations/migrate-booking-events.mjs`,
`backend/test/tracking-api.test.mjs`. Changed `frontend/src/components/auth/MyOrdersView.jsx`,
`frontend/src/components/services/MyServiceBookings.jsx`,
`frontend/src/components/checkout/OrderSuccessModal.jsx`, `frontend/src/lib/router.js`,
`frontend/src/lib/serviceDate.js`, `frontend/src/App.jsx`, `frontend/src/routes.js`,
`backend/src/routes/orders.routes.js`, `backend/src/routes/services.routes.js`,
`database/schema/schema.sql`, `backend/package.json`, `backend/src/app.js`.

### Phase 9 — Final tracking QA + mobile responsiveness audit (this session)

No redesign: this pass re-tested the Phase 8 tracking implementation end to end on the running
stack and fixed only what the measurements showed. Two defects were found and fixed; the rest of
the audit passed as-is.

**Defect 1 — My Orders order cards forced horizontal page scroll at 320px.** The orders grid is
a CSS grid, and grid items default to `min-width: auto`, so each card refused to shrink below the
min-content of its action row (Total + *Track Order* + *Cancel*). At a 312px client width the
track was 280px but every card was laid out at 298px: the page scrolled 2px sideways and the
card's own inner row was clipped (`scrollWidth` 298 vs `clientWidth` 280). Fix: `minWidth: 0` on
the card and `flexWrap: 'wrap'` + `justifyContent: 'flex-end'` on the action row, so the row wraps
instead of widening the card. Before → after at 320px: `documentElement.scrollWidth` 314 → 312
(= client width), card 298px → 280px.

**Defect 2 — tracking-page tap targets below the 24px minimum.** *Back to My Orders* measured 18px
tall and *Refresh* 15px (both were bare text with no padding) on **both** tracking pages. Each now
carries `minHeight: 32` with padding, which also makes them easier to hit on phones.

**Also tightened:** the inline vendor-name link on each order card was 20px tall; it is now
`minHeight: 24`. (The *Track Order* / *Cancel* buttons measured 30–31px, above the 24px minimum,
and were left alone.)

**Files changed (this session):** `frontend/src/components/auth/MyOrdersView.jsx`,
`frontend/src/components/orders/OrderTrackingView.jsx`,
`frontend/src/components/services/BookingTrackingView.jsx`. No backend, schema, router or data
change was needed — the tracking API, `order_events` / `vendor_service_booking_events` history and
the `allowedNext` contract all behaved as documented in Phase 8.

**Internal fulfilment vs. real courier / live gardener tracking (unchanged and deliberate):**
this is **internal nursery recording**, not carrier tracking and not live provider tracking. The
order page states that there is no third-party courier tracking number and promises no delivery
estimate before *Out for Delivery*; the booking page states that NIVA assigns no individual
gardener, so no provider name, phone or GPS is shown. No courier API, GPS feed, ETA model or
gardener-assignment integration exists in the codebase, and none is claimed complete here.

### Phase 10 — Database, signup, login and account recognition (this session)

This pass audited the existing auth stack rather than rebuilding it. No schema, migration or
UI change was needed; one real security gap was found and fixed (session expiry).

**Database actually used.** The dev stack runs the repo's embedded PostgreSQL 18.4 on
`localhost:5433`, database **`niva`**, role **`niva`**, via `DATABASE_URL` (defaulted by
`backend/dev-db.mjs` only when unset). It is a real persistent cluster in `backend/.pgdata`,
not an in-memory mock. 28 base tables in `public`; at audit start: 172 users, 134 orders, 141
order items, 90 vendor service bookings, 2 wishlist rows, 4 carts, 19 plants, 7 vendors.
No credentials or secret values are reproduced in this report.

**Connection and migration status.** The API connects at startup (`/health` 200, catalog
queries 200) and reconnects after a full process restart with data intact. `schema.sql` is
applied once, gated on the `users` table existing; the six migration scripts
(`migrate-orders`, `migrate-vendor-services`, `migrate-booking-events`, `migrate-waitlist`,
`migrate-installers`, `migrate-garden-generations`) are standalone and **there is no migration
ledger table** — their artifacts were verified present instead (`order_events`,
`vendor_service_booking_events`, `waitlist_signups`, `addresses`, `users.avatar_url`,
`orders.client_reference`). No migration was added or needed in this pass.

**Tables inspected and what persists where.** `users` (identity, role, bcrypt hash),
`wishlists`, `carts` + `cart_items`, `orders` + `order_items` + `order_events`,
`vendor_service_bookings` + `vendor_service_booking_events`, `addresses`. Every one carries a
FK to `users.id` (carts/wishlists/orders/bookings/addresses `ON DELETE CASCADE` or RESTRICT);
`users.email` is `UNIQUE` and ownership is read from the JWT `sub`, never from the request
body. Legacy `service_bookings` and `gardeners` tables exist but are empty and unused by the
current booking flow.

**Registration (68/68 API checks passed).** Signup on a fresh email returned 201 with a token
and a user object containing no hash; the row was read back from Postgres: lowercase email,
`role = customer`, UUID id, timestamps set, `password_hash` a 60-char bcrypt `$2b$` hash
(cost 10) and not the plaintext. Invalid email, short password, missing password and a
whitespace-padded email were all rejected 400. A duplicate signup returns 409, and an
**uppercase** duplicate also returns 409 (exactly one row). Five simultaneous signups for the
same new email produced **one 201 and four 409, never a 500**, with exactly one row — the
`23505` handler is doing its job. A `role: "admin"` field in the signup body is ignored and
the account is created as `customer`; public signup cannot mint admin or vendor.

**Login and session (verified through both API and browser).** Correct credentials return 200
with the **same user id**; wrong password and unknown email both return the same generic 401
message (`Invalid email or password.`) with no account detail. `/api/auth/me` restores the
same account with a valid token, rejects a missing or tampered token with 401. Email matching
is case-insensitive on login. The browser stores the JWT in `localStorage` (`niva_token`) and
restores the session on boot through `/api/auth/me`; a hard reload kept the account signed in.
Profile edits (name, phone) were written to `users` and survived a reload **and** a full
logout/login with a freshly minted token. Logout clears the client token only — it is a
stateless JWT, so no server-side revocation exists (see risks).

**Account-specific persistence.** With test account A, the wishlist row, cart row, order
(server-priced ₹298) and service booking (`#DEADFEB3`) all appeared in `My Orders` and on their
tracking pages after a refresh; wishlist and cart were still there after logging out and back
in (₹248 / 1 saved item), restored from `carts`/`wishlists` rather than local state. Account B
saw an empty order history and its own empty wishlist/cart. Opening A's order id or booking id
while signed in as B returned **403** from the API and an inline
*“You do not have access to this order/booking.”* in the UI, with no items, totals or address
displayed. Fresh signup against the browser UI created a real `users` row and closed the modal.

**Failure handling when Postgres is unavailable.** A second API instance was started on port
4010 against a deliberately dead `DATABASE_URL`. It started, but every DB-backed endpoint
(login, catalog) returned **500 `{"error":"Internal server error."}`** — no fabricated
success, no SQL or credentials in the response. The server log contained only `ECONNREFUSED`
diagnostics, and a scan for the test password in the log found nothing. One gap: `/health`
still returns 200 with the database down, so a deploy health check cannot detect this state.

**Fixed during this audit — sessions never expired.** `signToken` only set `expiresIn` when
`JWT_EXPIRES_IN` was present, and the dev `.env` does not set it, so issued tokens carried no
`exp` at all. Worse, `jwt.verify` therefore accepted those tokens forever. Fixed by defaulting
tokens to **7 days** and enforcing `maxAge` on every verification (which also caps tokens
minted before the fix, since they all carry `iat`). Verified: fresh token carries `exp` at
7.00 days; an explicitly expired token gets 401; legacy `iat`-only tokens still validate but
are capped at 7 days.

**Not implemented (do not claim these work):** there is **no email verification flow** — no
verification token, column or endpoint exists, and signup returns a session immediately. There
is **no password reset** — the modal's “Forgot password?” only shows support contact text.
Email ownership is therefore unproven for every account.

**Files changed (this session):** `backend/src/routes/auth.routes.js` (7-day default expiry),
`backend/src/middleware/auth.js` (`maxAge` on `requireAuth` / `optionalAuth`). No schema or
migration change. The rate limiters and the removal of the first-user-admin bootstrap that
this audit verified were already in the working tree from earlier passes, not added here.

**Commands actually executed:** a read-only `pg` inspection (database, tables, row counts,
columns, constraints, indexes, roles, email hygiene, hash formats); the 68-check API audit
script (deleted afterwards); browser flows at `#/signup`, `#/login`, `#/orders`,
`#/orders/<id>`, `#/bookings/<id>`, profile and wishlist/cart; a second API on :4010 with a
dead DB URL; all nine backend suites; `npm run lint`; `npm run build`.

---

## Verification

| Surface | Check | Result |
|---|---|---|
| Frontend lint | `oxlint src` | 0 errors, 132 warnings (all pre-existing) |
| Frontend build | `vite build` | green |
| Backend tests | 8 suites, 227 assertions (222 summary-printing + garden-service's 5) | all pass |
| Waitlist (API) | `waitlist-api`: coverage, signup, dedupe, queue position, validation | 39 passed |
| Waitlist (UI) | joined the list in the browser from an unserved society | 201; "#3 of 3 waiting here" (real position) |
| Coverage gating | served vs unserved society across selector + Services + Explore | waitlist shown only when unserved (0 false positives) |
| Service booking (API) | `services-api` incl. new `GET /api/services` | 41 passed |
| Service booking (UI) | booked a real service in the browser | persisted; `requested` @ ₹199 |
| Booking visibility | My Orders → Services | shows real vendor, date, status |
| GardenBuilder | built a bundle in the browser | 3 orderable plants in cart @ live prices; 3 supply lines excluded |
| Explore | filter pills | reported count == rendered cards for every pill |
| Console | browser console on all routes | no errors, no React warnings |
| Popup audit (homepage) | Add to cart, quantity +/−, wishlist heart, lookbook "Add Entire Garden to Cart", footer policy link, newsletter subscribe | 0 toasts; cart badge 10→11→…, wishlist 2→1, footer copy inline |
| Popup audit (shop / product) | sort select, add to cart, wishlist, Buy Now, post review | 0 toasts; grid re-sorted (19 cards), order flow opened, review appears in list |
| Popup audit (cart / wishlist) | drawer qty +/−, remove line, Move All to Cart, Clear all | 0 toasts; 1→2 units, badge and totals updated |
| Popup audit (auth) | logout, wrong-password login, Forgot password, signup | 0 toasts; "Invalid email or password." inline; reset info inline; modal closes on signup |
| Popup audit (checkout) | place order end-to-end (COD) | 0 toasts; `Order Confirmed • ID: <uuid>` + real order id |
| Popup audit (services) | book a service through the 4-step modal | 0 toasts; in-modal confirmation from the API row (status `requested`, ref `5f1d683b`) |
| Popup audit (GardenBuilder) | Continue without a photo on step 6 | 0 toasts; inline alert, wizard stays on step 6 |
| Popup audit (My Orders) | cancel a booking, cancel an order | 0 toasts; row flips to `Cancelled` |
| Popup audit (My Garden) | Water All Plants, add a milestone photo | 0 toasts; health 94%→97%, journal entry appears |
| Error channel | enquiry send with a fault-injected 500 | exactly one small error notification ("Could not send"), modal stays open for retry; then the real send showed an inline "Message sent" panel |
| Lint / build after changes | `oxlint src` / `vite build` | 0 errors, 131 warnings — same pre-existing rule categories (count moved 132 → 131 as toast call sites and their unused imports/vars were removed); build green |
| Backend tests | 8 suites, 227 assertions | all pass (auth 19, garden 5, guest 14, locations 23, order-totals 39, orders 47, services 41, waitlist 39) |
| Order tracking (API) | `tracking-api` — owner-only detail, persisted `order_events`, `allowedNext`, transition validation, cancel restores stock, no carrier/ETA fields | 64 passed, 0 failed |
| Order tracking (UI) | placed an order → My Orders → Track Order; vendor advanced accepted → preparing | page showed both steps with real timestamps; heading, badge, address, charge, payment state all from the API |
| Order tracking (UI, cancelled) | cancelled from the tracking page, then reloaded | status flipped to *Cancelled* inline (0 toasts); history showed only the steps reached (Placed → Confirmed → cancelled after accepted) |
| Booking tracking (UI) | real booking at The Potting Shed tracked from My Orders → Services; vendor advanced accepted → scheduled | "Appointment scheduled" after refresh; reference, vendor, appointment, price and last-updated real |
| Booking tracking (UI, terminal) | cancelled and rejected bookings | only the steps reached + the real terminal status; no reschedule hint, no cancel action |
| Tracking ownership (UI) | another customer's order id and booking id | inline "You do not have access to this order/booking." + Back — no toast, no data leak |
| Tracking responsiveness | 390 px, 768 px and 931 px widths | desktop/tablet two-column, mobile stacked; `scrollWidth == clientWidth` at 390 (no horizontal overflow); mobile bottom nav intact |
| Tracking console | browser console + network on both tracking routes | no errors; every `/api/orders/…` and `/api/services/bookings/…` call 200 |
| Backend tests (all suites, after tracking) | 9 suites, 293 assertions | all pass (auth 19, garden 5, guest 14, locations 23, order-totals 39, orders 49, services 41, tracking 64, waitlist 39) |
| Lint / build (after tracking) | `oxlint src` / `vite build` | 0 errors, 127 warnings (same pre-existing rule categories); build green |
| Backend suites (re-run, Phase 9) | all 9 test files against the live API | 293 assertions, **0 failures** — auth-security 19, garden-service 5 (`node:test`), guest-api 14, locations-api 23, order-totals 39, orders-api 49, services-api 41, tracking-api 64, waitlist-api 39 |
| Product order journey (UI, Phase 9) | 2 items (₹149 + ₹199) → checkout (COD) → My Orders → Track Order | order placed `#D0865D28`/`#611ED475`; tracking showed the real items, quantities, split delivery charge (₹42.39 + ₹56.61 = ₹99) and the API's own subtotal/total (₹191.39 + ₹255.61 = the ₹447 paid) |
| Order timeline (UI, Phase 9) | pending order, then cancelled from the tracking page | *Order Placed* timestamped from `order_events`; every later stage *Pending · no date yet*; after cancelling: badge/heading *Cancelled*, only the reached steps + a timestamped *Order cancelled* row, payment flipped to *Refunded*, cancel action gone — 0 toasts |
| Booking journey (UI, Phase 9) | Services → *Book Slot* → 4-step modal → My Orders → Services → Track Booking | real row created (ref `E51B6C05`, Green Leaf Nursery, Wed 21 Oct 09:00, ₹199, status *Requested*); page showed vendor, service, appointment, area, price breakdown and ref from the API |
| Booking status updates (UI/API, Phase 9) | vendor `greenleaf@niva.com` PATCH `requested → accepted → scheduled` | timeline gained *Booking confirmed* and *Appointment scheduled* with real timestamps and the vendor as the actor after a refresh; stages beyond stayed *Pending* |
| Terminal booking states (UI, Phase 9) | customer-cancelled booking + vendor-rejected booking | *Cancelled* / *Rejected* headings, only reached rungs plus the terminal row, no cancel action, actor shown (*you* / *vendor*) — 0 toasts |
| Cross-customer access (UI/API, Phase 9) | another customer's order id and booking id opened while signed in as `asha@example.com` | HTTP **403** with a generic message on both endpoints; UI rendered *“You do not have access to this order/booking.”* + Back — no ids, totals or history leaked, no toast |
| Vendor isolation + invalid transitions (API, Phase 9) | *The Potting Shed* vendor token PATCHing a Green Leaf booking; `requested → completed` | foreign vendor **404** *Booking not found.*; illegal jump **409** *Cannot move a requested booking to completed.*; legal `accepted`/`scheduled` **200** with an event recorded |
| Refresh persistence (UI, Phase 9) | hard reload on the cancelled order page and the rejected booking page | both restored the stored terminal status, timeline and timestamps unchanged |
| Failed requests (UI, Phase 9) | fault-injected order POST (409) during the listing QA earlier, 403/404/409 above | inline, action-specific messages in the page/form; no fabricated success, no success toast |
| Popups on tracking pages (Phase 9) | DOM `MutationObserver` on `.niva-toast-card` for the whole order + booking journey | **0** toasts across place → track → refresh → vendor update → cancel/reject |
| Console (Phase 9) | browser console + network log on both tracking routes | no React errors; the only console errors were the deliberate negative tests this pass (one 409, one 404, six 403s) |
| Responsive — order tracking (Phase 9) | 320 / 375 / 430 / 768 / 1024 / 1280 / 1440 px | `scrollWidth == clientWidth` at every width; **0** overflowing elements, **0** clipped elements, **0** controls under 24px tall; two-column grid at ≥768 (356px cards), single column below |
| Responsive — booking tracking (Phase 9) | 320 / 375 / 430 / 768 / 1024 / 1280 / 1440 px | same result: no horizontal overflow, no clipping, no sub-24px controls; two-column at ≥768, single column at ≤430 |
| Responsive — My Orders list (Phase 9) | 320 / 375 / 430 / 768 / 1024 / 1280 / 1440 px (both tabs) | 320px was fixed (see Defect 1); all widths now `scrollWidth == clientWidth`, no clipping, and no page/action control under 24px inside `main`. (The site-wide footer links are 20px tall, unchanged by this pass and present on every page.) |
| Mobile navigation (Phase 9) | 320 / 375 / 430 / 768 px | bottom navigation present and fixed; `.nav-account` (top-bar Account) hidden at ≤768 — Account is offered once, by the bottom bar; `main` keeps its 90px bottom padding so nothing hides behind the 66px bar; the Account menu opened at 320px fully inside the viewport (left 114 → right 296), with Profile / Orders / Wishlist / Log Out |
| Lint / build (after Phase 9 fixes) | `oxlint src` / `vite build` | 0 errors, 125 warnings (same pre-existing categories); build green |
| DB identity + schema (Phase 10) | read-only `pg` queries | PostgreSQL 18.4, db `niva`, 28 tables, all expected FKs/unique indexes present; no migration ledger |
| Registration API (Phase 10) | 68 checks against the live API + row read-back | 68/68 passed (normalization, bcrypt, role, duplicates, concurrency, login, tokens, ownership, leakage) |
| Signup UI (Phase 10) | `#/signup` form in the browser | 201; real `users` row (lowercase email, `$2b$` hash, role customer), modal closed |
| Login / refresh / logout / re-login (Phase 10) | `#/login` + reload | same user id each time; `/auth/me` restored the session; profile edits survived; cart and wishlist returned from the server |
| Cross-account access (Phase 10) | account B opens A's order and booking URLs | API 403; UI *“You do not have access…”*; no leaked items, totals or address |
| DB-down behavior (Phase 10) | API on :4010 with dead `DATABASE_URL` | generic 500 on DB routes, no secrets in body or log, `/health` still 200 (documented gap) |
| JWT expiry fix (Phase 10) | fresh / expired / legacy tokens | `exp` at 7.00 days; expired 401; legacy no-`exp` tokens capped at 7 days |
| Backend tests (after Phase 10 fix) | all 9 suites | 293 assertions, 0 failures |
| Lint / build (Phase 10) | `oxlint src` / `vite build` | 0 errors, 125 warnings; build green |

**Proven end-to-end:** a booking created through the UI writes a real row
(`vendor_service_bookings`) with the server-validated price, appears in the customer's
My Orders, and can be cancelled/reviewed. A GardenBuilder bundle adds only catalog-backed
items to the cart; checkout succeeds.

**Proven end-to-end (accounts):** a fresh signup through the UI creates a real `users` row
(lowercase email, bcrypt hash, role `customer`); reloading restores the same session, editing
the profile persists to Postgres, logging out and back in returns the **same UUID** with the
same name and the account's cart and wishlist restored from the server. A second account sees
none of the first account's orders or bookings, and opening their tracking URLs returns 403 in
the API and an inline access-denied page in the UI.

**Proven end-to-end (tracking):** an order placed through checkout opens
`#/orders/<id>` with its persisted status and history; a vendor advancing it to
*accepted* → *preparing* is visible as two timestamped steps after a refresh; cancelling
from the tracking page writes a `cancelled` event and re-renders the timeline. A service
booking does the same from `#/bookings/<id>` after the vendor confirms and schedules it.
Both pages refuse another customer's ids with an inline 403 message, and neither payload
contains a courier, tracking number, ETA or gardener field.

---

## Remaining risks

These are known and consciously accepted for a limited pilot; each is a scope item, not a
regression.

1. **Coverage is still one city.** Service areas and delivery exist for Sector 49/50/51/93
   (Noida) only. Other societies are now honestly marked *Not served yet* and can join the
   waitlist, so the demand is captured rather than lost — but nothing is actually served
   there yet, and the waitlist is only as useful as someone acting on it.
2. **Payments are in test mode.** `PAYMENTS_LIVE=false` marks non-COD orders paid with a
   `test_` reference. A real gateway must be wired before charging anyone.
3. **AI garden generation** depends on Leonardo/Hugging Face; when both are down it returns
   an honest failure rather than a fake image. No retry queue.
4. **Seeds and Pots** remain static-only and are hidden rather than removed; they would
   need real inventory before being re-enabled.
5. **Remaining mock imports** (`SOCIETIES_MOCK`, `CITIES_MOCK`, lookbook imagery) are
   display-only fallbacks that never touch price, stock, cart or checkout.
6. **No rate limiting on the new aggregate endpoint** — it is cheap and public, but worth a
   cache if traffic grows.
7. **Duplicate plant slug in dev data (found while testing).** `plants` holds two rows with
   `slug = 'zz-plant-emerald'` (quantities 0 and 4). A cart line holding the slug can resolve
   to the out-of-stock row, which is how a checkout returned *"Only 0 left of ZZ Plant"* and
   how the garden sync produced duplicate ids. The id fix removes the React error, but the
   duplicate rows (2 of 19 plants have `quantity <= 0`) are **dev-data drift from repeated
   test ordering** and should be re-seeded and given a unique constraint on `plants.slug`
   before a pilot takes real orders.
8. **Test-session data left in the dev DB by earlier verification passes:** one order and one
   cancelled order, one cancelled service booking, one plant review, one vendor enquiry and one
   `popup.audit.*` account; one journal photo entry lives in browser state only. (The Phase 9
   pass added more — see risk 15.)
9. **Toast channel is now error-only by convention, not by type.** `showToast` still accepts
   `type: 'success'` and the admin/vendor portals still use it. A future contributor can
   reintroduce the same class of popup on a customer surface; the guard is code review, not
   an API boundary.
10. **No carrier integration — order tracking is internal fulfilment only.** Statuses
    (`accepted` → `preparing` → `ready` → `out_for_delivery` → `completed`) are what the
    NIVA nursery records; there is no courier API, so no tracking number, no courier name and
    no delivery-date promise exists to show. The tracking page states this. Wiring a carrier
    (e.g. Shiprocket/Delhivery) is a new integration, not a schema change — `order_events`
    already carries the history a carrier would extend.
11. **No live location and no gardener assignment.** A booking shows vendor-recorded
    progress, never an individual gardener, phone number or GPS position. Anything that looks
    like "your gardener Sunil is 5 minutes away" would be fabricated today.
12. **No self-service returns or reschedule.** The only customer actions are cancel (order:
    pending/accepted; booking: while the lifecycle allows) and support contact; returns,
    replacements and reschedules are handled by support/vendor outside the app.
13. **Backfilled booking history is derived, not exact.** Bookings created before
    `vendor_service_booking_events` existed get `requested` from `created_at` and their
    current status from `updated_at`/`completed_at`, so those two rows are honest but their
    timestamps are approximations. Every booking created after the migration has exact,
    action-attributed events.
14. **Tracking pages are only reachable from My Orders.** `#/orders/<id>` and `#/bookings/<id>`
    render inside My Orders, so a signed-out visitor who opens a shared tracking link sees the
    log-in prompt rather than the tracking page. That is deliberate (the ids are account-scoped)
    but it means a tracking link cannot be handed to a guest.
15. **Dev-data created by the Phase 9 verification pass** (local database only): 2 orders from one
    checkout (`D0865D28` cancelled with stock restored, `611ED475` left pending), 3 service
    bookings (one cancelled, one rejected, one left `scheduled`), and the vendor status events
    those writes recorded. The `test_` payment references remain test mode.
16. **Cancellation copy vs. what the API allows for bookings (found while wiring tracking).**
    The footer's Cancellation Policy says service bookings can be cancelled "up to 12 hours
    before the slot", but `NEXT_BOOKING_STATUS` lets a customer cancel a booking from
    `requested` right through `on_the_way` / `in_progress`. The tracking page offers exactly
    what the server permits (it reads `allowedNext`), so the app is self-consistent — the
    policy text is the part that overpromises. Decide the rule, then enforce it in the
    transition map and say the same thing in the footer.
17. **No email verification exists.** Registration does not prove ownership of the address:
there is no verification token, endpoint or column, so a typo'd or someone else's email can
be registered and the account is usable immediately. Until a real verification flow (and a
mail provider) is added, do not tell customers their email is verified.
18. **Password reset is manual.** “Forgot password?” in the login modal only shows support
contact text; there is no reset token, email or endpoint. Locked-out customers must be handled
by an operator.
19. **Sessions are stateless JWTs in `localStorage`.** Logout is client-side only, so a copied
token stays valid until its 7-day expiry — there is no server-side revocation list or token
rotation. `localStorage` is readable by any injected script (XSS), and XSS is not the only
route to token theft on a shared browser. Add short-lived access tokens with refresh/revoke
before handling sensitive data at scale.
20. **`/health` does not check the database.** It returned 200 while every DB-backed route
returned 500 against a dead Postgres. A real health check should run `select 1` and answer 503
so a load balancer can remove the instance.
21. **There is no migration ledger.** Schema and migrations are applied by scripts that rely on
`IF NOT EXISTS` / manual runs; a fresh environment or a failed half-migration has no recorded
state to compare against. Add a `schema_migrations` table before the next deploy.
22. **`users.phone` is globally unique.** Two family members (or a shared office number) cannot
both register with the same phone; the second signup fails with a generic 409. Decide whether
phone should be unique per account at all, and validate its format.
23. **Audit/test accounts remain in the dev database.** Eight `audit.*` / `ui.audit.*` /
`race.*` accounts plus the accounts created by the backend suites (`track.*`, `svc.*`, …),
their orders and bookings are real rows in the local database. They are clearly named and
harmless locally, but a pilot database should not inherit them.
24. **The suites need a fresh in-memory rate-limit window if run back-to-back.** The auth
    limiters are per-process in memory (20 signups per IP per 15 minutes), so running the
    full suite repeatedly inside one window returns 429 until the API is restarted — the
    suites do not reset it. `orders-api` and `tracking-api` also decrement real stock, so they
    now restock their plant through the admin API first; before that, a drained plant made
    both suites crash with an unhandled TypeError instead of failing honestly.

---

## Phase 11 — Independent launch-blocker audit (2026-10-21)

This pass did **not** change application code. Its job was to check the claims above against
the running system, and to find what the earlier passes had not looked at.

### Method

| Check | How it was run |
|---|---|
| Database | Read-only `pg` queries against the live instance (`PostgreSQL 18.4`, database `niva`, port 5433, embedded `.pgdata`) |
| Persistence | The host restarted and killed the database uncleanly; it was started again from the same data directory and the pre-existing rows (latest order `2026-10-19 20:20:59`) were still present |
| API | Live probes on `:4000` — signup, login, admin login, `/api/admin/stats`, checkout, cancel |
| Suites | All 9 files in `backend/test/` run individually with `node`, exit codes captured |
| E2E | `bash backend/e2e_test.sh` |
| Frontend | `oxlint`, `vite build`, then Chromium DOM measurements at 390×844 and 1440×900 across 9 routes |

No database was reset, no rows were deleted, and no secret value was printed. One order was
created to test an unserved delivery address and then cancelled — its stock was restored
(78 → 77 → 78), leaving a `cancelled` audit row.

### Status of the ten requested areas

| # | Area | Status | Why |
|---|---|---|---|
| 1 | PostgreSQL connection, migrations, schema, persistence | **Implemented but not fully verified** | Live PG 18.4, UTF-8, 28 tables, 42 FKs, 229 CHECKs, 15 UNIQUE constraints, every table has a PK, rows survived a hard restart. But there is **no migration ledger** (0 rows of state), `schema.sql` is applied only when `users` is missing, and the restart required WAL crash recovery because nothing shuts the pool down cleanly. |
| 2 | Signup, login, hashing, duplicate email, logout, account recognition | **Verified working** (logout caveat) | Live: signup with `role:"admin"` in the body still returns `role: customer`; weak password → 400; duplicate with different casing → 409; wrong password → 401; seeded admin login → 200 + valid token. Logout only clears `localStorage` (risk 19) — behaviour is as designed, but the token stays valid. |
| 3 | Customer isolation — profile, cart, wishlist, orders, bookings | **Verified working** | Cart/wishlist/address SQL is scoped by `req.user.sub` in every handler; order/booking detail returns 403 to another customer and 404 to a foreign vendor; the suites assert all of it (`tracking-api` 403/404 lines, `orders-api` 49, `tracking` 64). |
| 4 | Stock, totals, delivery charges, checkout, payments | **Broken or incomplete** | Stock locking, paise arithmetic and per-vendor allocation are correct and tested. Payments are **not integrated**: UPI/card/netbanking are written as `paid` with a `test_` reference (verified live — a ₹248 UPI order came back `paid`), and cancelling flips it to `refunded` although nothing was ever charged. 9 such `paid` + 5 `refunded` non-COD rows exist (the fifth refund is the audit order described below). Separately, `plants.slug` is only unique **per vendor** (5 slugs exist on 2–3 vendors), so slug-addressed cart lines resolve through an arbitrary Map winner. |
| 5 | Product order tracking and booking status tracking | **Verified working** | Every order/booking write records an `order_events` / `vendor_service_booking_events` row in the same transaction; 0 orders and 0 bookings are missing history. `allowedNext` is served by the API and the UI renders only reached steps. `tracking-api`: 64 assertions, 0 failures. |
| 6 | Vendor authorization and service status transitions | **Verified working** | `requireRole('vendor')` plus per-store `vendor_id` ownership on every vendor route; a foreign vendor gets 404, a customer gets 403, illegal jumps get 409, and the transition map is re-checked on write. Covered by `tracking-api` and `e2e_test.sh`. |
| 7 | Delivery-area and service-area restrictions | **Broken or incomplete** | Service bookings are gated server-side (`service_areas` lookup by label, 409 otherwise, travel fee from the row). **Product delivery has no gate at all**: an order to Chennai (no vendor, no service area there) was accepted with 201 and the flat ₹99 fee; `delivery_society_id` is stored raw with no existence or coverage check. |
| 8 | Responsive layouts and unnecessary right-side popups | **Implemented but not fully verified** | 9 routes at 390×844 and 1440×900: `scrollWidth == clientWidth` everywhere (0 overflow), no auto-opening drawer, and the only visible fixed surfaces are the header, the mobile bottom bar and a bottom-right toast that fires on errors only. Only two widths were measured this pass and screenshot capture failed in this environment (see limitations), so this is not a full responsive re-verification. |
| 9 | Backups, error handling, rate limiting, admin access | **Broken or incomplete** | Error handler is good (generic 500, PG code mapping, no secrets). Rate limiting covers only signup, login and waitlist — not uploads, AI generation, community or orders. **Backups do not exist**: `archive_mode=off`, no `pg_dump`/`pg_basebackup` script, no docs, no external storage. Admin access works (`/api/admin/stats` 200 for admin, 401 anonymous) but the only admin in this database is the seeded `admin@niva.com` (published password) — see B1. |
| 10 | Tests, lint, production build, end-to-end coverage | **Verified working** (with CI caveat) | 9 suites / **294 assertions, 0 failures**; `e2e_test.sh` **35 passed, 0 failed**; lint **0 errors, 125 warnings**; build **green**. Caveat: there is no `npm test` script, no CI workflow, and the suites write to the live dev database. |

### Newly verified facts vs. earlier claims

| Earlier claim | What this audit found |
|---|---|
| "Ready for a limited (single-society) launch" | Superseded — five launch gates remain (B1–B5). The functional claims held; the *operational and security* posture did not. |
| "The first registrant is no longer promoted to admin" (Phase 10) | Re-verified live: signup with `role: "admin"` returns a `customer` token. But `README.md:85` **still says the opposite** — documentation drift in the exact area that used to be a takeover vector. |
| "Payments are in test mode" (risk 2) | Quantified and reproduced: 9 `paid` + 4 `refunded` non-COD rows, all test references; a fresh ₹248 UPI checkout returned `paymentStatus: paid`. |
| "Coverage is one city; unserved societies are marked Not served yet" (risk 1) | True for the Services surfaces. False for product checkout, which never checks coverage (B4). |
| "No migration ledger" (risk 21) | Re-verified: 0 ledger tables; 6 ad-hoc migration scripts, all manual. |
| "293 assertions / 125 lint warnings" (Phase 10) | Now **294** assertions (`garden-service` grew to 6) and **125** warnings, 0 errors. `e2e_test.sh` is **35** checks, not the 31 the README advertises. |
| "Backend suites are the safety net" | They are, and all pass — but they cannot catch B1/B3/B4 because none of them asserts credential hygiene, backups, or delivery coverage. |

### The five highest-priority launch blockers

**B1 — Publicly documented admin (and demo vendor) credentials are live.**
`database/seeds/seed.mjs` seeded `admin@niva.com` with a password published in `README.md` and force-promoted it with
`on conflict do update set role = 'admin'`; `README.md:74-78` publishes that login. Verified
against the running API: login returns 200 with `role: admin`, and the returned token gets 200
on `/api/admin/stats`. Four seeded vendor accounts (same published password) can likewise manage storefronts
and customer orders. Anyone who reads the repo owns the platform. **Depends on:** deciding how
admins are provisioned (`backend/scripts/create-admin.mjs` already exists and is the right
tool) and whether a seeded database may ever be promoted.

**B2 — Payments are simulated but recorded and displayed as paid.**
With `PAYMENTS_LIVE=false`, any non-COD method is inserted as `paid` with a `test_` reference
(`orders.routes.js` checkout and `POST /:id/pay`); `PAYMENTS_LIVE=true` only changes the prefix
to `live_` — it still calls no gateway. Verified live: ₹248 UPI order → `paymentStatus: paid`;
cancel → `refunded`, with no money moved in either direction. The customer sees a paid order and
the admin dashboard counts it as revenue (`/stats` sums `payment_status = 'paid'`).
**Depends on:** B4 (never charge for an address you cannot serve) and a real gateway choice.

**B3 — There are no database backups.**
`archive_mode=off`, `wal_level=replica`, and a repo-wide search finds zero references to
`pg_dump`, `pg_basebackup`, WAL archiving or off-host storage; the only copy of the data is
`backend/.pgdata` on this machine. Every order, booking and account in the report above exists
in exactly one place. **Depends on:** nothing — it can be fixed today, and should be fixed
before real customer data exists.

**B4 — Product delivery accepts any address on earth.**
`POST /api/orders` validates stock, vendor approval and the address *string*, then charges the
flat ₹99 / free-over-₹1,499 fee. There is no lookup against `societies`, `cities`,
`service_areas` or vendor coverage, and `delivery_society_id` is written unvalidated. Verified
live: `12 Marina Road, Chennai 600001` → 201, order created, `deliveryFee` 99. The UI only
*looks* constrained because the address picker defaults to the saved society. **Depends on:**
B2 if orders are prepaid — do not collect money for unfulfillable addresses.

**B5 — No account-security lifecycle: no email verification, no password reset, no revocation.**
Registration proves nothing about the address; "Forgot password?" is support text; logout is
client-side only, so a copied 7-day JWT stays valid (risks 17–19). For a public launch this is
the difference between a support queue and an unusable product the first time a customer
forgets a password. **Depends on:** a transactional email provider (none is integrated) and,
for revocation, a token/session model change.

### Recommended fix order

| Order | Blocker | Effort | Why this position |
|---|---|---|---|
| 1 | **B1** credentials | hours | Live takeover vector, zero dependencies, and it must be true of *every* environment before any other fix is deployed. |
| 2 | **B3** backups | hours | Cheapest insurance in the list, and it should exist *before* the first real customer row is written. |
| 3 | **B4** delivery-area gate | 1–2 days | Makes the delivery promise true; a prerequisite for charging anyone (B2). |
| 4 | **B2** payments | days | Either integrate a gateway or ship COD-only and delete the fake `paid` transitions — the second is a legitimate launch path. |
| 5 | **B5** account security | days–weeks | Needs an email provider; schedule it before public marketing, not before an internal pilot. |

Also worth doing in the same window, because they are cheap and reduce blast radius: make
`/health` DB-aware (risk 20), add a `schema_migrations` ledger (risk 21), add graceful shutdown
(new risk 26), and add `npm test` + a CI workflow so these results are reproducible
(new risk 28).

### New risks found by this audit (25–31)

25. **Seeded credentials are documented as demo logins but are real privileges.** `admin@niva.com`
    (published password) is a working admin in this database, and the seed promoted it on every run.
    Any environment that ran `npm run seed` must be treated as compromised until the account is
    deleted or rotated. The four seeded demo vendor accounts (same published password) have the same problem at store
    scope.
26. **No graceful shutdown.** `src/index.js` never closes the HTTP server or `pool`, so every
    host restart leaves Postgres to perform crash recovery — observed in this audit
    (`database system was not properly shut down; automatic recovery in progress`). Data was
    intact, but this is the exact scenario a backup (B3) is supposed to cover.
27. **Rate limiting stops at the auth door.** Only signup, login and waitlist are limited;
    uploads, community posts, garden AI generation and order creation are unthrottled. The AI
    endpoint spends paid provider credits per call, so an authenticated script can bill the
    operator.
28. **No CI and no `npm test` script.** The 294 assertions and 35 e2e checks only run when a
    human runs nine `node` commands by hand; nothing prevents a regression from merging. The
    suites also mutate the live dev database (accounts, orders, stock), so they cannot run
    against a pilot database as-is.
29. **Docs contradict the code in security-relevant places.** `README.md:85` still promises
    "the very first account becomes an admin"; `database/README.md` lists only one migration
    (six exist) and tells operators to run `migrate:installers` only; the README advertises 31
    e2e checks (there are 35). Audit the docs as part of the launch checklist.
30. **Slug-addressed carts are ambiguous across vendors.** `plants.slug` is unique only per
    `(vendor_id, slug)`; 5 slugs currently exist on 2–3 vendors (`monstera-deliciosa` ×3), and
    checkout resolves a slug through a `Map` keyed by slug, so the winner is the last row
    selected. A cart line can therefore be filled by a different vendor (or a different stock
    level) than the one the customer saw. Prices are still server-side, so this is a
    correctness/attribution bug, not a money bug — fix it before scaling the catalog.
31. **Audit residue in the dev database (this pass).** One `cancelled` order to Chennai and one
    `audit.<timestamp>@example.com` customer were added to demonstrate B2/B4; stock was restored
    (78 → 77 → 78). Combine with risks 8, 15 and 23 when preparing a pilot database.

### Limitations of this audit

- **Screenshots could not be captured** — the preview webview produced no frames; responsive
  findings come from DOM measurements (`scrollWidth` vs `clientWidth`, element rects, computed
  `position`), not from visual inspection.
- Only 390 px and 1440 px were measured in this pass (earlier passes covered 320–1440 on the
  tracking pages specifically). Intermediate breakpoints were not re-measured.
- B1/B2/B4 were demonstrated on the local embedded database and API, not on a deployed
  environment — but every finding comes from code paths that deploy unchanged, and the seeded
  credentials are in the seed script (`render.yaml` does not run seeds, so a hosted database is
  only affected if an operator ran `npm run seed` against it — **check the pilot database for
  `admin@niva.com` before going live**).
- The email-verification and payment-gateway gaps were confirmed by the absence of routes,
  columns, packages and provider calls; no external provider was contacted.

---

## Phase 12 — Database & authentication reliability fixes (2026-10-21)

Scope: PostgreSQL connectivity/schema, signup, login, hashing, duplicate email, logout and
account recognition, data isolation, session/token handling, rate limiting, DB error handling.
Code changes only where a defect was reproduced; no auth system was replaced.

### Defects found and fixed

| # | Defect (evidence) | Fix | Files |
|---|---|---|---|
| D1 | **Malformed auth bodies crashed into 500s.** `POST /api/auth/login` with a numeric email or an object password, and `POST /api/auth/signup` with an array email or object password, all returned `500 {"error":"Internal server error."}` because `email.toLowerCase()` / `bcrypt.*` received non-strings. | Auth entry points normalise through `normalizeEmail()` / `cleanString()`, reject wrong types with **400**, and ignore non-string `fullName`/`phone`. Login also normalises case and surrounding whitespace (`  ROLEPROBE…@EXAMPLE.COM ` now logs in). | [auth.routes.js](backend/src/routes/auth.routes.js) |
| D2 | **`PATCH /auth/me` could half-apply a profile update.** The password hash was written before the remaining fields were validated, so a later rejection still changed the password. | The payload is type-validated first; the password write and the profile write now run in **one transaction** (hash computed outside it), so a DB conflict rolls both back. | [auth.routes.js](backend/src/routes/auth.routes.js) |
| D3 | **The seed created a published administrator and force-promoted it.** `admin@niva.com` was inserted with the published password and `on conflict (email) do update set role = 'admin'`, so any seed run re-created or re-privileged a take-over account. | Admin seeding now requires both `ADMIN_EMAIL` and `ADMIN_PASSWORD` (≥ 12 chars), uses `on conflict do nothing`, never changes an existing account's role or password, and prints the operator script instead of a password. | [seed.mjs](database/seeds/seed.mjs) |
| D4 | **The documented admin script did not work at all.** `process.argv.find(a => !a.startsWith('--'))` matched `argv[1]` — the script's own path — so every invocation printed usage and exited 1. The only supported way to create an admin was broken. | Reads `process.argv.slice(2)` only; admin passwords min 12 chars. Verified end-to-end on a throwaway database: create → login → `/api/admin/stats` 200. | [create-admin.mjs](backend/scripts/create-admin.mjs) |
| D5 | **`/health` returned 200 with a dead database**, keeping an unusable instance in a load balancer. | `/health` runs `select 1`: 200 `{ok:true,db:"up"}` or **503** `{ok:false,db:"down"}`; the driver error is logged, never returned. | [app.js](backend/src/app.js) |
| D6 | **Docs contradicted the auth code.** README published the default admin login, claimed the first signup becomes admin, advertised 31 e2e checks (35 exist), and told operators to run only one migration (`database/README.md` listed 1 of 6). | README now documents operator provisioning, states that signup always creates a customer, lists 35 checks, and names every migration. | [README.md](README.md), [database/README.md](database/README.md) |

### Tests added

- `auth-security.test.mjs` section **F**: the four malformed-payload 500 cases are now 400
  assertions, plus email case/whitespace normalisation and a case-insensitive duplicate 409.
- `auth-security.test.mjs` section **C** no longer depends on the published seed login. On the
  throwaway database it asserts **zero admins after schema**, provisions one with
  `create-admin.mjs` + `ADMIN_PASSWORD`, then proves that admin can log in and reach
  `/api/admin/stats`.

That change matters beyond coverage: the old test would have failed the moment the default
admin was removed, and it silently required the vulnerable account to exist.

### Verification (all re-run after the fixes)

| Check | Result |
|---|---|
| Live malformed-payload probes | 5/5 now **400** (were 500) |
| Signup → Postgres row | 201; same UUID in the response token and the row; email lowercased/trimmed; `full_name` trimmed; role `customer` despite `role:"admin"` in the body; `$2b$` hash |
| Password storage | every user row checked (207 at the time) starts with `$2b$`; no response body ever contains `password`, `hash` or `$2b$` |
| Login / recognition | 200 with padded uppercase email; same user id on every login; `/auth/me` restores the session |
| Duplicate email | 409 for `RoleProbe…@Example.com` vs `roleprobe…@example.com`; exactly one row |
| Wrong password | 401 with the generic `Invalid email or password.` |
| UI signup (Chromium) | `#/signup` → Create Account → modal closed, account chip titled with the new email, token `sub` = row UUID |
| UI refresh | hard reload → same UUID, chip still shows the account |
| UI logout | account menu → Log Out → token removed; reload shows “Log in / Sign up” |
| UI log back in | same email/password → **same UUID** `83dc18e8-…`; reload keeps it |
| Cart / wishlist / profile | persisted server-side; restored on a fresh login token; a second account sees empty cart + wishlist (isolation) |
| Rate limiting | 10 failed logins → 401, 11th → **429**; no successful auth from the throttled key; other accounts unaffected |
| Profile-update atomicity | `PATCH {password: new, phone: <taken>}` → **409**, old password still logs in, new one rejected, name/phone unchanged; a valid password change → 200, old password 401, new password 200 |
| Seed without admin env | 0 admins on a fresh database; prints the operator-script instructions |
| Seed with admin env | admin created (`$2b$10$`), re-running with a different password leaves the stored hash **unchanged** |
| `/health` with dead DB (:4001) | **503** `{"ok":false,"db":"down"}`; `/api/plants` 500 generic; log contains no credential or connection string |
| Graceful DB stop | `pg_ctl stop -m fast` → clean “server stopped”, no crash recovery on the next boot |
| Backend suites | **9 suites, 301 checks, 0 failures** (auth-security 27, garden-service 5, guest 14, locations 23, order-totals 39, orders 49, services 41, tracking 64, waitlist 39) |
| End-to-end | `e2e_test.sh` → **35 passed, 0 failed** |
| Frontend lint | **0 errors, 125 warnings** |
| Production build | **green** |

### Behaviour changes to be aware of

- Malformed auth payloads return **400**, not 500 (no client change needed).
- `/health` body is now `{ ok, db }` and status 503 when Postgres is unreachable. Render's
  health check therefore removes a DB-dead instance instead of routing traffic to it — this is
  the intended behaviour, but a flapping database will now mark the service unhealthy.
- `npm run seed` no longer creates an admin unless `ADMIN_EMAIL` + `ADMIN_PASSWORD` are set.
- `create-admin.mjs` requires a 12-character password for newly created admins.

### Still open after this pass

1. **The live seeded admin row.** `admin@niva.com` with the published password still authenticates against this
   database (`role: admin`). Code no longer recreates it, but the credential itself must be
   rotated or the account deleted by an operator. Until then B1 is only half closed.
2. **No server-side session revocation.** Logout deletes the client copy of the JWT; a copied
   token stays valid for its 7-day lifetime. Fixing this needs a token-version column (or a
   session table) checked in `requireAuth`, plus a `/auth/logout` endpoint — a deliberate
   schema change, not attempted here.
3. **Password change does not invalidate other sessions**, for the same reason.
4. **No email verification or password reset** (risks 17–18).
5. **Duplicate phone numbers return the generic 409 `That value is already in use.`** A second
   account cannot tell which field collided; `users.phone` is still globally unique (risk 22).
6. **No migration ledger** (risk 21) — this pass re-verified that the schema, not a ledger, is
   the only record of what has run.
7. **Minor routing edge case (found, not fixed):** opening `#/signup` / `#/login` directly on a
   fresh page load while the last stored tab is the admin console renders the admin screen and
   no auth modal (the same hash change *after* load does open it). Signing in from the customer
   UI is unaffected.

---

## Phase 13 — Inventory, checkout & payment integrity (2026-10-21)

Scope: server-side money, stock, idempotency, order persistence, payment state, cancellation and
ownership. Read the checkout, pricing and order routes, then exercised them against the live
API and inspected the resulting Postgres rows. No database reset and no real data deleted.

### Defects found and fixed

| # | Defect (evidence) | Fix | Files |
|---|---|---|---|
| P1 | **Test-mode checkouts were written as `paid`.** UPI/card/netbanking orders got `payment_status='paid'` plus a `test_` reference while no money moved; the admin dashboard counted them as revenue (14 rows, ₹9,337.61). | New `test` value in `payment_status`; test-mode checkout writes `test`, never `paid`. A migration converts the historical `test_`-referenced `paid`/`refunded` rows to `test`. Admin revenue (paid-only) correctly drops to ₹0 until a real gateway confirms a payment. | [orders.routes.js](backend/src/routes/orders.routes.js), [migrate-payment-test-state.mjs](database/migrations/migrate-payment-test-state.mjs), [schema.sql](database/schema/schema.sql) |
| P2 | **`PAYMENTS_LIVE=true` fabricated a `live_` reference and marked the order paid** without contacting any gateway — the configuration switch alone turned fakes into “live” payments. | In live mode, online methods are refused with **503** (checkout and `POST /:id/pay`); COD still works. Live online payment stays impossible until a gateway order + webhook signature verification is implemented. | [orders.routes.js](backend/src/routes/orders.routes.js) |
| P3 | **Concurrent duplicate submissions answered 409.** The unique index `(customer_id, client_reference, vendor_id)` correctly blocked a second order, but the loser of the race got a generic conflict instead of the order it had just created. | The transaction catch recognises `23505` with a `clientReference`, rolls back and returns the winner's orders (200 replay). | [orders.routes.js](backend/src/routes/orders.routes.js) |
| P4 | **The checkout UI implied real online payment.** UPI/card/netbanking were offered with no notice, and the success screen said “Total Paid / Due”; a test order looked like a completed payment. | Checkout states online payments are in **test mode** and nothing is charged; the success modal shows “Order Total” plus a “Test payment mode — not charged” note; tracking labels `test` as “Test payment” with an explanation. | [CheckoutModal.jsx](frontend/src/components/checkout/CheckoutModal.jsx), [OrderSuccessModal.jsx](frontend/src/components/checkout/OrderSuccessModal.jsx), [OrderTrackingView.jsx](frontend/src/components/orders/OrderTrackingView.jsx) |

### Verified behaviour (API + actual database rows)

| Check | Result |
|---|---|
| Price tampering | Checkout with `price:1`, `subtotal:1`, `totalAmount:1`, `discountAmount:9999` → 201, stored subtotal/total/item price are the catalog values (₹149 + ₹99 = ₹248) |
| Quote endpoint | Same server-side rules as checkout; delivery ₹99 under ₹1,499, free at/above; discount only above ₹2,500 |
| Order persistence | `orders` row: caller's `customer_id`, `pending`, `cod`, delivery address text, `client_reference`; `order_items` snapshot price + qty; first `order_events` row `pending` |
| Out-of-stock product | 409, **no order row created**, stock unchanged |
| Quantity above stock | 409 “Only N left of …”, stock unchanged; DB `check (quantity >= 0)` is the second line of defence |
| Duplicate submission (sequential) | Same `clientReference` → 200 replay of the same order id, exactly **one** row |
| Duplicate submission (concurrent) | Two parallel identical checkouts → one order row, both responses succeed and point at the same order |
| Oversell race | A plant with **10** units, **11** simultaneous single-unit checkouts from different buyers → exactly **10** orders (201), **1** refused (409), stock lands on **0** / `out_of_stock`, never negative; the 10 orders are then cancelled and all 10 units return, `in_stock` again |
| Payment — test mode | UPI order stored as `test` with `test_…` reference, never `paid`; excluded from paid revenue |
| Payment retry | `POST /:id/pay` twice → 200 both times, same `test` status and same reference (idempotent) |
| Payment — `PAYMENTS_LIVE=true` | UPI → **503**, COD → 201 `pending`, `POST /:id/pay` → **503** (no fabricated live payment) |
| Payment after cancellation | 409, payment state unchanged |
| Cancellation | Customer cancels own pending order → 200, status `cancelled`, stock +1, `pending → cancelled` in `order_events`; COD stays `pending`, test-mode order stays `test` (not falsely “refunded”) |
| Ownership | Other customer → 403 (read and cancel); signed-out → 401 |
| Inventory invariants | 0 plants with negative stock; 0 plants where `quantity` and `availability` disagree |
| Historical cleanup | Migration converted **14** `test_`-referenced `paid`/`refunded` rows to `test`; `paid` revenue is now ₹0 and no `test_` row is left marked paid |
| Repeatability | The new suite ran twice back-to-back: 62/62 both times, stock returned to the same value each run (the drained plant was back to 10 units) |

### Test results

- **Backend: 10 suites, 363 checks, 0 failures** — new [checkout-integrity.test.mjs](backend/test/checkout-integrity.test.mjs) 62 checks (pricing, stock, oversell race, idempotency, payment state, cancellation, ownership), plus auth-security 27, garden-service 5, guest 14, locations 23, order-totals 39, orders 49, services 41, tracking 64, waitlist 39.
- `e2e_test.sh`: **35 passed, 0 failed**.
- Frontend lint: **0 errors, 125 warnings**; production build: **green**.

### Payment limitations (explicit)

1. **No payment gateway is integrated.** COD is the only method that produces a real payment
   obligation; online methods produce a clearly-labelled `test` record and charge nothing.
2. **Live online payment is intentionally blocked (503)** until a gateway call plus
   signature/webhook verification and idempotent settlement exist. Setting `PAYMENTS_LIVE=true`
   will not enable it; it only disables the simulated path.
3. **No refund/void flow.** Cancelling a test order leaves it `test`; there is nothing to refund.
   A paid order would be marked `refunded` in the database but no gateway refund is issued yet.
4. **Historical fake payments** in any environment that ran the old code must be corrected with
   `npm run migrate:payment-state`; the migration is guarded to `test_` references only, so real
   gateway payments are untouched.

### Remaining risks (unchanged or new)

- **No backups (B3)** and **no delivery-area enforcement (B4)** from Phase 11 remain open; both
  still gate a public launch.
- **`plants.slug` is only unique per vendor** (5 slugs across 2–3 vendors, risk 30). Checkout
  resolves a slug to an arbitrary row, so a slug-addressed cart line can be filled by a different
  vendor/stock than the customer saw. Prices remain server-side, so this is attribution/correctness,
  not money. Use plant UUIDs in the cart to avoid it.
- **Checkout UI not re-driven in the browser this pass.** The copy changes are build- and
  lint-verified, and the API/DB behaviour above is fully exercised, but the payment-step wording
  was reviewed in source rather than clicked through (the preview webview still cannot composite
  screenshots).
- **Test data added:** the new suite creates customer accounts and orders (all cancelled at the
  end, stock restored to 78 and 10 for the plants it uses). Two orders leaked by the suite's first
  buggy run were cancelled during cleanup; earlier phase test orders remain in the dev database.

---

## Phase 14 — Order & service-booking tracking (2026-10-21)

Scope: the customer tracking pages (`#/orders/<id>`, `#/bookings/<id>`), the My Orders lists that
link to them, and the vendor actions that create the events those pages display. Audited the
routes and views, then exercised a real order and two real bookings through the running app and
checked every claim against Postgres. No database reset and no real data deleted.

### Defects found and fixed

| # | Defect (evidence) | Fix | Files |
|---|---|---|---|
| T1 | **The tracking page offered a Cancel button the API refuses.** `canCancel` was derived from `allowedNext`, which is the vendor/admin transition map and also lists `cancelled` for `preparing`, `ready` and `out_for_delivery`; a customer clicking it on a packing order got **403**. | The API now returns `customerCanCancel`, computed from the customer's own rule (orders: `pending`/`accepted`; bookings: before `on_the_way`). My Orders and both tracking pages render the button from that flag and show an explicit “can no longer be cancelled online” note when it is false. | [orders.routes.js](backend/src/routes/orders.routes.js), [services.routes.js](backend/src/routes/services.routes.js), [OrderTrackingView.jsx](frontend/src/components/orders/OrderTrackingView.jsx), [MyOrdersView.jsx](frontend/src/components/auth/MyOrdersView.jsx), [GardenContext.jsx](frontend/src/context/GardenContext.jsx), [BookingTrackingView.jsx](frontend/src/components/services/BookingTrackingView.jsx), [MyServiceBookings.jsx](frontend/src/components/services/MyServiceBookings.jsx) |
| T2 | **Concurrent status writes could duplicate history and double-restock.** Both `PATCH` handlers loaded the order/booking, decided the transition, then wrote; two requests arriving together both passed the check. A double cancellation would restock the same plants twice; a double “accept” appended two identical events. Booking creation and its first event were also separate statements. | Both handlers now lock the row (`select … for update`) and re-validate inside the transaction, then update with `where status = <observed>`, answering **409** to the loser. Restock happens once from the locked status. Booking insert + `requested` event commit together. | [orders.routes.js](backend/src/routes/orders.routes.js), [services.routes.js](backend/src/routes/services.routes.js) |
| T3 | **“Reschedule” relabelled the booking without moving the appointment.** The vendor dashboard sent `status: 'rescheduled'` only, leaving the old date/slot on the customer's screen; the booking then sat in a state the vendor could only re-accept, with no new time ever recorded. | Rescheduling now requires `scheduledDate` + `scheduledSlot`, rejects past dates, occupied slots and full days, and persists both fields in the same update as the status. The event note names the new appointment. The vendor dashboard collects the new date/time in an inline form; the customer timeline and card show the new appointment and no longer paint “rescheduled” as a red failure. | [services.routes.js](backend/src/routes/services.routes.js), [ServicesSection.jsx](frontend/src/components/vendor-portal/ServicesSection.jsx), [vendorServicesApi.js](frontend/src/lib/vendorServicesApi.js), [bookingStages.js](frontend/src/lib/bookingStages.js) |
| T4 | **Booking dates could be off by one day.** Postgres `DATE` values were returned as server-local-midnight ISO strings (IST midnight is the previous UTC day), so clients slicing the string could show the day before the booked date. | `BOOKING_SELECT` returns `scheduled_date` as `YYYY-MM-DD`, so the API contract is a calendar date. Existing `istDateKey` display helpers handle it unchanged. | [services.routes.js](backend/src/routes/services.routes.js) |
| T5 | **A customer could cancel a booking after the provider was already on the way**, because the customer endpoint reused the vendor's transition map. | Customer cancellation is limited to `requested`, `accepted`, `scheduled`, `rescheduled`; `on_the_way`/`in_progress` answer **409** with “contact the vendor or support”. The vendor's own map still allows cancelling there, and the UI reflects both. | [services.routes.js](backend/src/routes/services.routes.js) |

### Verified behaviour (running app + actual database rows)

| Check | Result |
|---|---|
| Order tracking content | `#/orders/78BAC458` shows reference, items + qty, subtotal/delivery/total (₹199 + ₹99 = ₹298), COD payment state, delivery address and current status |
| Order timeline | Built from `order_events`: `pending → accepted → preparing` with the real timestamps; unreached rungs read “Pending · no date yet” |
| Refresh | Reloading the page and re-fetching `GET /api/orders/:id` returns the same 3 events in the same order; the view re-renders them |
| No invented fulfilment data | Payload and page contain no courier, tracking number, GPS, ETA or delivery promise; the page states there is no third-party courier number |
| Order cancel eligibility | `pending`/`accepted` → `customerCanCancel: true`; after the nursery packs (`preparing`) → `false`; customer PATCH then **403** and no event/status change |
| Order UI after status change | After the vendor packed the order, My Orders refreshed with **Preparing** and no Cancel button; tracking showed the “packing has started” explanation |
| Concurrent duplicate transition | Two simultaneous vendor “accept” calls on a pending order → **200 + 409**, exactly one `accepted` event, order `accepted` |
| Booking tracking content | `#/bookings/91ACF0E8` shows reference, service, vendor, new appointment (Wed 20 Jan 2027, 10:00 AM), price and **Rescheduled**; events `requested/customer → accepted/vendor → scheduled/vendor → rescheduled/vendor` |
| Reschedule validation | No new date → **400** (appointment untouched); slot already held by a completed booking → **409**; free slot → **200** with the new date/slot persisted |
| Reschedule end-to-end | Vendor dashboard moved a scheduled visit from 24 Jan 2027 02:00 PM to **25 Jan 2027 03:00 PM**; the card and customer API both show the new time; DB row and event note agree |
| Booking cancellation rules | Customer cancels `requested`/`accepted`/`scheduled`/`rescheduled`; `on_the_way` → **409**; the vendor can still stop it, recorded with `actor_role = vendor` |
| Ownership | Another customer → **403**, another vendor → **404**, signed-out → **401**, unknown id → **404** (orders and bookings) |
| History atomicity | Every booking has its `requested` event; every recorded transition has a matching event row; repeated/crossed writes add none |
| Database persistence | Postgres shows the demo order with its 3 events, the concurrency-test order with 4 (`pending → accepted → preparing → cancelled`, one unit restocked once), and bookings with their full history including `rescheduled/vendor`; `updated_at` matches the move |
| No fabricated assignment | No provider name, phone, live location or arrival estimate in the API or UI; the booking page says NIVA does not assign an individual gardener in the app |

### UI verification

Drove the running dev app (`localhost:5173` against the live API): logged in as a customer, opened
**My Orders → Plant Orders**, used **Track Order**, switched to **Services**, used **Track Booking**,
then logged in as Green Leaf Nursery, opened **Service Bookings** and completed a reschedule through
the new inline form. The same tracking routes are reachable by URL and survive a reload
(`#/orders/:id`, `#/bookings/:id`) — no right-side drawer or modal is involved.

### Test results

- **Backend: 10 suites, 389 checks, 0 failures** — `tracking-api` grew from 64 to **90** checks
  (cancel eligibility, pack-time refusal, concurrent transition, reschedule validation and
  persistence, departure-time cancellation, ownership); all other suites unchanged and green:
  auth-security 27, checkout-integrity 62, garden-service 5, guest 14, locations 23, order-totals 39,
  orders 49, services 41, waitlist 39.
- `e2e_test.sh`: **35 passed, 0 failed**.
- Frontend lint: **0 errors, 125 warnings**; production build: **green**.
- Test file: [tracking-api.test.mjs](backend/test/tracking-api.test.mjs).

### Unsupported tracking capabilities (explicit)

1. **No courier integration.** Product orders have no carrier, tracking number, live location or
   promised delivery ETA. Only nursery-recorded stages appear, with their real timestamps.
2. **No gardener assignment or live GPS.** Service bookings never name an individual provider,
   show a phone number, position or arrival estimate; only vendor-recorded lifecycle events do.
3. **No returns/refunds flow.** Returns, replacements and damaged-in-transit claims are support
   cases; cancelling a completed order is impossible, and a paid order would only be flagged
   `refunded` in the database (no gateway exists — see Phase 13).
4. **No customer-initiated reschedule.** Rescheduling is a vendor action, and it now requires a
   real new slot; customers see the move but cannot request one in-app.
5. **No notifications.** Status changes are visible only when the customer reloads/refocuses the
   page; there is no email, SMS or push event.
6. **No automatic progression.** A stage moves only when the vendor (or the customer, for
   cancellation) actually acts; nothing is time-based.

### Remaining risks

- **Booking slot races are still check-then-insert.** Two customers booking the same service/day/
  slot simultaneously can both pass the clash check; there is no unique constraint behind it. The
  per-day cap has the same shape. This is a booking-integrity gap, not a tracking one.
- **Order events do not record an actor** (booking events do). A cancellation is visible with its
  note, but the timeline cannot say whether customer, vendor or admin performed it.
- Phase 13 limitations stand: no payment gateway, no backups, no delivery-area enforcement, no
  session revocation, ambiguous duplicate plant slugs.
- **Test data added:** demo customer `tracking.demo.<timestamp>@example.com` (password `password123`),
  order `#78BAC458` left in `preparing` (one stock unit consumed), and two rescheduled bookings
  (`91ACF0E8`, `3AD522FE`). The tracking suite also leaves its own bookings/orders (all cancelled
  except the completed/rejected lifecycle fixtures) in the dev database.

---

## Phase 15 — Security/authorization audit & responsive QA (2026-10-22)

Scope: the post-tracking pass over customer/vendor/admin ownership, request validation, rate
limits, secrets/CORS, SQL construction, real coverage data, and a 7-viewport responsive sweep of
every customer-facing route. Fixes below were verified in the running app and against the live
API; no production data was touched.

### Security evidence (re-run in this gate against the local API)

| Check | Probe | Result |
|---|---|---|
| Admin signup escalation | `POST /api/auth/signup` with `role:"admin"` in the body | account created with role **customer** (body role ignored) |
| Customer → admin API | `GET /api/admin/stats` with a customer token | **403** |
| Cross-customer order | customer B reads customer A’s `GET /api/orders/:id` | **403**; owner gets **200**; guest gets **401** |
| Cross-vendor booking write | vendor B `PATCH /api/services/my/bookings/:id/status` (suite) | **404** (no existence leak), ownership enforced per row |
| Login abuse | 12 wrong-password logins for one email | ten **401**, then **429** (per IP+email) |
| Upload content | text file posted to `POST /api/uploads/plant` | **400** (image-only, size-capped, stored under a generated name) |
| SQL injection | `GET /api/plants?search=' OR 1=1--` | **200**, 0 rows — parameterized, no error leak |
| Error bodies | every failure above | generic messages only; no stack, SQL, token or config in responses |
| Delivery coverage | order to a Noida vendor with a Gurugram society / bogus id | **409** “<vendor> does not deliver to <society> yet”; **400** “society no longer exists” |
| Order validation | quantity 9999 | **400** “whole number between 1 and 99” |
| Production secret/CORS gates | boot with `NODE_ENV=production` and (a) no `ALLOWED_ORIGIN` (b) a 5-char secret (c) the dev fallback secret | all three **refuse to start** (exit 1) |
| CORS allow-list at runtime | production-mode instance, `Origin: https://niva.example` vs `https://evil.example` | allowed origin gets `Access-Control-Allow-Origin`; evil origin gets none |

Password handling is bcrypt (cost 10) at signup and in the admin script; sessions are HS256 JWTs
(`JWT_EXPIRES_IN`, default 7d) held in `localStorage`; the schema carries 42 foreign keys, 22
checks and 21 unique constraints. Admin role changes and vendor approvals emit `[audit]` lines to
the process log (not persisted — see Phase 16, B3).

### Defects found and fixed in this pass

| # | Defect (evidence) | Fix | Files |
|---|---|---|---|
| Q1 | **The “Add Entire Garden to Cart” CTA was clipped at 320px.** Its nowrap label painted 49→334px in a 312px viewport (parent column only 215px wide). `document.scrollWidth` stayed 312 because an ancestor clipped it, so it never showed a scrollbar — the button text was simply cut off. | The CTA may wrap and is capped at `maxWidth: 100%`; verified at 49→263px, no overflow. | [InspoTeaser.jsx](frontend/src/components/home/InspoTeaser.jsx) |
| Q2 | **The mobile bottom bar covered the footer’s last row.** At the page bottom the 66px fixed bar (top 574) sat over the copyright (565–585) and the Privacy/Terms/Shipping links (bottom 608); `.main-content`’s mobile padding does not extend past `<footer>`. | The footer gets `padding-bottom: 104px` at ≤768px; verified copyright bottom 513 and links 536, both clear of the bar. | [Footer.jsx](frontend/src/components/common/Footer.jsx) |
| Q3 | **A #/login deep link stayed pinned over the next page.** Navigating `#/login → #/plants` (or `#/community`) left the login dialog open on top of the new view with no way forward but its ✕; closing it — or **signing in from it** — also left `#/login`/`#/signup` in the URL, so a reload re-opened the dialog (even for a signed-in user). | Any non-auth route now closes the auth modal, and once it closes (✕/overlay **or** a successful login/signup) a `#/login`/`#/signup` hash is rewritten to `#/` with `replaceState` (no navigation, no reopen). Verified: `#/signup` → close → hash `#/`; `#/login` → sign in → hash `#/`, session restored, no dialog. | [App.jsx](frontend/src/App.jsx), [AuthModal.jsx](frontend/src/components/auth/AuthModal.jsx) |
| Q4 | **The order-placed confirmation survived navigation** and stacked under the next page’s dialog (e.g. a booking modal opened from Services). | Any route change dismisses the confirmation; placing an order does not change the hash, so it remains visible where it belongs. Verified both ways: after a fresh order the modal showed **Order Placed • 65CA6357**, and navigating to `#/orders` left **0** modals on screen. | [App.jsx](frontend/src/App.jsx) |
| Q5 | **Cancelling an order or booking was one tap, irreversible.** Clicking “Cancel” on a pending order immediately cancelled it and restored stock — verified by accident during the audit (order F091AE0C). | Two-step inline confirm (the vendor-portal pattern): the first tap arms the button (“Confirm cancel?”), the second commits. Applied to both lists and both tracking pages. | [MyOrdersView.jsx](frontend/src/components/auth/MyOrdersView.jsx), [MyServiceBookings.jsx](frontend/src/components/services/MyServiceBookings.jsx), [OrderTrackingView.jsx](frontend/src/components/orders/OrderTrackingView.jsx), [BookingTrackingView.jsx](frontend/src/components/services/BookingTrackingView.jsx) |
| Q6 | **Vendor data fell back to demo mocks on any API error.** If the API was unreachable (or `VITE_API_URL` was unset in a deploy), the vendor list, storefront and listings rendered invented shops/plants; a failed profile `PATCH` returned a mock “updated” profile, so Settings showed a success toast for a save that never reached Postgres. | All four fallbacks removed — failures now surface through the views’ existing error states/toasts (verified: `/vendors` still renders 17 live stores). | [vendorsApi.js](frontend/src/lib/vendorsApi.js) |

### Responsive / interaction sweep

Seven viewports (320, 375, 430, 768, 1024, 1280, 1440) × 16 routes: Home, Shop, plant detail,
cart, wishlist, login, signup, checkout, My Orders, order tracking, Services, booking tracking,
GardenBuilder, Community, My Garden and vendor storefront (plus the footer at the page end).
Every route reported `document.scrollWidth === viewport width` at every width; the only two
overflow/clipping defects were Q1 and Q2 above, both fixed and re-checked. Overlay geometry was
measured with animations disabled (the preview webview does not composite frames, so a frozen
`translateX(100%)` slide-in reads as off-screen): cart and wishlist drawers fit 0→312 at 320px,
the auth/checkout/booking/order-success dialogs fit 8→304 with 32px vertical margins, and the
`#/garden` filter chips remain in an intentional horizontal scroller.

Interaction checks in the running app: cart and wishlist buttons still add/sync (wishlist row
re-read from the API after the click), add-to-cart and wishlist produce **no right-side popup**,
validation errors render next to their fields, the order **Order Placed • F091AE0C** confirmation
and booking **Booking requested • DBAFD132** confirmation both matched real persisted rows, the
order timeline at 320px shows only recorded stages (“Pending · no date yet” for the rest), the
booking timeline matches the chosen date/slot, and the destructive-cancel confirmation is now
present (Q5).

### Remaining UX risks (not fixed — outside the “verified issue” list)

- Several inline text controls are below the 24px touch-target guideline at 320px (“Log in” 16px
tall, “Forgot password?” 15px, 23×23 show-password button). Usable, but tight.
- A decorative “🌿” emoji in the society teaser paints ~4px past its 264px box and is clipped by
the card’s `overflow:hidden` — cosmetic only.
- Dev-mode duplicate API calls (React StrictMode double effect) inflate the network panel; they
are not present in the production build.

---

## Phase 16 — Final launch-readiness gate (2026-10-22)

Scope: end-to-end re-verification of the customer, vendor and administrator journeys; database
persistence, authorization, stock, totals, booking status and payment behaviour; production build
and every automated suite; environment/HTTPS/secret/migration/backup review; and an inventory of
remaining mock or simulated behaviour. Nothing was deployed, no live payments were enabled and no
production data was touched. All work ran against the local embedded Postgres (`.pgdata`) and the
local API on `:4000`.

### What this gate changed

| Change | Why |
|---|---|
| [e2e_test.sh](backend/e2e_test.sh) now selects a real society (`GET /api/locations/societies?q=Noida`) and creates its vendor with `deliveryAvailable: true` | The suite had gone stale after delivery-area enforcement landed: checkout answered **400** (“Select your society…”) and six later checks cascaded to **404**. The API was right; the test was wrong. Suite is back to **35/35**. |
| Removed vendor mock fallbacks ([vendorsApi.js](frontend/src/lib/vendorsApi.js)) | Prevented invented stores/plants and a fabricated “saved” vendor profile (Phase 15 Q6). |
| The UX fixes Q1–Q6 from Phase 15 | Verified responsive/dialog/destructive-action defects. |

### Critical journeys — verified end to end

| Journey | Evidence |
|---|---|
| **Customer: browse → cart → checkout → tracking** | Signed-up customer, added a plant, completed the 3-step checkout at 320px, got **Order Placed • F091AE0C**; `GET /api/orders/mine` returned it as `pending` with 1 item; My Orders showed it first with Track Order; `#/orders/<id>` rendered the persisted timeline (one recorded stage, the rest “Pending · no date yet”) and the explicit “no courier tracking number” note. |
| **Customer: services booking → tracking** | Booked “Plant Consultation” (The Potting Shed) through the 4-step modal: date Fri 23 Oct, slot 10:00 AM → **Booking requested • DBAFD132**; `GET /api/services/mine` returned `requested` with exactly that date and slot; `#/bookings/<id>` showed the request event and “Awaiting vendor confirmation”. |
| **Customer: account data isolation** | Customer B → customer A’s order **403**; guest **401**; own order **200** (Phase 15 table). |
| **Vendor: portal, orders, status change, services** | Logged in as Green Leaf Nursery; dashboard/overview, Orders, Listings, My Services and Service Bookings all load live rows. Accepted pending order **B4F8DAE7** in the console; `GET /api/orders/vendor` then returned `accepted` with events `pending → accepted`. |
| **Vendor: scope isolation** | Another vendor cannot read or transition a booking/order it does not own — **404**, covered by the tracking suite (91 checks) and the services suite (41). |
| **Administrator: provisioning and console** | A fresh admin was provisioned with `ADMIN_PASSWORD=… node scripts/create-admin.mjs gate.admin@example.com --create` (operator script; password from env, never argv/log). `#/admin` then rendered real aggregate numbers from Postgres (at read time: 19 plants, ~370 orders, ~355 users, ₹0 paid revenue, ~100 pending orders — inflated by test data) and the Orders page listed real rows with payment states. **However, the old seeded `admin@niva.com` account is still present and still accepts the published password** — see B0. |
| **Administrator: privilege boundaries** | Customer token on `/api/admin/*` → **403** (e2e + probe); admin role changes require an admin token and emit an audit line. |

### Payments and money

- `PAYMENTS_LIVE=false` (the shipped default): an online (UPI) checkout returns **201** with
  `paymentStatus: "test"` and reference `test_<hex>` — observable test mode, never “paid”.
- With `PAYMENTS_LIVE=true` the `/api/orders/:id/pay` endpoint returns **503** rather than
  fabricating a capture (Phase 13 behaviour, unchanged and covered by the suite).
- Every amount (subtotal, delivery fee, discount, installation, total) is recomputed from locked
  database prices; the browser cannot send money values (order-totals suite, 40 checks).
- Stock is decremented under row locks, restored once on cancellation, and concurrent buyers of
  the last unit cannot oversell (checkout-integrity suite, 63 checks).

### Database, authorization and persistence

Row-level evidence for the two journeys above (queried directly with `pg`, not through the API):
`orders` id `f091ae0c…` → `status=cancelled`, `subtotal=149.00`, `delivery_fee=99.00`,
`total_amount=248.00`, `payment_status=test`, `payment_reference=test_8fb7b9910b0f3548`, with
`order_events` `pending → cancelled`; `vendor_service_bookings` id `dbafd132…` →
`status=requested`, `scheduled_slot=10:00 AM`, `scheduled_date` 2026-10-23 IST (stored as a `date`,
which is why the API casts it back to `YYYY-MM-DD`), with one `requested` event whose
`actor_role=customer`. The order is `cancelled` because Q5’s one-tap cancel was fired once during
the audit to prove the defect.

Schema-level: 42 foreign keys, 22 checks, 21 unique constraints; `updated_at` triggers; PostGIS
distance helpers. Application-level: every `/api/account/*`, `/api/orders/*` and
`/api/services/*` read/write resolves ownership from the JWT subject (never a client-supplied id),
with `requireAuth`/`requireRole` middleware and per-row checks; invalid UUIDs answer **400**, and
unknown or foreign rows **404**. Duplicate status transitions are locked and answer **409**.

**Known integrity gap (unchanged):** booking slot clashes are check-then-insert; there is no
unique constraint on `(service_id, scheduled_date, scheduled_slot)`, so two simultaneous bookings
for the same slot can both succeed. The per-day cap has the same shape.

### Tests, lint and build (run in this gate)

| Check | Command | Result |
|---|---|---|
| Backend suites | `node test/{auth-security,orders-api,checkout-integrity,order-totals,tracking-api,services-api,guest-api,locations-api,waitlist-api,garden-service}.test.mjs` | **394 checks, 0 failures** (27 / 51 / 63 / 40 / 91 / 41 / 14 / 23 / 39 / 5) |
| End-to-end API script | `bash e2e_test.sh` | **35 passed, 0 failed** (after the society/delivery fix above) |
| Frontend lint | `npm run lint` | **0 errors, 125 warnings** (pre-existing component-size/style warnings) |
| Production build | `npm run build` | **green**, 30 assets, ~3.6 MB `dist` (main JS 400 kB / 105 kB gzip) |

Every row above was re-run after a full restart of the API, the embedded Postgres and the dev
server, and after the last frontend edits, so the numbers describe the files as they now stand:
394 + 35 checks green, 0 lint errors, build green. The admin console was also re-checked live in
that restarted environment (`#/admin` rendered 346 customers / 19 vendors / 396 orders / ₹0 paid
revenue from Postgres; `#/admin/orders` listed real rows with `payment: pending` and per-order
status), and B0 reproduced identically (`POST /api/auth/login` for `admin@niva.com` returned **200**
with `role: admin`, and `/api/admin/stats` reports `admins: 2`).

Not run: any browser/E2E framework (none exists in the repo — the UI was driven through the
preview browser, and the API through the two suites above), and `npm audit`-style dependency
scanning (no such script is configured).

### Operations review

| Area | State | Evidence |
|---|---|---|
| Environment config | **Good** | `backend/.env.example` documents every variable; `.env` files are gitignored (only the two examples are tracked); frontend reads `VITE_API_URL` only. |
| Secret handling | **Good** | Production boot refuses the dev JWT fallback, refuses secrets shorter than 32 chars, and refuses to start without `ALLOWED_ORIGIN` (all three verified). No secret is committed; the admin script takes the password from env/prompt, never argv. |
| HTTPS | **Deployment-provided, unverified** | Render/Vercel terminate TLS (`render.yaml`, `vercel.json`); helmet sets HSTS. No code-level enforcement, no cookie strategy (JWT lives in `localStorage`), and no real certificate/redirect has been exercised — no production deployment exists to test. |
| CORS | **Good** | Allow-list from `ALLOWED_ORIGIN`, verified at runtime: allowed origin gets the header, a foreign origin does not. |
| Migrations | **Partial** | `apply-schema` plus seven idempotent `migrate:*` scripts, documented in order — but **no ledger**: nothing records what ran, and a fresh environment depends on an operator following the README exactly. |
| Backups | **Missing** | No `pg_dump`, snapshot, retention or storage configuration anywhere in the repo or docs; the only database is the local `.pgdata` (embedded) or a Supabase string whose backup tier is unknown. |
| Recovery | **Unverified** | No restore procedure and no restore drill. Recovery currently means “run the schema and hope the host has a snapshot”. |
| Monitoring | **Partial** | `/health` is DB-aware (503 when the pool fails) and Render can poll it. No error tracking, alerting, uptime checks or log retention beyond the platform’s stdout. |
| Audit trail | **Partial** | Admin role changes and vendor approvals write `[audit]` lines to stdout; nothing persists them, and ordinary order/booking transitions record no actor on the order side. |

### Remaining mock, simulated or misleading behaviour

1. **Demo seed data** — plants, vendors, societies and community posts are seeded demo rows. Fine
   for a pilot, must not be mistaken for a live catalogue. `npm run seed` is documented as
dev-only and never creates an admin unless both admin env vars are set.
2. **AI garden generation** — real providers (Leonardo/Hugging Face) only when keys are present;
   without them the endpoint reports `AI_NOT_CONFIGURED` and the UI shows an honest notice (no
   fabricated images).
3. **Test payments** — recorded as `test`, clearly labelled in the UI (“Test Payment Reference”).
4. **Delivery promises exceed operations** — the hero advertises **“4h Delivery”** and product
   cards show **“Delivery tomorrow”** (stored in plant attributes) while the order timeline states
   there is no courier and no promised ETA. These are copy/marketing claims, not tracked data.
5. **No notifications** — status changes are visible only on reload/refocus; there is no email,
   SMS or push. Nothing in the UI claims otherwise.
6. **Community/society content** — seeded posts and neighbours are illustrative; likes/comments
   are real rows once users act.

### Launch-requirement status

| Requirement | Status |
|---|---|
| Customers see only their own profile/cart/wishlist/orders/bookings | **Complete** (verified: 401/403/200, owner-scoped SQL) |
| Vendors manage only their own products/inventory/bookings | **Complete** (404 across vendors; own-row checks) |
| Admin only via trusted provisioning | **Complete** (signup forces `customer`; operator script; seed guard) |
| Server-side auth + role/ownership on every endpoint | **Complete** for audited routes (all mounted routers reviewed; suites cover the rest) |
| Request validation (bodies, params, uploads, transitions) | **Complete** |
| Rate limiting on login/signup/sensitive writes | **Complete for one instance** (in-memory store) |
| Password hashing, session handling, secrets, CORS | **Complete** (bcrypt, HS256 JWT, fail-closed boot, allow-list) |
| SQL injection prevention | **Complete** (parameterized queries; injection probe returns 0 rows) |
| Real coverage data for delivery/services | **Complete** (society id required; 409 outside vendor city) |
| DB permissions, error hygiene, logging, PII | **Partial** — generic errors and scoped queries are good; DB roles are the host default and the audit trail is not persisted |
| Automated tests / build / lint | **Complete** (394 + 35 checks; build green; 0 lint errors) |
| Backups + restore | **Missing / untested** |
| Migration ledger | **Missing** |
| Real payment gateway | **Missing (intentional)** — COD + test-mode only |
| Email verification / password reset / token revocation | **Missing** |
| HTTPS + production headers on a real host | **Untested** (config only) |

### Test data created during this gate (local database only)

New accounts (`gate.admin@example.com` and `gateqa2.*@example.com`, plus several probe customers),
orders `F091AE0C` (cancelled, stock restored), `65CA6357` (pending) and `B4F8DAE7` (accepted by
Green Leaf), one UPI test-mode order, and booking `DBAFD132` (requested, Fri 23 Oct 10:00 AM). The `e2e_test.sh` run
adds its own throw-away vendors, plants, orders and reviews (stamped accounts, cancelled where
relevant). No production data exists or was touched.

### Prioritized blockers

| # | Blocker | Evidence | Recommended fix |
|---|---|---|---|
| **B0** | **The seeded `admin@niva.com` account still authenticates as admin** | Re-verified after the final restart: `GET /api/admin/stats` reports `admins: 2`, and `POST /api/auth/login` with `admin@niva.com` and the published password returns **200** with `role: admin` (the other admin is `gate.admin@example.com`). Nothing in the seed or UI warns that this row exists. | Delete the row (after confirming another admin exists) or add an operator password-reset path and use it. The create-admin script deliberately never changes an existing password, so SQL or a reset flow is required: `delete from users where email = 'admin@niva.com';` — then re-check `select email from users where role='admin'`. |
| **B1** | **No database backup or restore capability** | No dump/snapshot/retention code or documentation; no restore drill; local DB is `.pgdata`, hosted tier unknown | Enable the provider’s automated backups + PITR (or a nightly `pg_dump` to object storage with 30-day retention), document the restore runbook, and perform one timed restore into a scratch database |
| **B2** | **No live payment gateway** | `PAYMENTS_LIVE=false`; `/pay` answers 503 in live mode; online orders sit at `test` | Decide the pilot is COD-only (and say so in the UI), or integrate a gateway (Razorpay/Stripe) with webhook-confirmed capture before taking money |
| **B3** | **Privileged actions are not audited durably** | `[audit]` lines go to stdout only; order events carry no actor | Persist an `audit_log` table (actor, action, target, before/after, IP) for admin role changes, vendor approvals, refunds and status overrides |
| **B4** | **No account lifecycle security** | No email verification, no password reset, no session revocation (7-day JWT, `localStorage`) | Add verification + reset tokens, short-lived access tokens with refresh/revoke, and a logout-everywhere path |
| **B5** | **No migration ledger** | `database/README.md` states it explicitly | Add a `schema_migrations` table written by each script (or adopt a migration runner) before the first production schema change |
| **B6** | **Rate limits are per-process memory** | `express-rate-limit` default store; resets on restart, multiplies behind >1 instance | Move to a shared store (Redis/Upstash) before scaling past one instance |
| **B7** | **Booking slot race** | No unique constraint on service/date/slot; simultaneous bookings both pass the clash check | Add a partial unique index on active bookings and handle 23505 as 409 |
| **B8** | **Delivery promises exceed reality** | Hero “4h Delivery”, cards “Delivery tomorrow”, tracking page says no ETA is promised | Align copy with what the platform can actually promise, or surface a vendor-confirmed window |
| **B9** | **No monitoring/alerting** | Only `/health`; no error tracking or uptime alerts | Add Sentry (or equivalent) + an external uptime check on `/health` and the storefront |

### Verdict — **NOT READY**

The application layer is in materially better shape than at the last audit: authorization is
enforced per row and verified with live probes (401/403/404/200), money is computed server-side,
stock cannot be oversold by concurrent buyers, delivery and service availability come from real
society rows, test payments are honestly labelled, and every automated check is green
(394 backend checks, 35 end-to-end checks, 0 lint errors, production build succeeds). The
customer, vendor and administrator journeys all complete against persisted data, and the
responsive sweep found only two real layout defects — both fixed.

It is **not** ready for a wider launch, and I would not yet call it pilot-ready either. One
code-adjacent defect is immediate: **the seeded `admin@niva.com` account still logs in as admin
with the published password (B0)** — rotate or delete it before anything leaves this machine. The rest of
the failing gates are operational rather than cosmetic: **no backup or restore capability (B1)**,
**no real payment path (B2)**, **no durable audit trail for privileged actions (B3)**, **no
account-verification/reset/revocation flow (B4)** and **no migration ledger (B5)**.
None of those can be proven by the test suites, and no production deployment exists on which
HTTPS, headers, backups or restore could be exercised — so none of them are claimed here.

**To reach “READY FOR A CONTROLLED PILOT”:** remove the seeded `admin@niva.com` row and confirm
the remaining admin can log in (B0, ~1 minute), enable and *test-restore* a backup (B1), state and
enforce COD-only payments in the UI for the pilot (B2), add the audit table (B3), add a migration
ledger (B5), and deploy a staging instance to verify TLS/HSTS/CORS/health on a real host. B4, B6–B9
can follow before opening signups publicly. This is not a security certification and not a
guarantee — it is the evidence gathered above, with its limits stated.

---

## Phase 17 — Final launch-readiness audit (2026-10-26)

Scope: a fresh, independent re-audit of the areas requested for this gate — database and
authentication, product orders, service bookings, security, UI/responsiveness, automated tests and
production readiness. Nothing was deployed, no live payment was enabled, no schema or user data was
deleted, and no blocker was fixed in this pass. All work ran on this machine: embedded Postgres
(`backend/.pgdata`, `:5433`), the API on `:4000`, the Vite dev server on `:5173` (loopback), and the
Freebuff browser at 390×844 and 320×568. A reproducible probe was added at
[qa/audit-phase17-probe.mjs](qa/audit-phase17-probe.mjs) (39 assertions in this run; creates stamped
throw-away accounts and cancels what it creates). Its vendor-confirmation assertions take the
vendor account from `AUDIT_VENDOR_EMAIL` / `AUDIT_VENDOR_PASSWORD` and skip when those are unset,
so no password is committed in the probe.

### Overall verdict: **NOT READY**

The app is materially the same as Phase 16 and still behaves correctly where it matters: money is
computed from locked database prices, stock cannot be oversold, cross-account reads answer
403/401, test payments are labelled `test` and never `paid`, delivery needs a real society row, and
bookings and orders persist with their event history. All automated gates pass. It is still not
ready for a controlled pilot, for two different reasons:

1. **Known credentials still work.** The seeded `admin@niva.com` account authenticated as admin
during this run (the e2e suite logs in with it), and the seeded vendor `greenleaf@niva.com`
   authenticated for the booking probe. Batch B/B.1 removed both passwords from the seeds,
documentation, tests and e2e script, so the repository no longer publishes them — but the
accounts still authenticate with the legacy values until an operator rotates them.
2. **A new customer-facing dead end.** Guest checkout has no sign-in handoff (NF1), so the fastest
   purchase path fails with a developer error message instead of asking the visitor to log in.

The operational gates from Phase 16 (backups, gateway, audit trail, migration ledger, account
lifecycle) are all unchanged and unproven.

### Requirement-by-requirement results

| # | Check | Classification | Evidence (this run) |
|---|---|---|---|
| 1 | PostgreSQL persistence | **VERIFIED WORKING** | 28 public tables; 379 users / 421 orders / 186 bookings / 19 plants; the orders and bookings created below were read back with `pg`, not just the API. |
| 1 | Signup, login, duplicate email | **VERIFIED WORKING** | Signup 201; duplicate email 409; correct login 200 + JWT; wrong password 401 with a generic body; guest `/me` 401. |
| 1 | Password hashing | **VERIFIED WORKING** | All 379 password hashes are bcrypt `$2b$10$`, 60 chars. No plaintext column exists. |
| 1 | Session persistence | **VERIFIED WORKING** (within token lifetime) | A 7-day JWT stored in `localStorage` on 23 Oct still authenticated `/api/auth/me` on 26 Oct across reloads; claims carry role/sub/exp. |
| 1 | Token revocation / logout-everywhere | **NOT IMPLEMENTED** | No refresh/revoke endpoint; logout only deletes the client token. |
| 1 | Email verification, password reset | **NOT IMPLEMENTED** | No routes or UI (grep for reset/verify/refresh returned nothing). |
| 1 | User-data isolation | **VERIFIED WORKING** | Another customer read an order → 403; guest → 401; owner → 200; other customer's booking → 403/404; customer on `/api/orders/vendor` → 403. |
| 1 | Admin provisioning | **IMPLEMENTED BUT NOT FULLY VERIFIED** | `scripts/create-admin.mjs` exists (not re-run); live DB still has two admins including the seeded one (B0). |
| 1 | Migration ledger | **NOT IMPLEMENTED** | No `schema_migrations` (or similarly named) table exists; `database/README.md` says so explicitly. |
| 2 | Live inventory | **VERIFIED WORKING** | Plant quantity decremented on checkout and restored on cancel (probe asserted both); 63-check integrity suite green. |
| 2 | Checkout totals and delivery fees | **VERIFIED WORKING** | UI order: ₹298 items + ₹99 delivery = ₹397, all computed server-side; probe matched price+fee; 40-check totals suite green. Multi-vendor carts split the fee by weight (e.g. ₹46.52 + ₹52.48) as designed. |
| 2 | Payment verification | **NOT IMPLEMENTED** | No gateway/webhook; `/pay` writes `test_<hex>` and `payment_status='test'`; with `PAYMENTS_LIVE=true` it returns 503. Honest, but not a payment path. |
| 2 | Order persistence | **VERIFIED WORKING** | Order `32212ED9` present in `orders` + `order_items` + `order_events` with COD `pending`, total ₹397; appears in My Orders and survives reload. |
| 2 | Cancellation | **VERIFIED WORKING** | Two-step Confirm in the UI → `cancelled`, event `pending → cancelled`, stock restored, cancel button removed. |
| 2 | Order tracking | **VERIFIED WORKING** | `#/orders/<id>` renders only persisted events, with “Pending · no date yet”, “no courier tracking number” and “no ETA promised” notes. |
| 2 | Guest checkout handoff | **BROKEN / INCOMPLETE** | See **NF1**. |
| 3 | Booking persistence | **VERIFIED WORKING** | UI booking `06478A81` (Plant Consultation, 27 Oct, 05:00 PM, ₹199) persisted as `requested` and appeared in My Orders → Services after reload. |
| 3 | Vendor availability / slot clash | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Clash + per-day cap checks exist and answer 409; the check-then-insert race is still unguarded (B7 — no unique index on service/date/slot confirmed by `pg_indexes`). |
| 3 | Status updates | **VERIFIED WORKING** | Vendor `requested → accepted` (200) in the probe with the persisted history `requested → accepted`; invalid transitions 409 in the suite. |
| 3 | Booking history | **VERIFIED WORKING** | `vendor_service_booking_events` carries `status`, `note`, `actor_role`, `occurred_at`; tracking page renders the timeline. |
| 3 | Customer/vendor access control | **VERIFIED WORKING** | 403/404 across customers; vendor sees only its own bookings; suites cover cross-vendor 404s. |
| 3 | Vendor reschedule | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Server requires and persists a new date/slot (code reviewed, covered by the 41-check services suite); not driven through the UI in this pass. |
| 4 | Authentication / authorization | **VERIFIED WORKING** (except B0) | 39/39 live probes; 394 backend checks; admin API refuses customers (403); vendor portal redirects customers to vendor login. |
| 4 | Input validation | **VERIFIED WORKING** | Invalid UUID → 400; missing society → 400; unknown booking status → 400; unknown/foreign rows → 404; duplicate checkout replays the order. |
| 4 | Rate limiting | **VERIFIED WORKING** (single instance) | Failed-login throttle returned 429 in the probe; login/signup keys are IP+email and per-IP; in-memory store remains a scaling limit (B6). |
| 4 | Secret management | **VERIFIED WORKING** | Production boot refused (exit 1) with the dev-fallback secret, a <32-char secret, and a missing `ALLOWED_ORIGIN` — all three reproduced. No secret is tracked; `.env` is gitignored. |
| 4 | CORS | **VERIFIED WORKING** | A second API instance started with `ALLOWED_ORIGIN=http://localhost:5173` echoed that origin and sent **no** CORS header to `http://evil.example`. |
| 4 | Security headers / HTTPS | **IMPLEMENTED, DEPLOYMENT-DEPENDENT** | HSTS (`max-age=31536000; includeSubDomains`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, COOP/CORP present on `/health`; TLS termination exists only in Render/Vercel config, not exercised on a real host. |
| 4 | SQL injection / uploads | **VERIFIED WORKING** (suite evidence) | Parameterized queries and the injection probe are covered by the security suite; the image-only upload filter was not re-probed this pass. |
| 4 | Known/seed credentials | **BROKEN** | B0: the e2e suite authenticated as the seeded admin; the services suite and this probe authenticated as the seeded vendor. |
| 5 | Customer journey | **VERIFIED WORKING**, two exceptions | Browse → product page → cart → checkout (signed in) → confirmation → My Orders → track → cancel all worked; NF1 and NF2 are the exceptions. |
| 5 | Vendor journey | **VERIFIED WORKING** | Vendor login → overview (302 order requests, 5 plants) → Orders (live rows, accept/decline) → My Services (6 services, areas/bookings tabs) at 390px. |
| 5 | Admin journey | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Admin API worked via e2e (vendor approval); the console refused a customer correctly. The admin console UI itself was not exercised with a real admin in this pass (the only known admin login is the compromised seeded one). |
| 5 | Mobile layouts | **VERIFIED WORKING** | Customer pages at **both** 390×844 and 320×568: home, plants, product, services, My Orders, order tracking and booking tracking all report `scrollWidth` 312 on a 320px viewport (no horizontal overflow). Vendor dashboard, orders and services were checked at 390×844. The order-confirmation CTA is fully visible inside the panel at the end of the body scroll at `320×568` and `390×844` (301px wide, wrapping). |
| 5 | Navigation | **BROKEN / INCOMPLETE** | “View my bookings” on the booking-success sheet only closes the sheet and leaves the Services page; the following `#/orders` navigation was briefly rewritten back to `#/gardener` before settling (NF5). |
| 5 | Unnecessary popups | **VERIFIED WORKING** | No unsolicited modal appeared during the sweep; footer policy/FAQ copy is inline; only user-initiated dialogs opened. |
| 5 | Browser console | **VERIFIED WORKING** (known 401s) | No React errors or warnings across the sweep; the only console errors were five expected 401s produced by the guest checkout attempts (NF1). |
| 5 | Image fallbacks | **BROKEN / INCOMPLETE** (minor) | Vendor and product cards render `<img>` with no `src`, producing broken-image icons when a cover/photo is absent (NF4). |
| 6 | Backend suites | **VERIFIED WORKING** | 394 checks, 0 failures (27/51/63/40/91/41/14/23/39/5). |
| 6 | End-to-end script | **VERIFIED WORKING** | `bash e2e_test.sh` → 35 passed, 0 failed. |
| 6 | Frontend lint | **VERIFIED WORKING** | 0 errors, 125 warnings (pre-existing). |
| 6 | Production build | **VERIFIED WORKING** | `vite build` green in 1.82s; main bundle 400.54 kB (105.09 kB gzip). |
| 7 | Environment variables | **VERIFIED WORKING**, doc defect | Every variable documented in `backend/.env.example`; two documentation defects (NF6). |
| 7 | HTTPS configuration | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Platform TLS only (`render.yaml`, `vercel.json`); HSTS verified, no real certificate/redirect test. |
| 7 | Migrations | **IMPLEMENTED BUT NOT FULLY VERIFIED** | Schema + seven idempotent scripts, manual order, no ledger (B5). |
| 7 | Backups / recovery | **NOT IMPLEMENTED** | No `pg_dump`/snapshot/restore code, config or runbook (B1). |
| 7 | Payment configuration | **IMPLEMENTED, NOT A GATEWAY** | `PAYMENTS_LIVE=false`; online checkout is `test`; live mode fails closed with 503 (B2). |
| 7 | Delivery-area restrictions | **VERIFIED WORKING** | Checkout without a real society id → 400; order requires `deliverySocietyId`; service areas are per-vendor rows (409 outside area). |
| 7 | Monitoring / CI | **NOT IMPLEMENTED** | DB-aware `/health` only; no error tracking, uptime alert or CI workflow (B9). |

### New findings in this pass

| # | Finding | Where | Severity |
|---|---|---|---|
| **NF1** | **Guest checkout dead-ends with a raw API error.** Signed out, “Buy Now” opens the full 3-step checkout; at step 2/3 it shows `Missing or malformed Authorization header.` and “Pay ₹397 & Place Order” fails with the same string. No sign-in prompt is offered anywhere in the flow. The stale error also survives signing in and reappears on step 3 of the next attempt. | [CheckoutModal.jsx](frontend/src/components/checkout/CheckoutModal.jsx), [GardenContext.jsx](frontend/src/context/GardenContext.jsx) (`placeOrder` / `orderError`), [api.js](frontend/src/lib/api.js) | High (blocks the fastest purchase path; leaks an internal error message) |
| **NF2** | **My Garden is mock data presented as the customer's own.** It always shows “Shally's Balcony Garden”, `@shallysgarden`, a fixed Unsplash portrait, “ATS Village … East-facing 8×5 Balcony”, a “Care Plus” plan and three seeded plants, for every signed-in user and for guests. Plants synced from an order appear in-session but revert to the three seeded plants after a reload. | [MyGardenDashboard.jsx](frontend/src/components/myGarden/MyGardenDashboard.jsx) (header at ~L90–L120), [GardenContext.jsx](frontend/src/context/GardenContext.jsx) (`USER_INITIAL_GARDEN`, `syncOrderedPlantsToGarden`), [mockData.js](frontend/src/data/mockData.js) | High (fabricated personal data + no persistence; the confirmation sheet promises a sync that does not survive reload) |
| **NF3** | **Newsletter signup fabricates success.** “Subscribe” clears the field and switches to “Welcome aboard” without calling any API — the address is discarded. | [Footer.jsx](frontend/src/components/common/Footer.jsx) (`joinNewsletter`, ~L170) | Medium (misleading, no data captured) |
| **NF4** | **Missing image fallbacks.** Cards render `<img>` with `src` undefined, so vendor covers and one seeded plant show the browser's broken-image icon. The 15 e2e-created vendors on the local list all hit it. | [VendorsListView.jsx:222](frontend/src/components/vendors/VendorsListView.jsx#L222), [ProductCard.jsx:52](frontend/src/components/shop/ProductCard.jsx#L52) | Low (cosmetic; no failed request) |
| **NF5** | **Booking-success “View my bookings” does not navigate.** It closes the sheet and leaves the user on `#/gardener`; the next `#/orders` navigation was rewritten back to `#/gardener` once before settling. | [BookingModal.jsx](frontend/src/components/services/BookingModal.jsx) success step / hash sync | Low–Medium (dead-end CTA) |
| **NF6** | **Documentation defects.** `backend/.env.example` starts with a duplicated `[TEMPLATE]` line, and its payments comment still says non-COD orders are “marked paid with test_ ref” although they are written as `test` (never `paid`). | [backend/.env.example](backend/.env.example#L1) | Low |

### Blockers (ranked by severity, current status)

| Rank | Blocker | Status this run | Files / systems |
|---|---|---|---|
| **1** | **Known credentials still authenticate (B0).** The seeded `admin@niva.com` account logs in as `admin`, and the seeded vendor `greenleaf@niva.com` logs in as a vendor. Batch B/B.1 removed both passwords from seeds, docs and tests (the suites now require `DEMO_ACCOUNT_PASSWORD` / `ADMIN_PASSWORD` from the environment), so nothing publishes them any more — the accounts themselves are unchanged. | **Open / reproduced.** e2e logged in as admin and approved a vendor; the services suite and the probe logged in as the seeded vendor. DB shows 2 admins. | seed data, [e2e_test.sh](backend/e2e_test.sh), [services-api.test.mjs](backend/test/services-api.test.mjs) |
| **2** | **No backup or restore capability (B1).** | **Open.** No dump/snapshot/retention/restore code, config or runbook anywhere; the only local DB is `.pgdata`. | operations / `render.yaml` |
| **3** | **No real payment gateway (B2).** Online payments are `test`; live mode answers 503. | **Open (intentional).** UPI test order returned `payment_status=test` with a `test_` reference; COD stays `pending`. | [orders.routes.js](backend/src/routes/orders.routes.js#L717), [pricing.js](backend/src/pricing.js) |
| **4** | **Guest checkout dead-ends with an internal error (NF1).** | **New / open.** Reproduced at 390×844 signed out: “Missing or malformed Authorization header.” in the sheet, no login prompt, and the same banner after signing in. | [CheckoutModal.jsx](frontend/src/components/checkout/CheckoutModal.jsx), [GardenContext.jsx](frontend/src/context/GardenContext.jsx) |
| **5** | **No account lifecycle security (B4).** No email verification, no password reset, no session revocation (7-day JWT in `localStorage`). | **Open.** No routes/UI found; a 3-day-old token was still valid on reload (stateless 7-day JWT), and nothing can invalidate it server-side. | [auth.routes.js](backend/src/routes/auth.routes.js), [middleware/auth.js](backend/src/middleware/auth.js) |
| 6 | No durable audit trail (B3) | **Open.** No `audit_log` table; `order_events` has no actor column (verified: only id/order_id/status/note/occurred_at); booking events do record `actor_role`. | [schema.sql](database/schema/schema.sql), admin/vendor routes |
| 7 | No migration ledger (B5) | **Open.** No ledger table; manual script order in [database/README.md](database/README.md). | `database/migrations/*` |
| 8 | Booking slot race (B7) | **Open.** No unique index on `(service_id, scheduled_date, scheduled_slot)`; active duplicates are possible. | [services.routes.js](backend/src/routes/services.routes.js#L686), schema |
| 9 | In-memory rate limits (B6) | **Open.** 429 verified, but state is per process and resets on restart. | [rateLimit.js](backend/src/middleware/rateLimit.js) |
| 10 | Delivery promises exceed operations (B8) | **Open.** Home hero still advertises “4h Delivery” while tracking says no ETA is promised and cards read “Delivery tomorrow”. | [Navbar.jsx](frontend/src/components/common/Navbar.jsx), [PlantDetailPage.jsx](frontend/src/components/shop/PlantDetailPage.jsx), [OrderTrackingView.jsx](frontend/src/components/orders/OrderTrackingView.jsx) |
| 11 | No monitoring / alerting / CI (B9) | **Open.** `/health` is DB-aware; nothing runs on failure, no CI workflow. | `backend/src/app.js`, repository root |

### Tests run and actual results

| Check | Command | Result |
|---|---|---|
| Backend suites (10 files) | `node test/{auth-security,orders-api,checkout-integrity,order-totals,tracking-api,services-api,guest-api,locations-api,waitlist-api,garden-service}.test.mjs` | **394 checks, 0 failures** (27 / 51 / 63 / 40 / 91 / 41 / 14 / 23 / 39 / 5); all exit 0 |
| End-to-end API script | `bash e2e_test.sh` | **35 passed, 0 failed** (“ALL TESTS PASSED”) |
| Live audit probe (new) | `node qa/audit-phase17-probe.mjs` | **39 passed, 0 failed** — auth, orders, cancel/restock, test-mode payment, coverage, booking, vendor status (env-supplied account), isolation, 429 |
| Frontend lint | `npm run lint` (frontend) | **0 errors, 125 warnings**, 70 files |
| Production build | `npm run build` (frontend) | **Green** in 1.82s; largest chunk `index-B71xBQtl.js` 400.54 kB (105.09 kB gzip) |
| Production boot guards | three `NODE_ENV=production node src/index.js` runs | All **exit 1** with the expected refusal (no `ALLOWED_ORIGIN`, dev fallback secret, short secret) |
| CORS allow-list | second API instance on `:4001` with `ALLOWED_ORIGIN` | Allowed origin echoed; foreign origin received **no** CORS header |

No browser/E2E framework is installed in the repo; the UI was driven through the Freebuff browser
and the API through the suites above. `npm audit` is not configured.

### Verified live data (local database only)

- **Order `32212ED9`** — placed through the UI as `audit.ui.1751@example.com`: Krishna Tulsi ×2,
  subtotal ₹298, delivery ₹99, total ₹397, COD `pending`, one `pending` event; then cancelled from
  My Orders (two-step confirm) → `cancelled`, event `pending → cancelled`, stock restored.
- **Booking `06478A81`** — Plant Consultation with The Potting Shed, 27 Oct 2026 05:00 PM, ₹199,
  `requested`, event actor `customer`; visible in My Orders → Services and on
  `#/bookings/<id>` with “Awaiting vendor confirmation”.
- **Probe accounts** `audit.a.*` / `audit.b.*` — COD order cancelled (stock restored), UPI order
  `paymentStatus=test` then cancelled, a booking confirmed by the vendor (`requested → accepted`)
  then cancelled by the customer; cross-account reads 403/401.
- The database is test-inflated and must not be seeded into production: **379 users, 421 orders, 186
  bookings, 20 vendors** (most “Ramesh Plant Depot …” e2e vendors), including two admins. Vendor
  cards for those test stores are publicly listed in the local catalog.

### Issues that can safely wait until after launch

- NF4 (broken-image icons for vendors/plants without a cover) and NF6 (`.env.example` doc defects).
- NF3 (newsletter is cosmetic; remove it or wire it to a real list — it cannot hurt anyone today).
- NF5 (“View my bookings” dead-end; My Orders is still reachable from the account menu).
- B6 in-memory rate limits (single-instance pilot), B7 booking race (low volume), B8 delivery copy,
  B9 monitoring — all important for scale, none blocks a controlled single-society pilot once the
  five ranked blockers are closed.
- NF2 (My Garden mock identity/persistence) should be fixed or clearly labelled before customers
  see it, but it does not affect orders, money or account security.

### Recommended next action

1. **Rotate credentials now (blocker 1):** delete or re-password the seeded `admin@niva.com` and
   `greenleaf@niva.com` rows (after provisioning/confirming a real admin), and remove the published
   passwords from the e2e suite by reading them from environment variables.
2. **Fix the guest checkout handoff (blocker 4):** on “Buy Now”/checkout, require auth first — open
   the login modal, return to the same cart — and replace the raw API error with a customer-facing
   message that clears when the user changes step.
3. **Enable and test-restore a backup (blocker 2):** provider PITR or nightly `pg_dump` to object
   storage, 30-day retention, one timed restore into a scratch database, runbook committed.
4. **State and enforce COD-only for the pilot (blocker 3):** hide/disable UPI/card/net-banking in
   the checkout for the pilot, or integrate a gateway with webhook-confirmed capture.
5. **Add the audit table and migration ledger (blockers 6–7), then deploy a staging instance** to
   verify TLS/HSTS/CORS/health and complete the admin-console UI walkthrough with the new admin.
   B4 (verification/reset/revocation) follows before opening signups publicly.

**Limits of this audit:** no production/staging host exists, so HTTPS, backups, restore and
multi-instance behaviour could not be exercised; the admin console UI was not driven as an admin;
no dependency-vulnerability scan was run; and this is evidence, not a security certification.

---

## Phase 18 — Neighbour chat: real-time integration & end-to-end verification (2026-10-28)

Scope: a verification pass over the Neighbour Community Lend & Borrow feature and its 1:1 chat —
create → request → accept/decline → conversation → refresh → outage recovery — plus the integration
of real-time delivery. Nothing was deployed, the database was not reset, no secrets were exposed and
no payment path was touched. All work ran locally: embedded Postgres (`:5433`), the API with
Socket.IO (`:4000`), Vite on `:5175` (loopback), and the Freebuff browser at 1440×900 and 375×812.

### What the audit found first

The requested "confirm Socket.IO is attached" checks **could not pass as the code stood**: the chat
ran on a 4-second REST poll with no websocket layer at all, in either dependency tree. Rather than
report a false negative, the realtime layer was implemented on the existing architecture and then
verified. The REST/DB foundation from the previous pass (listings, requests, conversations, messages,
state machine) was already real and stayed unchanged.

### Files changed in this pass

| File | Change |
|---|---|
| [backend/src/realtime.js](backend/src/realtime.js) | **new** — Socket.IO server: handshake JWT auth, per-socket `lend:join` / `lend:send`, participant gate, validation, sliding-window limiter, persist-before-ack |
| [backend/src/index.js](backend/src/index.js) | `http.createServer(app)` + `attachRealtime(server)` — Socket.IO shares the one HTTP server, port and origin allow-list |
| [backend/src/routes/lend.routes.js](backend/src/routes/lend.routes.js) | exports `participantConversation` so REST and socket run the identical membership query |
| [backend/test/lend-socket.test.mjs](backend/test/lend-socket.test.mjs) | **new** — 39 assertions over a real websocket |
| [backend/package.json](backend/package.json) | `socket.io` (runtime), `socket.io-client` (dev, tests) — both `^4.8.4` |
| [backend/.env.example](backend/.env.example) | `SOCKET_MESSAGE_RATE_LIMIT`, `SOCKET_MESSAGE_RATE_WINDOW_MS`, `MESSAGE_RATE_LIMIT` documented |
| [frontend/src/lib/lendSocket.js](frontend/src/lib/lendSocket.js) | **new** — socket client: connect/reconnect, room join, ack'd send, `live / connecting / offline` state |
| [frontend/src/components/community/LendBorrowExchange.jsx](frontend/src/components/community/LendBorrowExchange.jsx) | live badge, socket push while live, poll fallback when not, failed-send banner with Retry that keeps the draft |
| [frontend/src/components/community/CommunityView.jsx](frontend/src/components/community/CommunityView.jsx) | removed 5 now-unused icon imports |
| [frontend/vite.config.js](frontend/vite.config.js) | `/socket.io` ws proxy so dev matches the single-origin production path |

**Migrations: none in this pass.** `npm run migrate:lend-borrow` was re-run and reported
`0 change(s) applied` — additive and idempotent as before; no row was updated or deleted.

### Server rules actually enforced (and tested)

- **Auth on the handshake:** same secret/algorithm/maxAge as `requireAuth`, plus a live user-row
  lookup; missing, malformed and forged tokens all fail with one bare `unauthorized`.
- **Membership per socket:** `lend:join` and `lend:send` re-run the participant query every time;
  non-participants and malformed ids get 404 semantics, so threads stay unenumerable.
- **Persist before ack:** the `INSERT` resolves first — an `ok` ack always corresponds to a row that
  `GET .../messages` can read back immediately.
- **Validation:** body trimmed and capped at 1000 chars, non-strings and whitespace rejected,
  `maxHttpBufferSize` 64 KB.
- **Rate limiting:** sliding window per account (`SOCKET_MESSAGE_RATE_LIMIT`, default 120/10 min),
  unit-tested with an injected clock; never keyed by IP.
- **Cleanup:** Socket.IO drops rooms with the socket; per-connection state lives only on `socket.data`.
- **Privacy unchanged:** display names only; no presence/typing/"online" indicators are emitted —
  the green **Live** badge describes *this device's* link, nothing about the other person.

### Actual test results (this run)

| Check | Result |
|---|---|
| `node test/lend-socket.test.mjs` (real websocket, 3 accounts) | **39 passed, 0 failed** — handshake refusals, room membership, live delivery, persist-before-ack, validation, disconnect/reconnect with no duplicates, room silence for non-members, limiter |
| `node test/lend-api.test.mjs` | **65 passed, 0 failed** — incl. accept/decline/cancel/complete state consistency and cleanup |
| `node test/auth-security.test.mjs` | **27 passed, 0 failed** |
| `bash e2e_test.sh` | **35 passed, 0 failed** |
| `npm run lint` (frontend) | **0 errors**, 123 warnings (baseline was 124 — net one fewer) |
| `npm run build` (frontend) | **✓ built** (production build) |
| Authorisation cross-check against a pre-existing conversation | REST GET → 404, REST POST → 404, guest → 401, socket join → `ok:false`, socket send → `ok:false` |

**Browser journey (two separate accounts/sessions, real rows in PostgreSQL):**

1. Neighbour A signed in and posted *“Cordless drill with two batteries”* → row confirmed in `lend_listings`.
2. Neighbour B (separate incognito session) requested it → `lend_requests` + `lend_conversations` rows,
   listing moved `available → requested`.
3. Both threads opened with the **Live** badge (socket connected through the Vite ws proxy).
4. B→A and A→B messages each arrived **without any reload** while the badge stayed `Live`
   (polling is disabled on a healthy socket).
5. **Full refresh of both tabs:** both histories reloaded intact, sender labels correct, and the count
   stayed at 2 over subsequent seconds — no duplicates.
6. **Outage test:** API process tree killed mid-typing → badge flipped to *Reconnecting…*, send
   failed with a `502` banner plus **Retry**, the draft was preserved and the message count unchanged.
   After the API was restarted, **Retry** delivered the message, cleared the banner, and the badge
   returned to `Live`; the other account received that message live as well.
7. **State machine (UI + DB):** accept → `reserved`/`accepted`; “Handed over” → `completed`;
   a second listing requested then **declined** returned to `available`. Both rows verified by SQL.
8. **Layouts:** 375×812 — no horizontal overflow (`scrollWidth == clientWidth`), thread modal fully
   inside the viewport (327×409), send button visible, empty-thread state shown; 1440×900 — 3-column
   grid, no overflow, 560×388 modal, 3 messages, `Live`.

**Failures encountered during this pass:** none in production code. Three issues were on the
verification side and fixed: a Playwright locator miss when opening the thread, a typo in a one-off
authorisation script, and 5 unused icon imports in `CommunityView.jsx` (removed).

### Environment variables

Backend: `DATABASE_URL`, `JWT_SECRET` (≥32 chars in production), `JWT_EXPIRES_IN`, `PORT`,
`ALLOWED_ORIGIN` (required in production — also drives Socket.IO CORS), `TRUST_PROXY_HOPS`,
and optionally `SOCKET_MESSAGE_RATE_LIMIT` / `SOCKET_MESSAGE_RATE_WINDOW_MS` and
`MESSAGE_RATE_LIMIT`. Frontend: `VITE_API_URL` **only** when the API is served from a different
origin; unset means same-origin (the local Vite proxy forwards `/api`, `/uploads` and `/socket.io`
to `:4000`).

### Steps to start and verify locally

```bash
cd backend && npm install && npm start        # embedded Postgres + API + Socket.IO on :4000
cd frontend && npm install && npm run dev     # Vite on :5175 (proxies API + websockets)
# tests, in another shell:
cd backend && node test/lend-socket.test.mjs && node test/lend-api.test.mjs
bash e2e_test.sh
cd frontend && npm run lint && npm run build
# manual: open http://localhost:5175 → Community → 🌿 Lend & Borrow, sign in as two
# accounts in two windows, post/request/open the thread and watch messages arrive live.
```

### Remaining blockers / unfinished work (continue in Freebuff)

- **Phase 17's blockers are unchanged** (seeded credential rotation, backups, COD/payment state,
  staging deploy); this pass did not touch them.
- **Single-instance realtime:** the Socket.IO adapter, rate limiters and socket rooms are in-memory;
  a multi-instance deployment needs `@socket.io/redis-adapter` (and a shared limiter store) plus
  sticky sessions before scaling out.
- **No inbox push:** live delivery only exists while a thread is open. New requests/messages elsewhere
  are not pushed (the Requests tab refreshes on view). Web-push or a `user:` room fan-out would be
  the next step.
- **Split-origin deployment is unverified:** in production with a separate API origin, set
  `VITE_API_URL` and `ALLOWED_ORIGIN`, confirm the websocket survives CORS, and terminate TLS
  before enabling it — no such host exists yet (same limitation as Phase 17).
- **Offline toggle not scriptable** in the Freebuff browser: the disconnected state was verified by
  killing the API (which is also the more realistic failure), not by a network-level toggle.
- Typing indicators and read receipts are deliberately **not** built — they would require presence
  state the privacy rules of this feature exclude.

---

## Recommended next steps

*Recorded 2026-10-19. Phase 11 re-ordered the launch work, Phase 16 set the pilot checklist, and
Phase 17 (2026-10-26) adds the guest-checkout handoff and credential rotation as immediate work.*

- Wire a real payment gateway and flip `PAYMENTS_LIVE`.
- Act on the waitlist: an admin surface to work the list (contact/convert) before opening a
  new sector, and a trigger to email the waiting customers when coverage lands.
- Decide the fate of Seeds/Pots: build real inventory or remove the surfaces entirely.
- Integrate a real courier so order tracking can show carrier events and a genuine delivery
  date, and build the return/replacement request flow customers are currently told to take to
  support.
- Add a cache/ETag on `GET /api/services` before wider rollout.
- Give the test suites a disposable database (or a rate-limit-off test profile) so they can
  run unattended without a restart and without consuming pilot stock.
- Build the missing account-security flows: email verification at signup, a real
  password-reset email, and server-side session revocation (short-lived access tokens plus a
  refresh/revoke path). These are the largest remaining gaps between this app and a public
  launch.
- ~~Make `/health` DB-aware~~ — done in Phase 18: `/health` now runs `select 1` and answers
  503 when the database is unreachable. Still outstanding from this line: a `schema_migrations`
  ledger so deploys can tell which migrations have run.
- Audit the remaining CSS grids for the same `min-width: auto` trap that pushed My Orders
  sideways at 320px (the tracking pages themselves use `minmax(min(300px, 100%), 1fr)` and were
  clean), and add a tiny viewport-overflow check to CI so this class of bug cannot return.

---

## Phase 18 — Safe deployment preparation and final verification (2026-10-29)

**Status: prepared, not deployed.** The existing React/Vite + Express/PostgreSQL architecture is
retained. No provider account/resource was created, no remote database was contacted, no
production data was changed, and `PAYMENTS_LIVE` remains false.

### Deployment preparation

- Added [render.yaml](render.yaml) as a proposed single-origin Render Node service: root
  workspace build, Express serving `frontend/dist`, REST + Socket.IO on the same service, and a
  1 GB persistent disk for uploads. The blueprint requires a separately provisioned PostgreSQL
  `DATABASE_URL`; it does not apply schema/migrations or create a database.
- Added [DEPLOYMENT-RUNBOOK.md](DEPLOYMENT-RUNBOOK.md) with provider research/cost caveats,
  environment variable names, staging-only migration order, pre-switch smoke checks, backup and
  rollback plan, scaling constraints, and explicit approval gates. Cost figures are an estimate
  recorded on 2026-10-29 and must be reconfirmed before purchase.
- Updated [README.md](README.md) with the prepared topology and local test instructions.
- Added a configurable upload directory (`UPLOAD_DIR`, defaulting to the existing
  `backend/uploads`) and wired `/uploads` plus the Vite production `dist` into the existing
  Express application. Corrected `dirname` to come from `node:path`; the first local boot caught
  the incorrect `node:url` import before final verification.
- Retained [frontend/vercel.json](frontend/vercel.json) as a static-host alternative, not the
  recommended topology for the current relative API/upload/WebSocket consumers.

### Checks run and actual outcomes

- `npm run lint --workspace frontend`: **passed, 0 errors, 123 warnings**.
- `npm run build --workspace frontend`: **passed** (Vite 8.2.2, 1,908 modules).
- Backend JavaScript syntax checks and scoped `git diff --check`: **passed**.
- Local runtime: `GET /health` → 200 with `{ ok: true, db: "up" }`; `/` → 200 and serves the
  built `text/html`; `/api/categories` → 200 with database-backed Plants/Seeds/Pots catalog
  counts; Socket.IO Engine.IO polling handshake → 200. This confirms local wiring only, not a
  hosted deployment.
- `npm run test:all` (all 12 backend suites in sequence): **all green** —
  `auth-security` 27, `checkout-integrity` 63, `garden-service` 5, `guest-api` 14,
  `locations-api` 23, `order-totals` 42, `orders-api` 51, `services-api` 41,
  `tracking-api` 91, `waitlist-api` 39, `lend-api` 65, `lend-socket` 39 — 0 failures.
- `npm run test:e2e`: **35 passed, 0 failed** (customer, vendor, admin, orders, garden-AI
  journeys against the running API).
- Fixed while verifying: `order-totals.test.mjs` previously hard-coded `mogra-jasmine` and
  assumed one slug maps to one row, so on the persistent dev DB it failed when that fixture's
  quantity dropped below the large quote quantities (`leafy.quantity=9`) and later when a
  duplicate slug resolved a different vendor's row (0 stock). The test now selects real,
  in-stock, non-Seeds/Pots catalog rows at runtime, addresses them by UUID, and cancels its own
  successful COD orders through the normal API at cleanup so repeated runs are inventory-neutral.
  I did not reset, reseed, or overwrite any inventory to get green.
- A first battery attempt also hit the normal signup throttle in `services-api.test.mjs`; rerunning
  with the documented local-only `AUTH_SIGNUP_RATE_LIMIT=400` let that suite pass. Login-rate
  limit checks remained enabled and passed. Do not use that elevated signup cap in production.

### Required environment names (no values)

Production pilot: `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`,
`ALLOWED_ORIGIN`, `TRUST_PROXY_HOPS`, `UPLOAD_DIR`, `PAYMENTS_LIVE`. Optional features:
`LEONARDO_API_KEY`, `HF_TOKEN`, `LEONARDO_API_BASE`, `LEONARDO_MODEL_ID`, `HF_MODEL`,
`HF_PROVIDER`, `AUTH_LOGIN_RATE_LIMIT`, `AUTH_SIGNUP_RATE_LIMIT`, `MESSAGE_RATE_LIMIT`,
`SOCKET_MESSAGE_RATE_LIMIT`, `SOCKET_MESSAGE_RATE_WINDOW_MS`, plus route-specific overrides listed
in [backend/.env.example](backend/.env.example). `VITE_API_URL` is intentionally unset for the
recommended same-origin deployment.

### Deployment blockers and owner actions

The existing launch blockers remain: rotate/disable the known development admin/vendor
credentials before any public environment; create and test a backup/restore process; review and
apply additive migrations against staging only (there is no migration ledger); do not seed demo
catalog/accounts into production; resolve the signed-out checkout UX finding already recorded in
Phase 17; and decide account verification/reset/revocation and audit-log policy. A real payment
gateway is not integrated; keep `PAYMENTS_LIVE=false`. No hosted TLS, CORS, disk persistence,
remote migration, backup restore, browser smoke test, or public traffic switch was verified.

Local start: `cd backend && npm start`, then in another terminal `npm run dev` from the project
root. Run backend tests with the API running; for the full battery start the API with
`AUTH_SIGNUP_RATE_LIMIT=400 npm start` **only in local development** (login and per-route limits
keep their real values, so the security assertions still prove throttling). The order-totals
suite now selects in-stock rows at runtime and cancels its own orders through the normal API, so
repeated runs are inventory-neutral. Do not reset the persistent database to make a test pass.

## Phase 19 — Backend security hardening (Batch D, 2026-10-31)

Scope: backend and production security only. No schema, migration, database record, product
feature, UI or payment-provider change. The existing local database was not modified by the
implementation; test data was written only to disposable databases (see below).

### Findings before changes

| Area | Finding | Class |
|---|---|---|
| CSP | `helmet` active but `contentSecurityPolicy: false` — no CSP at all | Missing capability |
| HSTS | emitted by helmet default although no HTTPS deployment is confirmed | Misconfiguration |
| CORS | allow-list never validated; a `*` or a URL with a path was accepted silently | Missing validation |
| JWT | signing algorithm not stated explicitly (verify already pinned HS256) | Hardening |
| Rate limits | `PATCH /api/auth/me` (bcrypt + transaction) had no limit; in-memory store only | Gap + documented limitation |
| Logging | no access log, no request id; error log had no correlator | Gap |
| WebSocket | no connection caps of any kind (global, per account, per IP) | Gap |
| Startup | `NODE_ENV`/`PAYMENTS_LIVE`/`ENABLE_HSTS` not validated; no redacted summary | Gap |
| Payments | already fail-closed; no gateway keys in repo; client cannot set `paid` | OK |
| Uploads | MIME allow-list, server-chosen extension, nosniff | OK |

### Changes

- `backend/src/app.js` — request id + JSON access log (no IP/query/headers/bodies); CSP derived
  from the real build; HSTS opt-in via `ENABLE_HSTS`; validated CORS allow-list (`parseAllowedOrigins`);
  `/uploads` locked to inert image bytes; 500 responses carry the request id.
- `backend/src/index.js` — startup validation for `NODE_ENV`, `JWT_SECRET` (presence, dev-fallback,
  ≥32 chars in production), `ALLOWED_ORIGIN` (presence + shape), `PAYMENTS_LIVE` and `ENABLE_HSTS`
  (`true`/`false` only), production refusal of live payments without a gateway; redacted startup
  summary; Socket.IO reuses the validated origin list.
- `backend/src/routes/auth.routes.js` — explicit `algorithm: 'HS256'` on signing; profile writes
  behind the new limiter.
- `backend/src/middleware/rateLimit.js` — `profileLimiter` (per account, 20/hour default).
- `backend/src/realtime.js` — global / per-account / opt-in per-IP connection caps, reservation
  released on disconnect (idempotent, also registered on the handshake socket so a drop cannot leak a slot).
- `backend/.env.example` — documented `PROFILE_RATE_LIMIT`, socket caps, `SOCKET_TRUST_PROXY_HOPS`, `ENABLE_HSTS`.
- `backend/e2e_test.sh` — honours `API_BASE` instead of a hardcoded `localhost:4000`, so the suite
  can run against a disposable database.
- `backend/test/security-hardening.test.mjs` — new suite (61 assertions).
- `backend/package.json` — new suite added to `test:all`.
- `DEPLOYMENT-RUNBOOK.md` — security section, new variable names, extra smoke checks.

### Verification (actual results)

| Suite | Result |
|---|---|
| `security-hardening` (new) | 61/61 — startup refusals, CSP/headers, CORS + preflight, request ids, JWT edge cases, profile 429, WebSocket caps/release, payment fail-closed |
| `auth-security` | 27/27 |
| `orders-api` | 51/51 |
| `services-api` | 41/41 |
| `tracking-api` | 91/91 |
| `e2e_test.sh` | 35/35 |
| `demo-seed-guard` / `checkout-integrity` / `garden-service` / `guest-api` / `locations-api` / `order-totals` / `waitlist-api` / `lend-api` / `lend-socket` | 66 / 63 / 5 / 14 / 23 / 42 / 39 / 65 / 39 — all passing |
| Frontend `lint` | 0 errors, 122 warnings (pre-existing baseline) |
| Frontend `build` | succeeds |
| CSP against the real production build | verified in a browser at `NODE_ENV=production`: SPA renders, lazy routes + `/api` + Unsplash images + Socket.IO load, no console/CSP violations |

Credential-gated suites were run against a disposable database (`niva_batchd_regress`, created with
`apply-schema`, seeded with a locally chosen password, then dropped) because the repository
deliberately stores no demo password. Two suites needed dataset preparation to run there:
`services-api` requires the demo vendor's four service areas (inserted into the throwaway DB only),
and `tracking-api` books the vendor's first active service and reads `areas` from the per-vendor
endpoint, which does not return them — it passes only when that service is not `home_visit`
(gap recorded below).

### Remaining risks

1. In-memory rate limits are per instance; multi-instance deployment needs a shared store.
2. CSP needs re-checking whenever a new external script/font/image host is added; `style-src` keeps
   `'unsafe-inline'` because the UI uses inline styles extensively.
3. HSTS is off until `ENABLE_HSTS=true`; enable only after HTTPS is confirmed.
4. The per-IP WebSocket cap is opt-in and requires `SOCKET_TRUST_PROXY_HOPS`; without it, only the
   global and per-account caps protect the instance.
5. `tracking-api` couples to local demo data (above); `GET /api/services/vendor/:slug` omitting
   service `areas` is a contract inconsistency worth fixing separately.
6. No audit log, account verification/reset or token revocation exists — unchanged by this batch.
