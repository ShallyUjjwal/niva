# Feature Status Register

**Owner:** Product operations (proposed) · **Audience:** Cross-functional team · **Status:** Repository inspection snapshot · **Version:** 1.0 / 2026-11-24

| ID / feature | Status | Evidence summary | Key gap / dependency |
|---|---|---|---|
| F-AUTH-01 Customer account/auth | PARTIALLY IMPLEMENTED | JWT, bcrypt, role/token-version checks, profile and account flows; focused tests exist | Email is disabled by default; live recovery unverified |
| F-MKT-01 Catalog/search/vendor discovery | PARTIALLY IMPLEMENTED | Plant/vendor/category/location APIs and React views | Static/mock data also exists; live stock and launch coverage unverified |
| F-ORD-01 Cart/checkout/orders | PARTIALLY IMPLEMENTED | Authenticated transactional order route, snapshots, client reference, COD path | Full current test/UAT and real fulfillment unverified |
| F-ORD-02 Tracking/lifecycle | PARTIALLY IMPLEMENTED | Order event/status routes and views; transition tests exist | Status requires operational truth and support integration |
| F-VND-01 Vendor onboarding/inventory | PARTIALLY IMPLEMENTED | Registration, approval, listing CRUD, uploads, dashboards | Vendor adoption/stock accuracy and live ops unverified |
| F-FIN-01 Payments/commission/settlement | PARTIALLY IMPLEMENTED | Adapter, webhook, refunds, ledger, payouts/reconciliation | Live gateway disabled by default; payout transfer manual |
| F-SRV-01 Garden service bookings | PARTIALLY IMPLEMENTED | Catalog, coverage, vendor service, slots, booking lifecycle/reviews | Provider attendance, notifications and disputes need operations |
| F-GDN-01 My Garden care | MOCKED / DEMO | `USER_INITIAL_GARDEN`; care/journal/subscription in frontend state | Not persisted/account-scoped; sample profile shown |
| F-AI-01 Garden Builder/history | PARTIALLY IMPLEMENTED | Provider adapters, upload validation, history API/private links | Real AI provider and S3 bucket unverified; quota/cost/consent |
| F-COM-01 Community | PARTIALLY IMPLEMENTED | Persistent feed/post/like/comment APIs; UI has local actions | RSVP/challenges local; moderation process incomplete |
| F-LEND-01 Lend/borrow | PARTIALLY IMPLEMENTED | Listing, request and participant messaging APIs/Socket.IO | Safety, abuse reports and dispute handling need owners |
| F-ADM-01 Admin operations | PARTIALLY IMPLEMENTED | Admin-protected user/vendor/listing/order/finance routes and UI | Production governance and deployment unverified |
| F-OPS-01 Operations/deployment | UNVERIFIED | Docker/Render/Vercel/CI/backup configuration exists | No live deployment, scheduled backup or target restore verified |

This register is the cross-document current-state authority. “Partially implemented” is not a claim of production readiness. See [Evidence Register](Evidence_and_Source_Register.md).
