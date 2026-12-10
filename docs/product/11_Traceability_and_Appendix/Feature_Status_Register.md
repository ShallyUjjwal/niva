# Feature Implementation & Verification Register

**Owner:** Product operations (proposed) · **Audience:** Founder and cross-functional team · **Status:** Working repository snapshot · **Version:** 1.1 / 2026-12-10

This register separates what appears to be implemented in the repository from what has been verified through testing or live operation. Code, screens, routes, and test files are evidence of implementation; they do not by themselves prove that an end-to-end workflow works or is production-ready.

## Status definitions

### Implementation status
- **Implemented:** The agreed feature scope is present in the product and no material scope gap is known.
- **Partially implemented:** Some of the intended functionality exists, but important parts of the workflow or scope are missing.
- **Mocked / Demo:** The experience relies on sample data, local state, or demonstration behavior rather than a complete persisted workflow.
- **Not implemented:** The functionality is not present.

### Verification status
- **Verified:** The defined acceptance criteria have been exercised and passed in the stated environment.
- **Partially verified:** Some focused tests or workflow checks exist, but end-to-end or live behavior remains unverified.
- **Not verified:** There is not enough current test or runtime evidence to confirm that the feature works as expected.

A feature may be **partially implemented** and **not verified** at the same time. Verification status should be changed only when the test, environment, date, and outcome are recorded.

## Feature register

| ID / feature | Implementation status | Verification status | Evidence available | Remaining gap / next check |
|---|---|---|---|---|
| F-AUTH-01 Customer account and authentication | PARTIALLY IMPLEMENTED | PARTIALLY VERIFIED | Repository includes JWT authentication, password hashing, role/token-version checks, profile and account routes, and related tests. | Run current registration, login, logout, profile, access-control, and account-recovery scenarios. Email delivery is disabled by default; live recovery is not verified. |
| F-MKT-01 Catalog, search and vendor discovery | PARTIALLY IMPLEMENTED | NOT VERIFIED | Catalog, vendor, category and location APIs and React views are present. Static/sample data is also present in parts of the frontend. | Verify that customer-facing screens use the intended live API data, and check search/filter accuracy, stock accuracy, empty states and error handling. |
| F-ORD-01 Cart, checkout and orders | PARTIALLY IMPLEMENTED | PARTIALLY VERIFIED | Authenticated order-creation route, order snapshots, client reference and COD path are present; related tests exist. | Run the complete customer journey from cart through order creation and confirmation. Verify duplicate submission, stock changes, cancellation and fulfillment handling. |
| F-ORD-02 Order tracking and lifecycle | PARTIALLY IMPLEMENTED | PARTIALLY VERIFIED | Order status/event routes and customer-facing views are present; transition tests exist. | Verify allowed and rejected status transitions across customer, vendor and admin roles. Confirm that displayed statuses reflect real operational updates. |
| F-VND-01 Vendor onboarding and inventory | PARTIALLY IMPLEMENTED | NOT VERIFIED | Vendor registration/approval flows, listing management, uploads and dashboard functionality are present in the repository. | Run onboarding and approval end to end. Verify product create/edit, image upload, stock updates and order handling using a real test vendor account. |
| F-FIN-01 Payments, commission and settlement | PARTIALLY IMPLEMENTED | NOT VERIFIED | Payment adapter/webhook scaffolding, refund paths, ledger and payout/reconciliation records are present. COD is the available payment path in the current configuration. | Live gateway is disabled by default. Verify COD accounting and refund behavior. Define and test finance approval/reconciliation. Payout records do not establish that money is transferred to vendor bank accounts. |
| F-SRV-01 Garden service bookings | PARTIALLY IMPLEMENTED | NOT VERIFIED | Service catalog, coverage, vendor service, slot, booking lifecycle and review functionality are represented in the repository. | Run customer booking and vendor fulfilment end to end. Define and verify attendance, rescheduling, cancellation, notifications, disputes and support ownership. |
| F-GDN-01 My Garden care | MOCKED / DEMO | NOT VERIFIED | Frontend contains a sample initial garden profile and care/journal/subscription state. | Data is not confirmed as persisted and account-scoped. Decide whether My Garden belongs in the initial product scope before treating it as a committed feature. |
| F-AI-01 Garden Builder and history | PARTIALLY IMPLEMENTED | NOT VERIFIED | UI/backend provider scaffolding, upload validation, history API and private-link handling are present. | Live AI generation and object-storage operation are not verified. This is a future-phase capability; validate provider, consent, quota, cost and storage before launch. |
| F-COM-01 Community | PARTIALLY IMPLEMENTED | NOT VERIFIED | Persistent feed, post, like and comment APIs are present. Some community actions, including RSVP/challenge behavior, remain local/demo behavior. | Verify persistence and permissions for each action. Define moderation, reporting, abuse response and support workflows. |
| F-LEND-01 Society lending and borrowing | PARTIALLY IMPLEMENTED | NOT VERIFIED | Listing, request and participant messaging API/Socket.IO functionality is present in the repository. | Treat as a future phase, not a completed MVP capability. Safety controls, abuse reporting, dispute handling, privacy and operational ownership need definition and verification. |
| F-ADM-01 Admin operations | PARTIALLY IMPLEMENTED | NOT VERIFIED | Admin-protected routes and UI for users, vendors, listings, orders and finance-related operations are present. | Verify role permissions and critical admin workflows end to end. Define production access governance, audit review and operational ownership. |
| F-OPS-01 Deployment and operations | PARTIALLY IMPLEMENTED | NOT VERIFIED | Docker, Render/Vercel and CI configuration exists. A NIVA demo deployment has been reported at https://niva-yssi.onrender.com/#/. | Demo deployment is not proof of production readiness. Recheck current availability, deployed commit, environment configuration, database/storage provisioning, monitoring, scheduled backups and a successful restore. |

## Important product boundaries

- COD is the current payment path. Do not describe live Razorpay payments as available until the provider is enabled and a real test transaction is verified.
- Ledger and payout records do not mean automated vendor bank transfers are available.
- AI Garden Builder and society lending/borrowing are future-phase capabilities, not confirmed MVP commitments.
- My Garden remains a scope decision; sample frontend state must not be presented as a complete persisted feature.
- A deployed demo is not the same as a production-ready service.

## Evidence and maintenance

Use the source files, current test results and recorded runtime checks to update this register. Historical audit/readiness documents are leads, not proof of current behavior. For every verification update, record the scenario, environment, date, result and any linked defect.

See [Evidence and Source Register](Evidence_and_Source_Register.md) for the repository evidence map and [Risks and Open Questions](Risks_and_Open_Questions.md) for unresolved product and operational decisions.
