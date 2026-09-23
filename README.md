# NIVA — Plant Marketplace (Full-Stack)

NIVA is a two-sided marketplace connecting customers with local plant nurseries:
customers discover nearby stores, browse live inventory, order and track
deliveries; vendors run their storefront (plants, stock, images, orders); admins
approve vendors and manage the platform.

## Stack

- **Frontend:** React 19 + Vite (SPA, tab-based navigation), oxlint
- **Backend:** Express 5 + PostgreSQL (`server/`), bcrypt + JWT auth
- **Database:** Postgres 14+ (PostGIS optional — used when available)

## Quick start (zero setup — embedded database)

```bash
# 1. Install dependencies
npm install
cd server && npm install && cd ..

# 2. Start the API — automatically starts an embedded Postgres inside
#    server/.pgdata, applies schema.sql, and serves the API on :4000
cd server && npm start

# 3. Seed demo data (vendors, plants, admin account) — in a second terminal
cd server && npm run seed

# 4. Start the frontend dev server — in a third terminal
npm run dev          # from the project root, on http://localhost:5173
```

The embedded database requires **no installation, no Docker, no admin rights**.
Data persists in `server/.pgdata`. To delete all data, stop the server and
remove that folder (the schema is re-applied on next start).

The API's first-run automatically applies `schema.sql`. `JWT_SECRET` is
generated with a dev-only default in this mode; set a real one (below) before
any real deployment.

## Using an external Postgres instead

Create `server/.env` (see `server/.env.example`):

```
DATABASE_URL=postgres://user:password@host:5432/niva
JWT_SECRET=<openssl rand -hex 32>
PORT=4000
```

Then:

```bash
cd server
npm run apply-schema   # applies schema.sql to the external DB (once)
npm run seed           # optional demo data
npm run start:external-db
```

## Demo logins (after seeding)

| Role | Email | Password |
|---|---|---|
| Admin | admin@niva.com | admin1234 |
| Vendor (Green Leaf Nursery) | greenleaf@niva.com | demo1234 |
| Vendor (Urban Plants Co.) | urbanplants@niva.com | demo1234 |
| Vendor (Garden House) | gardenhouse@niva.com | demo1234 |
| Vendor (The Potting Shed — pending) | pottingshed@niva.com | demo1234 |

Customers: just use **Sign Up** in the app (any email/password ≥ 8 chars).
The very first account on an empty database automatically becomes an admin.

## Running the tests

With the API running:

```bash
cd server
npm run test:e2e      # 31 end-to-end API checks — auth, permissions, orders, admin
```

## Environment variables

Frontend (`.env`, optional — dev proxy handles it):

```
VITE_API_URL=          # only needed if the API lives on another origin
```

Backend (`server/.env`):

```
DATABASE_URL=          # required (implied default: embedded DB on :5433)
JWT_SECRET=            # required in production (dev default in embedded mode)
PORT=4000
PAYMENTS_LIVE=false    # see Payments below
```

## Payments

The checkout records payments through a deliberate, isolated seam:

- **Test mode (default, `PAYMENTS_LIVE` unset):** non-COD methods are marked
  `paid` with a `test_...` reference. COD orders stay `pending` until the
  vendor marks them paid in person. `POST /api/orders/:id/pay` settles a
  pending payment.
- **Live mode (`PAYMENTS_LIVE=true`):** plug a gateway (e.g. Razorpay) into
  `server/src/routes/orders.routes.js` (search for `PAYMENTS_LIVE`) — order
  creation, totals, payment method and reference columns are already wired;
  only the gateway order/verification calls need adding, using env-stored keys
  only. No keys ever touch the frontend.

## Architecture notes

- **Authorization lives in the API** (not DB): `requireAuth`, `requireRole`,
  per-resource ownership checks (`/api/my-plants`, `/api/vendors/me`,
  `/api/orders/:id`).
- **Nearby search** uses a PostGIS `nearby_vendors()` function when the
  extension exists, with an automatic haversine-SQL fallback on vanilla
  Postgres — same function signature either way.
- **Image uploads** are stored on disk in `server/uploads/` and served
  statically at `/uploads/*` (multer, 5 MB limit, image mime-types only).
- **Cart sync:** guests get a local cart; logging in merges the server cart;
  checkout splits the cart into one order per vendor and decrements stock
  transactionally with row locks; cancellations restock.

## What is intentionally not implemented

- Real payment gateway keys (see Payments — architecture is ready, keys are yours).
- Analytics events (`storeViews`/`productViews` are honest zeros, not fakes).
- AI plant assistant (did not exist in the codebase; not required for the core marketplace).
