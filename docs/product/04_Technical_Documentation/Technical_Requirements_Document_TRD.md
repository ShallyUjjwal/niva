# Technical Requirements Document (TRD)

**Owner:** Engineering lead (proposed) · **Audience:** Engineering, SRE, QA, security · **Status:** Current system plus launch requirements · **Version:** 1.0 / 2026-11-24

## Current stack

React 19/Vite SPA; Node.js/Express 5 REST API; PostgreSQL with ordered migrations; JWT/bcrypt; Socket.IO; Multer in-memory upload validation; local/S3 storage adapters; provider modules for Razorpay, Resend and AI image generation. Docker is multi-stage and intended to serve the SPA and API together. CI workflow defines security, test, build and browser checks.

## Requirements

| ID | Requirement | State |
|---|---|---|
| TR-AUTH-01 | Validate JWT signature, algorithm, age, current account role and revocation version on protected requests | Implemented in middleware; covered by focused tests |
| TR-ORD-01 | Use server pricing, durable order/item snapshots, atomic inventory/order write, idempotent retry key | Implemented in order route; local behavior requires full current run |
| TR-FIN-01 | Persist provider attempts, signed webhook receipts, refunds and ledger in auditable states | Implemented in code; live provider UNVERIFIED |
| TR-DATA-01 | Apply migrations explicitly and verify schema/checksums before release | Tooling implemented; target database unavailable during this audit |
| TR-STOR-01 | Keep hosted uploads persistent and private where required | S3 adapter present; bucket UNVERIFIED |
| TR-GDN-01 | Add account-scoped persistence for care records before exposing durable My Garden claims | Not implemented end-to-end |
| TR-OPS-01 | Provide off-host backup schedule, alerts, restore evidence and production monitoring | Tooling/documentation partial; operational setup UNVERIFIED |
| TR-MKT-01 | Resolve displayed catalog items to current listing/vendor/availability and serviceable location | API exists; live inventory freshness not verified |
| TR-ORD-01 | Persist order, line snapshots, events and financial snapshot consistently under retries and stock races | Transactional route/tests exist; current full suite not rerun |
| TR-VND-01 | Scope vendor inventory/order writes and reads to the currently authenticated vendor | Middleware/ownership checks exist; live pilot not verified |
| TR-SRV-01 | Enforce service-area, date/slot capacity and actor-valid booking transitions | Booking route exists; production provider operation unverified |
| TR-FIN-01 | Reconcile provider payment/refund records with order financials and ledger; retain manual transfer control until automated payouts are approved | Service code exists; external provider and finance review outstanding |

## Release constraints

Production must set explicit `NODE_ENV`, strong `JWT_SECRET`, exact `ALLOWED_ORIGIN`, known proxy hops and production-safe storage. Live payment startup requires Razorpay credentials and public callback URL. Keep `PAYMENTS_LIVE=false` until provider acceptance. Never bake secrets into Vite variables or the image. Run migrations as a controlled release operation after backup; server startup does not apply them.
