# NIVA API — self-hosted backend (no Supabase)

Express + PostgreSQL. Its own auth (bcrypt + JWT), no third-party BaaS.

## Setup

**Zero-setup mode (recommended):** `npm start` launches an embedded
Postgres 18 in `.pgdata`, applies `schema.sql` on first run, and starts the
API on `http://localhost:4000`. No other database software needed.
Then run `npm run seed` for demo data.

**External database mode:** create `.env`:

```
DATABASE_URL=postgres://user:password@host:5432/niva
JWT_SECRET=<openssl rand -hex 32>
PORT=4000
PAYMENTS_LIVE=false
```

then:

```
npm run db:migrate:verify   # read-only: what this database already contains
npm run db:migrate          # applies schema + pending migrations, recorded in schema_migrations
npm run seed                # optional demo data (development only)
npm run start:external-db
```

## Demo logins (opt-in, after seeding)

No credential is stored in this repository. Demo vendor and reviewer accounts
are generated only for a development database, with a password you supply:

```bash
ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD='<at least 8 characters>' npm run seed
```

Addresses created: `greenleaf@niva.com`, `urbanplants@niva.com`,
`gardenhouse@niva.com`, `pottingshed@niva.com` (vendors) and
`asha@example.com`, `karan@example.com`, `meera@example.com` (customers).
The password for all of them is `DEMO_ACCOUNT_PASSWORD`.

The seed refuses demo accounts when `NODE_ENV=production`, and refuses to run
with the flag set but no usable password (it never falls back to a default).
There is **no seeded administrator**: provision one with
`node scripts/create-admin.mjs <email> --create`.

Already have demo accounts from an older seed? `node scripts/demo-accounts.mjs list`
reports them (read-only); `rotate` and `disable` re-key or retire them after an
explicit confirmation.

The API suites that sign in as a demo vendor (`auth-security`, `orders-api`,
`services-api`, `tracking-api`) and `e2e_test.sh` read that same password from
`DEMO_ACCOUNT_PASSWORD` (shell env or `backend/.env`). `orders-api`,
`tracking-api` and `e2e_test.sh` also restock inventory or approve a store
through the admin API and read `ADMIN_PASSWORD` (`ADMIN_EMAIL` optional,
default `admin@niva.com`). Both stop with a clear message when unset — there is
no built-in fallback.

## API reference

All bodies/responses are JSON. Authenticated routes need `Authorization: Bearer <token>`.

### Auth
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/signup` | — | Create account (`email`, `password`, `fullName?`, `phone?`). Always creates a `customer`; no account can self-assign a role. |
| POST | `/api/auth/login` | — | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | ✓ | Current user |
| PATCH | `/api/auth/me` | ✓ | Update own profile (`fullName`, `phone`, `password`, `avatarUrl`) |

### Vendors & plants (public)
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/vendors?lat=&lng=&radiusKm=&search=` | — | Nearby approved vendors, sorted by distance |
| GET | `/api/vendors/:slug` | — | Storefront detail |
| GET | `/api/vendors/:slug/plants` | — | That vendor's catalog with images |
| GET | `/api/plants?search=&category=&vendor=&minPrice=&maxPrice=&availability=&light=&difficulty=&sort=&page=&pageSize=` | — | Browse/search all approved listings |
| GET | `/api/plants/:id` | — | Plant detail incl. vendor contact info |
| GET | `/api/categories` | — | Plant categories |

### Vendor self-service
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/vendors` | ✓ | Become a vendor (creates store, promotes role, returns refreshed token) |
| GET | `/api/vendors/me` | ✓ vendor | Own store (any verification status) |
| PATCH | `/api/vendors/me` | ✓ vendor | Edit own store profile |
| POST | `/api/vendors/me/cover-image` · `/logo-image` | ✓ vendor | Upload store images (multipart `image`) |
| GET | `/api/my-plants` | ✓ vendor | Own listings (incl. out-of-stock) |
| POST | `/api/my-plants` | ✓ vendor | Create listing (JSON or multipart with `image`) |
| PATCH | `/api/my-plants/:id` | ✓ owner | Edit listing (price/qty/availability auto-derives) |
| DELETE | `/api/my-plants/:id` | ✓ owner | Remove listing |
| GET | `/api/vendors/:slug/dashboard-stats` | ✓ owner | Real enquiry/order/stock counts |
| GET | `/api/vendors/:slug/enquiries` | ✓ owner | Enquiries received |
| PATCH | `/api/enquiries/:id` | ✓ owner | Respond to an enquiry |

### Customer
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/account/cart` | ✓ | Server cart with live prices/stock |
| POST | `/api/account/cart/items` | ✓ | Add `{ plantId, quantity }` (capped to stock) |
| PATCH/DELETE | `/api/account/cart/items/:plantId` | ✓ | Set quantity (0 removes) / remove |
| GET/POST | `/api/account/wishlist` (+ `/ids`) | ✓ | Wishlist / toggle via `POST /:plantId` |
| GET/POST/DELETE | `/api/account/addresses` | ✓ | Saved addresses |
| POST | `/api/orders` | ✓ | Checkout: per-vendor order split, stock locks, payment record |
| GET | `/api/orders/mine` | ✓ | Own order history |
| GET | `/api/orders/:id` | ✓ owner/customer/admin | Order detail |
| PATCH | `/api/orders/:id/status` | ✓ role-scoped | Status transitions (vendor/admin; customers may cancel pending/accepted) |
| POST | `/api/orders/:id/pay` | ✓ customer | Settle a pending payment (test mode) |
| POST | `/api/enquiries` | ✓ | Message a vendor (`vendorSlug`, `message`, `plantId?`) |
| POST | `/api/reviews` | ✓ | Rate a vendor 1–5 (one per customer, auto-updates vendor rating) |
| GET | `/api/reviews/vendor/:slug` | — | A vendor's reviews |
| POST | `/api/uploads/plant` | ✓ | Upload a plant image → `{ url }` |

### Admin
All `/api/admin/*` routes require the `admin` role.

| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/stats` | Platform stats (users, vendors by status, orders by status, GMV) |
| GET | `/api/admin/users?role=&search=` | List users with vendor info |
| PATCH | `/api/admin/users/:id/role` | Change a user's role |
| GET | `/api/admin/vendors?status=&search=` | All vendors incl. pending |
| PATCH | `/api/admin/vendors/:slug/status` | approve / reject / suspend / pending |
| DELETE | `/api/admin/plants/:id` | Remove any listing |
| GET | `/api/admin/orders?status=&vendor=&search=` | All orders |
| GET/POST/PATCH/DELETE | `/api/admin/categories` | Category management |

## Payments

`PAYMENTS_LIVE` unset → test mode: non-COD methods are recorded `paid` with a
`test_...` reference; COD stays `pending` until `POST /api/orders/:id/pay` or
vendor confirmation. `PAYMENTS_LIVE=true` is the documented seam for a real
gateway (Razorpay etc.) — keys live in env only, never in the frontend.

## Tests

With the API running: `npm run test:e2e` — 31 checks covering auth, role
permissions, ownership enforcement, verification gating, geo-search, enquiries,
review→rating triggers, checkout with stock decrement, order status machine,
restock-on-cancel, and admin APIs.
