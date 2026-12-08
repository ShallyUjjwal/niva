# NIVA — Product Requirements Document (PRD) v2.0

| | |
|---|---|
| **Product** | NIVA — hyperlocal plant & garden marketplace (customers ↔ approved nurseries, NIVA as intermediary) |
| **Live application** | https://niva-yssi.onrender.com/#/ |
| **Repository** | https://github.com/ShallyUjjwal/niva (`main` @ `f057a3b`) |
| **Version / date** | 2.0 — 2026-12-08 (replaces the earlier `NIVA_PRD.md`) |
| **Basis** | `NIVA_COMPLETE_AUDIT.md` (live-site inspection + source-code audit of the same date). The running app and its code are the source of truth; older documents were treated as claims to check. |
| **Status of this document** | Evidence-based baseline for the existing MVP plus the next-stage scope. All users, market, metrics and targets are **hypotheses/proposals** — the repository contains no research, analytics or traction data. |

## How to read this document

Every capability carries one of the four audit statuses. **Nothing is described as working unless it was observed working.**

| Status | Meaning |
|---|---|
| **Completed and working** | Observed working on the live site in the audit |
| **Partially implemented** | Part is built; part is missing, static, or UI-only |
| **Implemented but not working** | Code exists but is disabled, unconfigured, or has not produced a working result |
| **Not verified** | Code exists (and usually has automated tests), but it sits behind login or an action I did not perform, so it was **not exercised live** — this does *not* mean it is broken |
| **Future scope** | Planned for the next stage; not part of the MVP |

**Not inspected in the audit (no credentials; no accounts, orders, bookings or form submissions were made):** customer orders/profile/addresses/server cart, checkout completion, order tracking, the vendor portal interior, the admin console interior, community posting, Lend & Borrow content, and Build It generation/history. Automated tests exist in the repo but were **not re-run** (the recorded logs are from Oct–Nov 2026).

**Next-stage features:** the brief names three: Society Borrowing & Lending (§7.1), AI Garden Image Generation (§7.2) and **Razorpay payment integration (§7.3)**. The third was supplied after the first draft of this PRD; its analysis is from reading the source (not run against Razorpay).

---

# Executive Summary

**What NIVA is.** A two-sided marketplace. Customers pick their society/city, browse live nursery stock (plants, seeds, pots), order for delivery or pickup, and book garden services. Nurseries ("vendors") get a storefront, inventory, an order inbox and a commission ledger. NIVA admins approve vendors, oversee orders and payments, and record payouts.

**Where the product stands (35 MVP features audited).** Razorpay online payment is classified as **Future scope** (§7.3), not an MVP feature, so it is excluded from the MVP tally. It is covered in §7.3.

| Status | Count | Examples |
|---|---|---|
| Completed and working | 9 | Catalogue browse/search/filter/detail, location picker, vendor directory, guest cart, Build It wizard UI, policy pages, mobile layout, security headers and API guards, health/deployment |
| Partially implemented | 9 | My Garden (static sample), community extras, vendor analytics (zeros), payouts (manual), refunds, services (no payment), newsletter (fake), help content, community feed |
| Implemented but not working | 2 | **Build It AI generation**, email-dependent flows (password reset/verification) |
| Not verified | 15 | Every authenticated flow: checkout, orders, vendor portal, admin console, ledger, Lend & Borrow, … |

**The real payment reality.** Only **Cash on Delivery** works for real. `GET /api/orders/config` returns `onlinePaymentsEnabled:false`. Services have no payment. Vendor payouts are manual records — no bank details, no transfers.

**The five facts a stakeholder most needs.**
1. **The live directory is polluted:** 25 of 29 public vendors are test records ("Ramesh Plant Depot <number>").
2. **The site makes claims the product cannot back:** "4.9★ Rated by 12,000+ Society Residents", "14-Day Free Replacement", "download invoices", "start a claim", "monthly gardener visits" — no rating data, replacement/claims flow, invoices or care subscription exist.
3. **Build It's AI is not operating:** UI and backend are real code, not mocks, but no provider key exists in the repo, local env or deploy blueprint, so the endpoint returns `503 AI_NOT_CONFIGURED`. The live key state could not be read without logging in; no successful generation was observed.
4. **"My Garden" shows a developer's sample profile** (name, "Care Plus Member") to every visitor.
5. **Rules contradict each other** (service cancellation "2 hrs" vs "12 hours"; no Terms page; draft legal notes visible on the Privacy/Cookie pages).

**What this PRD defines.** (a) the existing MVP as built (§4.1, §5); (b) the 18 items still needed to complete it (§4.2); (c) the next-stage scope — Society Borrowing & Lending (§7.1), AI Garden Image Generation (§7.2), and Razorpay Payment Integration (§7.3).

---

# 1. Product Overview

**Vision.** Make it as easy to buy a healthy plant — and the care that keeps it alive — from a trusted nursery down the road as it is to order anything else online.

**Purpose.** Digitise discovery, ordering and servicing between neighbourhood plant buyers and independent nurseries, with NIVA in a controlled, commissioned, auditable position between them.

**Problem statement *(hypothesis)*.** Independent nurseries sell mostly through walk-ins, WhatsApp and calls: stock is invisible online, pricing ad hoc, delivery and aftercare informal. Apartment dwellers have no single place to see what is in stock nearby, compare nurseries, get plants delivered to their society and book someone to pot, prune or maintain them. Generic marketplaces ship plants poorly and don't understand local supply or society-level logistics.

**Proposed solution (as built).**
- Per-vendor inventory, decremented transactionally.
- Delivery eligibility checked against the vendor's city and the customer's society; uncovered areas join a waitlist.
- Admin approval gate (pending / approved / rejected / suspended) over which nurseries are visible.
- Orders split per vendor, each with its own lifecycle and commission snapshot.
- Bookable garden services beside products.
- A neighbour community (feed, Q&A, and a lend/borrow board).
- Build It: a guided garden-design wizard intended to produce an AI redesign of the customer's own space.

**Positioning.** For apartment-dwelling plant lovers in Indian cities who want healthy plants and reliable aftercare, NIVA is a hyperlocal plant marketplace connecting them to approved nearby nurseries, with cash-on-delivery ordering and bookable garden services. Unlike generic e-commerce or WhatsApp nurseries, NIVA shows real local stock, checks coverage by society, and holds vendors to an approval and commission framework.

**Geography.** Live location data covers Bengaluru, Greater Noida West, Gurugram, Mumbai and Noida (one or a few societies each); the default selection and the only visibly populated area is **ATS Village, Sector 93A, Noida**.

---

# 2. Problem Identification and Users

## 2.1 Problems and how the product responds today

| Problem *(hypothesis)* | Response in the product | State |
|---|---|---|
| Can't tell what is in stock nearby | Per-vendor inventory, location-scoped listing, 24 plants live | Completed and working |
| Unsure the nursery delivers to their society | Delivery validated against society/city; waitlist | Not verified (enforcement code-read only) |
| Distrust of unknown sellers | Approval gate, reviews, storefronts | Not verified; **directory shows test vendors** |
| No aftercare | Bookable services with slots, areas, lifecycle | Partially implemented |
| Doesn't know what to buy / how it will look | Build It wizard + bundle; community Q&A | AI part: Implemented but not working |
| Order status opacity | 8-state timeline | Not verified |
| Vendors lack online reach, stock tools, clear earnings | Storefront, inventory, order inbox, ledger | Not verified (live) |

## 2.2 Personas *(design proposals, not research outputs)*

**Customer — "Urban plant parent" (Ananya, 29–42, apartment resident).** Goals: green a balcony/indoor space, get healthy plants fast, keep them alive. Frustrations: damaged plants, unknown nurseries, no one to fix pests/soil. Needs: local stock visibility, clear price and delivery fee, pickup option, easy cancellation, service booking, a way to picture the result. *Gaps today:* no order/booking notifications, no returns/replacement, no invoice, My Garden is static.

**Vendor — "Neighbourhood nursery owner" (Ramesh, 35–55).** Goals: more customers, fewer idle hours, predictable income. Frustrations: cash-only walk-ins, stock mismatches, low digital literacy, commission scepticism. Needs: simple listing/stock tools, clear order inbox, transparent commission, fast payouts. *Gaps today:* no order alerts (must open the portal), payouts manual without bank details, analytics show zeros, no reply to reviews.

**Admin — "Marketplace operations lead".** Goals: trustworthy supply, flowing orders, reconciled money. Needs: approval queue, oversight of orders/users/vendors, refund and payout controls, audit trail, moderation. *Gaps today:* admins provisioned only by operator script; no support/dispute tooling.

**Resident — "Society neighbour" (next stage, §7.1).** An existing customer who lends or borrows household and gardening items within their own society.

---

# 3. Product Objectives

> All targets are **proposed**. There is no baseline because no analytics are instrumented.

| Objective | Proposed measure |
|---|---|
| Credible supply base in the launch geography | ≥ N approved, active vendors with live stock (N set by founder); **zero test vendors visible** |
| Commissioned GMV | Monthly GMV and commission (default 10 %) |
| Order reliability | ≥ 85 % of placed orders reach `completed`; cancellation + decline ≤ 15 % |
| Vendor responsiveness | Median time to acceptance ≤ 2 h in operating hours |
| Vendor activation | ≥ 50 % of approved vendors receive an order within 30 days |
| Trust | No unsupported public claim; policies consistent with product behaviour |
| Build It value (next stage) | AI generation success rate ≥ 90 % (§7.2, §11) |

---

# 4. Scope

## 4.1 Feature status register (existing product)

Evidence: *Live* = observed in the audit; *Code* = source read; *Tests* = automated tests exist in the repo (not re-run).

| # | Feature | Status | What exists / gap |
|---|---|---|---|
| 1 | Location & society selection | Completed and working | City/society picker, 5 cities (live); coverage rules code-read |
| 2 | Catalogue browse, search, filter, sort, detail (Plants/Seeds/Pots) | Completed and working | 24 plants live; zero-result empty state; detail deep link |
| 3 | Vendor directory | Completed and working | 29 vendors with distance/rating/sort; **25 are test data** |
| 4 | Vendor storefront | Not verified | Code only |
| 5 | Guest cart | Completed and working | Add, badge, total |
| 6 | Wishlist, addresses, server cart (logged-in) | Not verified | Guest `#/wishlist` renders a blank page |
| 7 | Sign-up / log-in / session | Not verified | Fields observed; bcrypt, JWT, revocation in code; Tests |
| 8 | Password reset & email verification | Implemented but not working | Email provider `disabled` in blueprint; endpoint still replies "reset link sent" |
| 9 | Checkout & order placement | Not verified | Server pricing, per-vendor split, idempotency; Tests |
| 10 | Cash on Delivery | Not verified | Only live payment mode |
| 11 | Online payment (Razorpay) | **Future scope** (§7.3) | Not part of the MVP; excluded from the tally. Today COD is the only payment (`onlinePaymentsEnabled:false`) |
| 12 | Order tracking, lifecycle, cancellation | Not verified | 8 states; Tests |
| 13 | Vendor registration & approval gate | Not verified | Form observed, not submitted |
| 14 | Vendor portal | Not verified | Guard works (redirects to login); interior not inspected |
| 15 | Vendor analytics | Partially implemented | Views hard-coded 0 |
| 16 | Commission ledger & earnings | Not verified | Immutable ledger; Tests |
| 17 | Vendor payouts | Partially implemented | Admin records; no bank details/transfer |
| 18 | Refunds & reconciliation | Partially implemented | Admin-initiated; no auto-refund on cancel |
| 19 | Admin console & audit log | Not verified | Gate + 401 observed; interior not inspected |
| 20 | Waitlist for uncovered areas | Not verified | Code only |
| 21 | Gardening services & booking | Partially implemented | Catalogue + booking modal observed; **no payment/commission/notification** |
| 22 | Reviews & vendor enquiries | Not verified | Code only |
| 23 | Community feed | Partially implemented | Live feed empty; persistence in code |
| 24 | Community extras & lookbooks | Partially implemented | RSVP/challenges/lookbooks are browser-state or static |
| 25 | Lend & Borrow (code that exists today) | Not verified | Treated as next-stage scope (§7.1) |
| 26 | Build It — wizard, styles, upload UI | Completed and working | 7 steps, 7 styles; **accepts any file type** |
| 27 | Build It — AI generation backend | Implemented but not working | Real endpoint + adapters; no credentials; no generation achieved |
| 28 | Build It — result, bundle, history | Not verified | Needs login + generation |
| 29 | My Garden dashboard | Partially implemented | Static sample profile shown to everyone |
| 30 | Newsletter subscribe | Partially implemented | Shows "Welcome aboard"; sends nothing |
| 31 | Privacy & Cookie pages, consent banner | Completed and working | Pages show an internal "Needs professional review" note |
| 32 | Help content (shipping, returns, FAQ, contact) | Partially implemented | Text panels only; no Terms page; FAQs empty |
| 33 | Responsive/mobile layout | Completed and working | 8 routes at 390 px, no overflow |
| 34 | Security headers & API guards | Completed and working | CSP, HSTS, nosniff; protected endpoints 401 |
| 35 | Deployment & health | Completed and working | `/health` → `{"ok":true,"db":"up"}` |
| 36 | Private image storage & signed links | Not verified | Code + Tests; bucket state unknown |

## 4.2 MVP completion scope (outstanding work to finish the existing product)

Excludes the three next-stage features. Priorities: **Critical / High / Medium / Low**. AC = acceptance criterion.

| ID | Item | Priority | Missing today | Required work | Acceptance criterion |
|---|---|---|---|---|---|
| M1 | Remove test data from the live catalogue | **Critical** | 25 of 29 vendors are test records | Archive/remove test vendors and listings through the approved process; block test-pattern names in production | *Given* the public vendor directory, *then* no test-pattern vendor or listing appears and counts reflect real vendors |
| M2 | Remove or substantiate public claims | **Critical** | "4.9★ … 12,000+", "14-Day Free Replacement/Guarantee", "NIVA Care monthly visits", "download invoices", "start a claim", "free delivery to your society", "14-day transit guarantee" in four cities | Build the capability or reword/remove each claim; derive any rating from real reviews | *Given* any public page, *then* every claim maps to a working feature or real data |
| M3 | Consistent, complete policies | High | 2 h vs 12 h service cancellation; order cancellation copy vs rule; no Terms page; empty FAQs; draft legal notes on Privacy/Cookie pages | Decide the real rules; align UI, copy and code; publish Terms and FAQs; complete legal review | *Given* the cancellation, return and delivery rules, *then* UI, policy text and API behaviour agree and no drafting notes are public |
| M4 | Order and booking notifications | High | None to customers or vendors | Provider + templates: order placed/accepted/status, booking requested/confirmed | *Given* an order or booking event, *then* the affected customer and vendor are notified and delivery is logged |
| M5 | Working account email | High | Provider disabled; reset says "sent" but sends nothing | Configure and verify sender; test reset and verification; until then state reset is unavailable | *Given* a registered email, *then* a reset message arrives and the link sets a new password |
| M6 | My Garden: persist or hide | High | Static sample profile and fake subscription shown to all | Hide behind "coming soon", or persist plants/care per account | *Given* a visitor or a new user, *then* no sample/personal data from another person is shown |
| M7 | Payment path and COD settlement | High | Online disabled; COD commission collection undefined | Decide pilot policy; define how commission is collected on COD; online payments are scoped as Future 3 (§7.3) | *Given* the chosen mode, *then* money state in the ledger matches who actually holds the cash |
| M8 | Returns / refund workflow | High | No claim/replacement request; no refund on cancel of a paid order | Claim workflow (or remove the guarantee); auto-trigger refund on paid-order cancel | *Given* a damaged-plant claim or paid-order cancel, *then* a tracked outcome (replace/refund/reject) is recorded |
| M9 | Live UAT of authenticated journeys | High | 15 features unverified live | Run UAT with authorised test accounts; re-run backend and e2e suites | *Given* the UAT script, *then* checkout→tracking, vendor, admin, community and lend journeys pass and results are recorded |
| M10 | Operations readiness | High | Backups, restore drill, monitoring unverified; blueprint has uncommitted edits; live env unconfirmed | Scheduled backups + one restore; monitoring/alerts; commit and review `render.yaml`; env checklist | *Given* a restore drill, *then* data is recovered within the agreed objective |
| M11 | Build It — UI honesty | Medium | Banner claims success on failure; sign-in demanded after 7 steps; `.txt` accepted; entry shown when AI is off | Banner only on success; sign-in at start; client-side file checks; label/hide when unconfigured | *Given* a failed generation, *then* no "AI recreated your space" message; *given* a non-image file, *then* it is rejected before upload |
| M12 | Vendor analytics | Medium | Views show 0 | Implement tracking or hide the page | *Given* the analytics page, *then* it shows real counts or is not offered |
| M13 | Newsletter | Medium | Email discarded | Wire to a list or remove | *Given* a subscribe action, *then* the address is stored or the control is absent |
| M14 | Guest empty states and routing | Medium | Blank `#/wishlist`, `#/profile`; unknown routes show Home; modal persists across route change | Login prompts, a 404 view, close modals on route change | *Given* a guest on those routes, *then* a clear prompt/empty state is shown |
| M15 | Services completion | Medium | No payment/commission/notification | Follows M3/M4; payment only if decided in M7 | per M3/M4/M7 |
| M16 | Rate limiting & session storage | Medium | In-memory limiters; JWT in `localStorage` | Shared limiter store before multi-instance; consider httpOnly cookies | *Given* two instances, *then* limits are shared |
| M17 | Admin login placeholder | Low | `admin@niva.com` | Neutral placeholder | — |
| M18 | Documentation accuracy | Low | e.g. `docs/NIVA-COMPLETION-AUDIT.md` contradicts the code on upload sniffing, revocation, email | Correct or archive stale docs | — |

## 4.3 Next-stage scope (separate from the MVP)
1. **Society Borrowing & Lending System** — §7.1
2. **AI-Powered Garden Image Generation API** — §7.2
3. **Razorpay Payment Integration** — §7.3

## 4.4 Out of scope for this PRD (not built, not planned here)
Automated payouts/KYC, subscriptions, logistics integration, native apps, promotions, recommendations, multi-city tooling. (Listed for awareness only; no requirements are written for them.)

---

# 5. Functional Requirements — Existing Product

Format: description · role · requirements (behaviour read in code) · acceptance criteria · status. Items marked *(gap)* are not built.

## F-01 Accounts & authentication — *Not verified* (email flows: *Implemented but not working*)
- **Roles:** customer, vendor, admin. **Priority:** P0.
- **Requirements:** public signup always creates a customer (a client-supplied `role` is ignored); unique email and phone; password hashed with bcrypt; login rate-limited and timing-safe; JWT HS256 (default 7 days) with a `token_version` so `logout-all` and password change revoke tokens; admins created only by operator script, with last-admin and self-demotion protection; email verification/reset exist but the provider is disabled in the blueprint.
- **AC:** signup with `role:"admin"` yields a customer; duplicate email/phone → 409 with a field message; a token issued before `logout-all` → 401; *(gap)* reset email actually arrives (M5).

## F-02 Location, coverage, waitlist — *Completed and working* (picker); enforcement *Not verified*
- **Requirements:** city/society lookup; products scoped by vendor city and delivery/pickup flags; services scoped by service-area rows; a delivery order requires a real society; unserved users can join a waitlist; admin manages waitlist status. Coverage is city-level for products.
- **AC:** delivery to an unknown society → 400; vendor not delivering to the city → 409 with a waitlist message.

## F-03 Catalogue & storefronts — *Completed and working* (catalogue, directory); storefront *Not verified*
- **Requirements:** paginated catalogue with category, availability and location filters; plant detail with deep link `#/plants/<id>`; vendor list with search and geo radius; only approved vendors' listings are purchasable; archived listings hidden; Seeds and Pots are categories.
- **AC:** a listing from a pending/suspended vendor cannot be ordered; search with no match shows "No exact match found" with Clear All Filters (observed).

## F-04 Cart, wishlist, addresses — guest cart *Completed and working*; rest *Not verified*
- **Requirements:** guest cart client-side; signed-in server cart with stock awareness and merge on login; wishlist; saved addresses.
- **Gap:** guest wishlist/profile routes render a blank page (M14).

## F-05 Checkout & order placement — *Not verified*
- **Requirements:** server-side pricing only (browser sends ids, quantities, delivery type, address/society, payment method, installation flag); quantities 1–99 per line; stock rows locked and decremented in the same transaction; one order per vendor with delivery fee, discount and installation fee allocated by largest remainder; idempotency by `client_reference`; quote endpoint writes nothing.
- **Pricing rules:** delivery ₹99 unless item subtotal ≥ ₹1,499; flat ₹300 "Society Resident Discount" when subtotal > ₹2,500; optional installation ₹1,499.
- **AC:** concurrent orders for the last unit cannot oversell; a double submit creates one set of orders; tampered prices are ignored.
- **Open:** the discount is not tied to verified residency (Q-8).

## F-06 Payments — COD *Not verified*; online payment is **Future scope** (§7.3)
- **Requirements:** methods accepted by the API: `cod`, `upi`, `card`, `netbanking`, default `cod`. **COD:** order starts `pending`; vendor marking `completed` marks it paid and releases the vendor payable. **Online (Razorpay):** order initiation, signed webhook with replay safety, server-side verification with amount check; requires `PAYMENTS_LIVE=true` and credentials. **Mock provider:** non-production only, records `test`, never `paid`, never creates payable balance.
- **Live state:** `{"onlinePaymentsEnabled":false,"demoPaymentsEnabled":false,"provider":null}` — COD only.
- **AC:** in production with default config no non-COD order can become paid; demo mode is refused when `NODE_ENV=production`.

## F-07 Order lifecycle, tracking, cancellation — *Not verified*

| From | Allowed next |
|---|---|
| pending | accepted, declined, cancelled |
| accepted | preparing, cancelled, declined |
| preparing | ready, cancelled |
| ready | out_for_delivery, completed, cancelled |
| out_for_delivery | completed, cancelled |
| completed / cancelled / declined | terminal |

- **Requirements:** vendor (own store) and admin drive transitions; customer may cancel only `pending` or `accepted`; transitions re-validated under row lock; every change appends an `order_events` row; cancel/decline restocks; the API returns `allowedNext` and `customerCanCancel`.
- **AC:** a double-clicked Cancel restocks once; cancelling a `preparing` order as customer → 403.

## F-08 Vendor onboarding, portal, inventory, orders — *Not verified*
- **Requirements:** any signed-in user can submit business name and phone (+ address, city, delivery/pickup, offering type) and becomes a vendor with a `pending` store; admin approves/rejects/suspends; profile and cover/logo upload (content-verified); listings with price, quantity, images, category; archiving blocked while open orders exist; order inbox with accept/decline and status moves.
- **Gap:** no KYC; no new-order alert (M4); no SLA timer.

## F-09 Commission, ledger, payouts, refunds — ledger *Not verified*; payouts/refunds *Partially implemented*
- **Requirements:** immutable per-order snapshot (total, commission base = item subtotal − discount, rate at order time (default 10 %, 0–100), commission, vendor payable); two ledger entries per order (`sale`, `commission`); states `pending → available → payout_pending → paid`, or `void`; admin creates a payout that reserves all available entries, then sets `processing / paid / failed / cancelled`; refunds full/partial with proportional ledger reversal; reconciliation report; vendors see earnings read-only.
- **Gap:** no bank/UPI details, no transfer, no schedule; cancel of a paid order does not auto-refund (M8); COD settlement direction undefined (M7).
- **AC:** a cancelled unpaid order voids its pending rows; a payout with zero available balance → 409.

## F-10 Gardening services & bookings — *Partially implemented*
- **Requirements:** service catalogue; vendors enable services with price, duration, per-day cap and areas; booking validates service active, vendor approved, coverage, future date, allowed slot, double-booking and cap; lifecycle `requested → accepted → scheduled → on_the_way → in_progress → completed` plus `rejected / cancelled / rescheduled`; customer may cancel until `on_the_way`; review only after completion; vendor can attach a report.
- **Observed:** 4-step booking modal (Date & Time → Location → Notes → Confirm), fixed prices (e.g. Plant Consultation ₹199, Plant Care Visit ₹399, Balcony Garden Setup ₹1,499), "Pay after the service is done", "Free cancellation up to 2 hrs before the slot".
- **Gap:** no payment, commission or payout; no notifications; cancellation rule conflicts with the footer (M3).

## F-11 Reviews, enquiries, installers — *Not verified*
- 1–5 star ratings (one per customer per target); enquiries with contact preference; vendor-managed installer directory. **Gap:** no purchase verification; no vendor reply.

## F-12 Admin console & audit — *Not verified* (gate and 401 observed)
- Dashboard stats; orders, plants, vendors, customers (role change with last-admin guard), categories, community moderation, payments, refunds, settlements, commission changes; every mutation is audit-logged (success and failure).

## F-13 Community — *Partially implemented*
- Feed with posts, likes, comments and admin hide/show persisted; RSVP, challenges and lookbooks are static/browser-state. Live feed is empty.

## F-14 My Garden — *Partially implemented (UI only)*
- Static profile, plants, journal, badges and a "Care Plus" subscription from client data; the `user_garden_plants` table is unused. **Requirement (M6):** do not present as a feature until persisted.

## F-15 Trust & content — *new from the audit*
- **Requirements:** public claims must map to real features or data (M2); policies and UI copy must match code behaviour (M3); no drafting notes on public pages; newsletter and other forms must not simulate success (M13).

---

# 6. Build It — AI Garden Visualization (existing feature)

## 6.0 Verdict

| Layer | State |
|---|---|
| UI (wizard, styles, upload, result, history) | Completed and working (wizard); result/history *Not verified* |
| Backend (endpoint, validation, private storage, history, signed links) | Real code, *Not verified* live |
| **Actual AI generation** | **Implemented but not working** — no provider key in the repo, local env or deploy blueprint; `503 AI_NOT_CONFIGURED` without one; live key state unreadable without login; **no successful generation observed** |

It is **partially implemented and runtime-disconnected — not mocked.** The only mock is a test switch (`GARDEN_AI_MOCK=true`) that production ignores.

## 6.1 Overview, problem, persona
A signed-in customer answers a 7-step wizard, uploads a photo of their own space and should receive an AI redesign of that same space, plus a curated shopping bundle (live prices) with Add to Cart and Book Installation. *Problem (hypothesis):* customers cannot picture plants on their own balcony and fear wasting money; a realistic "after" image reduces that uncertainty. *Persona:* the Urban plant parent (§2.2); secondary — terrace owner (budget ₹5,000+).

**Entry points** (all open `#/builder`): hero "Build My Garden", home CTA band, navbar *Build*, mobile bottom nav, footer, empty-cart drawer.

## 6.2 Journey (as built)
1. Open Build It as a guest — no login yet.
2. Choose space (7), sunlight (5), size (4), time commitment (3), **style (7)**, upload photo (or one of 3 samples), budget (4). Styles: Minimalist Zen, Lush Tropical, Urban Jungle, Vibrant Floral, Japanese Bonsai & Zen, Rustic Cottage Herbary, Architectural Modern.
3. Press *Generate My Garden Design* → `POST /api/garden/recreate`; **sign-in is required only here**.
4. See staged progress (timer-driven), then the image with Download/Regenerate, or an error with Retry.
5. Review the bundle; add to cart or book installation.
6. Later: My Garden → AI Design History (view/delete).

## 6.3 Technical workflow
`Browser (multipart: image + spaceType, sunlight, size, maintenance, style, budget, density="balanced")` → `requireAuth` → rate limit 5/hour/user → multer memory upload (≤ 5 MB; JPEG, PNG, WebP, GIF, AVIF) → magic-byte check → answers sanitised (7 keys, ≤ 200 chars) → **503 if no provider key** → reference photo stored privately → **Leonardo** (init-image → presigned PUT → generations → poll up to 150 s) → on failure **Hugging Face** `FLUX.2-klein-9B` via `fal-ai` (180 s) → result downloaded/stored privately → `garden_generations` row → `201 {url, imageUrl (signed, 1 h), inputImageUrl, provider, model, id}` or `502 generation_failed`.

**How style and photo reach the AI:** the photo goes as bytes (Leonardo init image / HF blob); style and answers go **only as text lines in the prompt** with raw option ids (e.g. `Style: tropical`, `Budget: 3000-5000`); the style's descriptive text is not sent.

## 6.4 Why it is not working
1. **No credentials anywhere** (`LEONARDO_API_KEY`, `HF_TOKEN` unset in the blueprint by design) → `503 AI_NOT_CONFIGURED` — *most likely cause*.
2. **Live state unobservable** without a login.
3. If keys are set: provider errors collapse into a generic `502`; `AI_QUOTA_EXHAUSTED` is handled in the UI but never emitted by the backend; storage is written before the AI call (a missing `S3_BUCKET` fails first); client timeout (180 s) is shorter than the server's worst case (~330 s).
4. Provider behaviour (Phoenix + init image + alchemy; FLUX.2 image-to-image via fal-ai) was never verified against the real APIs.

## 6.5 Defects (existing UI) — tracked as M11 and §7.2
Result banner "AI Recreated — the AI has recreated your exact space" shows regardless of outcome; sign-in after all steps; `.txt` accepted as a photo ("Photo ready"); HEIC rejected by the server; stage text not real progress; bundle independent of the generated image and style; "Free delivery to your society included" conflicts with the ₹99 rule; privacy policy discloses third-party processing but flags legal review as pending; failed attempts and Regenerate consume the 5/hour limit.

## 6.6 Requirements, acceptance criteria, error handling, performance (target behaviour)
| ID | Requirement | Status today |
|---|---|---|
| BI-01 | Collect answers via guided steps with progress | Completed and working |
| BI-02 | Require a photo; allow upload or sample | Completed and working (no client file validation) |
| BI-03 | Generate a redesign of the same space in the chosen style | **Implemented but not working** |
| BI-04 | Fall back to a second provider (one attempt each) | Code + mocked unit tests; not against real providers |
| BI-05 | Private, expiring result links; no public URL | Not verified live |
| BI-06 | Honest "not configured"/"failed" states; never a simulated render | Code-verified |
| BI-07 | Per-user history: list, view, delete | Not verified |
| BI-08 | Limit 5 generations/hour/account | Code-verified |
| BI-09 | Sign-in prompt before the wizard; consent before sending a photo to a third party | **Not built** |
| BI-10 | Distinct failure causes (not configured / quota / timeout / provider / storage) | **Not built** |

**Error handling (target):** not configured → 503 + clear notice, entry hidden/labelled; quota/auth failure → distinct internal code and owner alert; timeout → one enforced server budget with client ≥ server; invalid upload → specific message before upload; rate limit → show remaining attempts and do not count server-side failures.
**Performance (proposed):** generation p50 ≤ 45 s, p95 ≤ 90 s, hard end-to-end cap 120 s (today's code allows ~330 s).
**Upload requirements (target):** accept HEIC and convert; client-side size/type check; downscale to ≤ 2048 px; EXIF auto-rotate; private storage with a defined retention; explicit consent naming the providers.

---

# 7. Next-Stage Scope (separate from the MVP)

## 7.1 Future Feature 1 — Society Borrowing and Lending System

**Overview.** Residents of the same society list items they will lend, browse what neighbours offer, request to borrow, and owners approve or reject; the system tracks duration, return status and history, with access limited to verified residents of the same society.

**Status note.** A first implementation already exists in the repository (routes, tables, UI, Socket.IO chat, tests) but was **not verified live**; it is treated as next-stage scope here. Existing code covers: listings (`available → requested → reserved → completed`), requests (`pending → accepted/declined/cancelled` with one pending request per user per listing), owner accept (declines other pending requests, reserves the item) and decline, requester cancel, row-locked transitions, society-scoped list (capped at 100 rows), participant-only per-listing chat.

| Planned capability | Exists today | To build |
|---|---|---|
| List items to lend | Yes (title, description, image) | Category, availability window |
| Browse available items | Society-scoped list, filter all/available/mine | Search, category, pagination |
| Borrowing requests | Yes (with message) | Requested dates |
| Owner approves / rejects | Yes | Notification to requester |
| **Track borrowing duration** | **No** | Pickup date, due date, extension, reminders |
| **Track return status** | Only `reserved`/`completed` | Return confirmation by both parties, overdue state, dispute path |
| **Borrowing history** | Request statuses only | Per-item and per-resident history |
| **Resident & society access control** | Server-side society scoping; chat limited to the two participants. **Society membership is self-declared** — the server accepts a claimed society id and writes it to the profile | Verification (invite code / admin approval / address proof), join approval, block and report, moderation queue |

**User stories and acceptance criteria**

| ID | Story | Acceptance criterion |
|---|---|---|
| BL-01 | As a resident, I want to list an item with photos and a lending window so neighbours know when it is available. | *Given* a verified resident, *when* they post a listing, *then* it appears only to members of their society |
| BL-02 | As a resident, I want to request an item for specific dates. | *Given* an available item, *when* I request dates, *then* a pending request with dates is created and the owner is notified |
| BL-03 | As an owner, I want to approve or reject requests. | *Given* a pending request, *when* I approve, *then* the item is reserved for those dates and other overlapping requests are declined |
| BL-04 | As a borrower and owner, we want to track the loan and its return. | *Given* an approved loan, *then* both see due date, can confirm handover and return, and overdue loans are flagged |
| BL-05 | As a resident, I want a history of items I lent and borrowed. | *Given* completed loans, *then* they appear in my history with dates and outcome |
| BL-06 | As a resident, I must belong to the society I act in. | *Given* an unverified user or a different society, *then* listings, requests and chats are inaccessible (denied server-side) |
| BL-07 | As a resident, I want to report or block abusive users. | *Given* a report, *then* it enters a moderation queue and the blocked user can no longer contact me |

**Dependencies/decisions:** society-verification model; notification channel (M4); moderation and liability terms for peer-to-peer lending; whether items may be free only or deposit-backed.

## 7.2 Future Feature 2 — AI-Powered Garden Image Generation API

**Overview.** Make the existing Build It produce a real redesigned image from the customer's photo and chosen style.

| Planned step | Today | To do |
|---|---|---|
| Integrate a working AI image API | Two provider adapters coded; no credentials; never run against the real services | Obtain credentials/plan and spend caps; run one real end-to-end generation; keep only providers that pass |
| Pass photo + selected style | Photo as bytes; style as a raw id in prompt text | Send readable style/space descriptors; optionally include the recommended plants; tune `init_strength` for space preservation |
| Generate the visualisation | Coded incl. fallback and private storage | Real error taxonomy; one enforced time budget; quota/auth alerting |
| Return and display | Signed 1-hour link, display, download, history | Truthful progress; success-rate and cost tracking |

**User stories and acceptance criteria**

| ID | Story | Acceptance criterion |
|---|---|---|
| AI-01 | As a customer, I want to see my own space redesigned in my chosen style. | *Given* a valid photo and a style, *then* within the time target I see an image whose structure matches my photo and whose planting reflects the style |
| AI-02 | As a customer, I want clear feedback when generation fails. | *Given* a provider failure, *then* I see a specific, non-technical message and a Retry that does not charge my daily limit for server-side failures |
| AI-03 | As a customer, I want to know my photo goes to a third party. | *Given* first use, *then* a consent step names the providers and I can decline |
| AI-04 | As an owner, I want to control cost and see health. | *Given* production, *then* daily caps exist, quota/auth failures alert me, and success rate, latency and cost per generation are reported |
| AI-05 | As a customer, I want the design to link to what I can buy. | *Given* a result, *then* the bundle reflects the generated style and available catalogue items |

**KPI (proposed):** AI generation success rate = completed ÷ (completed + `generation_failed`) from `garden_generations.status`; target ≥ 90 %, baseline none (no successful generation observed). Needs separate counters for requests that never reach a provider (503, 429, upload 400). Supporting: wizard completion rate, add-to-cart rate from the bundle, regenerate rate, median time-to-result, provider fallback rate, cost per successful generation.

## 7.3 Future Feature 3 — Razorpay Payment Integration

**Overview.** Enable real online payment for orders through Razorpay so customers can pay by UPI, card or net banking and NIVA marks orders paid only on provider-confirmed data. Today **Cash on Delivery is the only live payment**: `GET /api/orders/config` returns `onlinePaymentsEnabled:false, provider:null`, and the deploy blueprint sets `PAYMENT_PROVIDER=disabled` and `PAYMENTS_LIVE=false` with the Razorpay keys unset.

**Status note.** This is a future improvement, not part of the MVP. A server-side integration already exists in the repository (adapter, service, routes, webhook, refunds, tests), but it is switched off live, has no credentials, and **no run against Razorpay, even in test mode, was found or performed.** Everything below is from reading the code; the tests exist but were not re-run.

### What exists in code today

| Area | Built | Where |
|---|---|---|
| Provider adapter | Fetch-based client (no SDK) using the Razorpay **Payment Links** API: create link, fetch payment, create refund; HMAC-SHA256 webhook signature check with timing-safe compare; 12 s timeout; provider error bodies never reach clients | `services/payments/razorpay.js` |
| Payment orchestration | One open attempt per order; `payments` row with an idempotency key; no network call while a DB transaction is held; an order becomes paid **only** from a signature-verified webhook or a server-to-server fetch with exact amount and currency match; a mismatch is rejected and raises a security event | `services/payments/service.js` |
| Webhooks | `POST /api/webhooks/payments/razorpay` on the raw body; duplicate events are harmless (unique event id); handles payment-link paid, cancelled and expired, payment captured and failed, order paid, and refund events; failed attempts are recorded for an operator | `routes/webhooks.routes.js` |
| Order and ledger link | Marking paid makes ledger entries available; failure or expiry voids pending entries | `services/finance.js` |
| Refunds | Admin-initiated full or partial refund with idempotency key, balance check and proportional ledger reversal | `/api/admin/payments/:id/refund` |
| Config safety | Fails closed: `PAYMENTS_LIVE=true` requires `PAYMENT_PROVIDER=razorpay`; the mock provider is forbidden in production | `payments/index.js` |
| Frontend | Checkout offers UPI, card and net banking only when the config endpoint says online is enabled, then redirects to the provider's `checkoutUrl` | `CheckoutModal.jsx` |
| Tests | Webhook, mock-provider and security-hardening suites exist | `backend/test/` |

### Gaps and defects found (planned work)

| # | Gap | Evidence | Needed |
|---|---|---|---|
| P1 | **Never run against Razorpay**, test mode included; credentials absent | Blueprint, `.env.example`, live config | Get Razorpay account approval and test keys; run a full test-mode payment, failure, expiry and refund; then go live behind the existing flag |
| P2 | **Multi-vendor carts cannot pay online.** The UI throws "supports one nursery per checkout" and the orders are saved unpaid | `CheckoutModal.jsx` | Decide one payment for the whole cart or one link per vendor order; implement and test |
| P3 | **No retry path.** The error tells the customer to retry from My Orders, but a payment is started only from checkout, so a failed or abandoned payment cannot be restarted in the UI | `startOrderPayment` is called only in `CheckoutModal.jsx` | A "Pay now / retry" action on the order and tracking view |
| P4 | **No post-redirect confirmation.** The customer returns to `/#/orders`, but the frontend never calls the status or verify endpoints, so it depends only on the webhook | No frontend use of `getOrderPayment` or `verifyOrderPayment` | Show payment state on return; poll or verify; clear "payment pending" messaging |
| P5 | **Reconciliation is not scheduled.** `reconcileAllPayments` exists but nothing calls it | No route or job references it | A scheduled job and an admin view of mismatches |
| P6 | **Misleading UPI field.** Checkout collects a "Your UPI ID / VPA" that is never sent to Razorpay, and the chosen method does not reach the hosted page, where the customer chooses again | `upiId` is local state only | Remove the field and the three-way choice, or integrate in-page Checkout |
| P7 | **Integration style is a decision.** Payment Links redirect off-site and expire; in-page Checkout with the Orders API is a different design | `razorpay.js` | Confirm the approach (Q-14) |
| P8 | **Refunds are manual, and cancelling a paid order does not refund** | M8 | Auto-refund rule for a paid-order cancel; refund status shown to the customer |
| P9 | **Settlement undefined for online money.** NIVA would hold it, but payout is a manual record with no vendor bank details | M7, F-09 | A payout rail and vendor bank details/KYC (later), or a defined manual SOP |
| P10 | **Operational and compliance setup** | n/a | Register the webhook URL and subscribed events; secret handling and rotation; GST invoice or receipt; refund and cancellation policy page (M3); payment notifications (M4) |
| P11 | Webhook correlation relies on order notes propagating to the payment entity | `resolveWebhookPayment` | Verify in test mode; the code also falls back to the link id and payment id |

### User stories and acceptance criteria

| ID | Story | Acceptance criterion |
|---|---|---|
| PAY-01 | As a customer, I want to pay online by UPI, card or net banking so I do not need cash at the door. | *Given* online payments are enabled and a single-nursery order, *when* I place the order, *then* I am sent to Razorpay, pay, return, and see the order as paid |
| PAY-02 | As a customer, I want my order marked paid only when the payment really succeeded. | *Given* a forged or tampered callback, *then* the order stays unpaid; *given* a signed webhook with a matching amount, *then* it becomes paid exactly once even if the event arrives twice |
| PAY-03 | As a customer, I want to retry a failed or abandoned payment. | *Given* an unpaid order with a failed, cancelled or expired attempt, *then* a Pay now action creates a new attempt and the old one can no longer be paid |
| PAY-04 | As a customer with items from several nurseries, I want to pay in one go. | *Given* a multi-vendor cart, *then* I can pay online for all orders (per the P2 decision) with each order's money tracked separately |
| PAY-05 | As an admin, I want to refund a customer fully or partially and see it reconciled. | *Given* a paid online order, *when* I refund within the remaining balance, *then* Razorpay is called once (idempotent), the refund status follows the webhook, and the vendor ledger is reversed proportionally |
| PAY-06 | As an operator, I want mismatches surfaced. | *Given* attempts stuck in pending, *then* a scheduled reconciliation verifies them with Razorpay and lists any amount mismatch or unmatched webhook |
| PAY-07 | As the owner, I want a safe launch. | *Given* production, *then* the feature is enabled only with all credentials and `PAYMENTS_LIVE=true`; with any missing, checkout offers COD only and says so |

### Dependencies and decisions
Razorpay business account approval and keys (test, then live) · Q-2 provider and timing · Q-3 COD commission and the online settlement model · Q-6 refund policy (M3, M8) · Q-14 Payment Links or in-page Checkout · notifications (M4) and email (M5) for receipts · legal review of policies before live money · vendor bank details and a payout rail (later).

### Metrics (proposed)
Online payment success rate = `paid` ÷ (`paid` + `failed` + `cancelled` + `expired`) of initiated attempts, with the target set after a test-mode baseline · time from payment to order marked paid (proposed p95 ≤ 60 s) · webhook processing success · reconciliation mismatches (target 0) · refund turnaround. None can be measured today.

---

# 8. User Journeys

## 8.1 Customer
| Step | Behaviour | State |
|---|---|---|
| Land & pick location | Default society pre-selected; picker | Completed and working |
| Discover | Shop, vendors, services, community | Completed and working |
| Cart | Guest cart works | Completed and working |
| Sign in / create account | Modal with fields; guest checkout redirects to login | Not verified |
| Checkout (COD) | Server-priced, split per vendor | Not verified |
| Track order | Timeline | Not verified |
| Cancel | `pending`/`accepted` only | Not verified |
| **Notify, invoice, return/claim** | **Missing** | Future/MVP gap (M4, M8) |
| Book a service | 4-step modal; no payment | Partially implemented |

## 8.2 Vendor
Register (store `pending`) → admin approval → manage profile, listings, services → receive orders (**no alert**) → accept/decline → prepare → ready → out for delivery → completed → see earnings (read-only) → **receive money: manual, no bank details**. Portal pages are guarded (verified); interior not inspected.

## 8.3 Admin
Dedicated login → dashboard → vendor approval → order oversight → catalogue/category/community moderation → payments, refunds, payouts, reconciliation, commission → audit log. Gate verified; interior not inspected. **Missing:** support/dispute tooling.

---

# 9. Business Logic

**Transaction flow.** Cart → `POST /orders` (server prices, locks stock) → one order per vendor → `order_financials` snapshot + ledger rows (`sale`, `−commission`) → vendor accepts → preparing → ready → out for delivery → completed → (COD) marked paid, ledger rows `available` → admin creates payout (reserves) → admin marks paid.

**Customer payment.** COD live: the vendor collects cash; the system flips to `paid` when the vendor marks completion — NIVA does not hold the cash, so how commission is recovered is **undefined (M7, Q-3)**. Online: not live. Mock: non-production only.

**Vendor payout.** Manual record: available entries → `payout_pending` → `processing` / `paid` / `failed` / `cancelled`; `paid` means operator-confirmed; NIVA moves no money.

**Commission.** Default 10 % per vendor, admin-editable, snapshotted per order. Base = item subtotal − allocated discount; delivery and installation fees are not credited to the vendor; the discount therefore reduces the vendor's base (confirm intent, Q-4). Services: no commission.

**Cancellation/refund.** Customer cancels `pending/accepted`; vendor decline restocks and voids unpaid ledger rows; cancelling a **paid** order does not return money automatically (admin refund needed); no return/replacement workflow exists.

---

# 10. Non-Functional Requirements

| Area | Verified (code or live) | Proposed target / gap |
|---|---|---|
| Security | Live headers: CSP, HSTS (1 yr), nosniff, X-Frame-Options, Referrer-Policy; protected endpoints return 401 unauthenticated; bcrypt, HS256 JWT with revocation, role and ownership checks, rate limits, upload magic-byte checks, private signed images, admin audit | Rate limiters are in-memory; JWT in `localStorage`; no pen-test; dependency scanning (M16) |
| Data integrity | Transactions, row locks, idempotent checkout, immutable ledger, DB constraints | Concurrency/load baseline absent |
| Privacy | Cookie consent, privacy/cookie pages; display-name-only lend; private images | Policies carry "needs professional review" notes; no retention/deletion policy; consent step for AI photo processing missing (M3, BI-09) |
| Reliability | `/health` checks DB; explicit migrations; backup script exists | Scheduled backup and restore drill unverified (M10); single instance |
| Performance | 0 failed requests and 0 console errors across 36 page loads | p95 API < 500 ms, first meaningful paint < 3 s on 4G are **proposed**; none measured |
| Accessibility / responsive | No horizontal overflow on 8 routes at 390 px | No WCAG audit |
| Testing | 25 backend suites + Playwright e2e exist | Not re-run; logs stale |

---

# 11. Product Metrics and KPIs

No analytics SDK exists. Order-based KPIs are computable from the database; funnel/traffic KPIs need tracking. **Exclude `payment_status='test'` and test vendors/users from every KPI.**

| KPI | Definition | Data today |
|---|---|---|
| **North Star (proposed):** Weekly completed orders | Orders reaching `completed` per week | Yes |
| Order completion rate | `completed` ÷ placed | Yes |
| Cancellation + decline rate | (`cancelled` + `declined`) ÷ placed | Yes |
| Time to vendor acceptance | Median (`accepted` − `pending` event) | Yes |
| Vendor activation | Approved vendors with ≥ 1 listing and ≥ 1 order in 30 days ÷ approved | Yes |
| Repeat purchase / retention | Customers with ≥ 2 orders ÷ customers with ≥ 1; cohorts | Yes |
| AOV, GMV, take rate | Σ totals ÷ orders; Σ commission base; commission ÷ base | Yes |
| Service booking completion | `completed` ÷ requested | Yes |
| Visitor → order conversion | Customers with ≥ 1 non-test order ÷ visitors | Visitors need tracking |
| **Online payment success rate (proposed)** | `paid` ÷ (`paid` + `failed` + `cancelled` + `expired`) of initiated Razorpay attempts | `payments` table exists; no data (not live) |
| **AI generation success rate (proposed)** | `completed` ÷ (`completed` + `generation_failed`) | Table exists; no baseline |
| Lend: request-to-approval rate, on-time return rate (next stage) | From `lend_requests` plus new loan fields | Needs new fields |
| Ledger reconciliation variance | Reconciliation report (target 0) | Yes |

All targets are proposals to be set after a baseline.

---

# 12. Risks and Dependencies

| Type | Risk | Mitigation |
|---|---|---|
| Trust | Test vendors and unsupported claims on the public site | M1, M2 before any promotion |
| Money | COD commission collection undefined (MVP); Razorpay not yet run, even in test mode (future) | M7; Future 3 with provider sandbox first |
| Operations | No order/booking notifications; manual approvals, payouts, refunds; no support tooling | M4; SOPs, then automation |
| Reliability | Backups/restore, monitoring unverified; single instance | M10 |
| Compliance | Draft legal text public; no GST/invoice handling found; photo processing by third-party AI | M3; legal review before live payments and AI launch |
| AI | No credentials, cost exposure, unverified provider behaviour, consent | §7.2 stage gates and spend caps |
| Safety (lend) | Self-declared society membership; unsafe handoffs; disputes | §7.1 verification and moderation |
| Supply | Only ~4 real storefronts | Vendor acquisition per society |
| Dependencies | Razorpay, Resend, Leonardo/Hugging Face, S3-compatible storage, Render, PostgreSQL | Adapters already isolate providers |

---

# 13. Assumptions, Open Questions, Decisions Needed

**Assumptions to validate:** A-1 apartment dwellers in Noida are the first segment; A-2 nurseries accept ~10 % commission; A-3 customers accept COD-first, vendor-fulfilled delivery; A-4 society-level coverage differentiates; A-5 services become a revenue line; A-6 the 25 "Ramesh Plant Depot" records are test data, not businesses.

**Open questions:** Q-1 launch geography and supply goal · Q-2 payment provider and timing · Q-3 how commission is collected on COD · Q-4 who funds discounts; are delivery/installation fees NIVA revenue · Q-5 are services commissioned and prepaid · Q-6 return/replacement/refund policy · Q-7 support and dispute ownership · Q-8 is the ₹300 "Society Resident Discount" meant to require verified residency · Q-9 are reviews meant to be purchase-verified · Q-10 what happens to mock surfaces (My Garden, lookbooks) · Q-11 society verification method for lending · Q-12 AI provider choice, budget and retention · Q-13 *(resolved: Future Feature 3 is Razorpay integration, §7.3)* · **Q-14 Razorpay Payment Links (hosted redirect) or in-page Checkout, and one payment or one per vendor for multi-vendor carts**.

---

# 14. Roadmap *(no dates committed; sequenced by dependency and risk)*

**Stage 1 — Make the MVP trustworthy:** M1, M2, M3 → M5, M4, M6 → M9, M10 → M7 (COD settlement decision), M8 → M11–M18.
**Stage 2 — Next-stage features** (after Stage 1 gates): Society Borrowing & Lending (§7.1; builds on the code that already exists), AI Garden Image Generation (§7.2; credential/real-API verification first), **Razorpay Payment Integration** (§7.3; needs the Q-3 settlement decision and Razorpay test-mode verification first).
**Later (not scoped):** automated payouts/KYC, service payments, subscriptions, logistics, native apps.

---

# 15. Glossary

| Term | Meaning in NIVA |
|---|---|
| Vendor / nursery | Business account owned by a user with role `vendor` |
| Verification status | `pending`, `approved`, `rejected`, `suspended` |
| Society | A residential community used as the delivery and community unit |
| Coverage | Whether a vendor can deliver to a city/society or serve a service area |
| Listing | A plant/seed/pot item with price, stock, images |
| Cart split | One order per vendor from a multi-vendor cart |
| COD | Cash on delivery |
| Order financials | Immutable per-order total, commission and vendor payable |
| Ledger | Append-only vendor entries (sale, commission, refund, commission_refund), states pending/available/payout_pending/paid/void |
| Payout | Admin-created record settling a vendor's available balance (manual) |
| Idempotency key (`client_reference`) | Token ensuring a repeated checkout submit doesn't duplicate orders |
| Build It | AI-assisted garden design wizard (`#/builder`) |
| Lend & Borrow | Neighbour-to-neighbour item sharing within a society |
| North Star | Weekly completed orders (proposed) |

---

# Appendix A — Verification and Evidence Summary

| Check | Result |
|---|---|
| Browser crawl: 28 routes desktop + 8 mobile | 0 console errors, 0 failed requests, no horizontal overflow on mobile |
| Interaction tests: footer, booking modal, search, guest cart, auth modals, Build It steps 1–6, upload UI (PNG and `.txt`) | Observed; **no form submitted; no non-GET API call made by the upload test** |
| Live endpoints | `/health` ok; `/api/orders/config` payments off; 24 plants; 29 vendors; 5 cities |
| Protected endpoints without token | 401 on admin, vendor-listing, lend and garden routes |
| `garden-service` unit tests | 5/5 pass (providers mocked) |
| `LeonardoProvider` | succeeds only against the repo's local mock server; reports "not configured" without a key |
| Backend and e2e suites | Not re-run |
| Paid APIs, account creation, purchases, form submissions | None |

# Appendix B — Source documents

`NIVA_COMPLETE_AUDIT.md` (primary; page-by-page inspection table, screenshots in `NIVA_AUDIT_SCREENSHOTS/`), committed product documents in `docs/product/` (11 folders, dated 2026-11-24/28), and the source code at `f057a3b`.
