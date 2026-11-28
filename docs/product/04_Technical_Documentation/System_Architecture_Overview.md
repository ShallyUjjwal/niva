# System Architecture Overview

**Owner:** Engineering lead (proposed) · **Audience:** Engineering, QA, product, security · **Status:** Current repository architecture · **Version:** 1.0 / 2026-11-24

## Components and responsibilities

| Component | Technology | Responsibility |
|---|---|---|
| SPA | React 19, Vite, hash router | Customer, vendor and admin experience; client-side state; API client |
| API | Express 5, Node.js | Auth, validation, authorization, business rules, provider adapters |
| Database | PostgreSQL via `pg` | Accounts, marketplace, orders/events, bookings, community, finance and history |
| Realtime | Socket.IO | Realtime lend/borrow conversation functionality |
| File storage | Local adapter or private S3-compatible adapter | Catalog/vendor media and private garden images streamed through API |
| External providers | Razorpay, Resend, Leonardo/Hugging Face | Optional payments, transactional email and image generation |
| Delivery | Docker + Render blueprint; optional Vercel frontend | Deployment configuration only; live service not verified |

## Data flow

Browser calls `/api` with bearer JWT; Express checks signature, expiry, current role/token version and route ownership. Route/service validates data and uses parameterized PostgreSQL queries, transactions for important write paths, and database constraints. Payment webhooks are mounted before JSON parsing for raw-body signature validation. Uploads are validated and saved through the storage adapter; private garden assets require signed access and are streamed by the API. Socket.IO shares the HTTP server. In production, Express can serve the Vite build on the same origin.

## Boundaries and failure assumptions

The API process owns core policy; the UI is not authoritative for role, total or payment. Provider credentials are backend-only. Local storage is suitable for development, not ephemeral hosted containers. Email, live payment, S3 and AI provider operation remain externally unverified. In-memory rate limits do not coordinate multiple instances. No durable job queue or scheduled app worker was identified.

**References:** `frontend/src/App.jsx`, `frontend/src/lib/api.js`, `backend/src/app.js`, `backend/src/index.js`, `backend/src/db.js`, `backend/src/storage/`, `database/schema/schema.sql`, `database/migrations/registry.mjs`.
