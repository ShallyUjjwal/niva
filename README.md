# NIVA

**A hyperlocal plant marketplace.** NIVA connects apartment residents with
trusted nurseries nearby, for plants, pots, seeds, garden services and ideas.

**Live app:** <https://niva-yssi.onrender.com/#/>

> Status: working MVP, not yet launch-ready. See [Project status](#project-status)
> for what is verified and what is still open.

## What NIVA does

| For | What they can do |
|---|---|
| **Customers** | Pick a location and society, browse and search plants, seeds and pots, add to cart, check out with cash on delivery, track and cancel orders, book garden services, save a wishlist, keep a personal garden, post in the community, lend and borrow items with neighbours |
| **Nurseries (vendors)** | Register and get approved, manage listings, photos, prices and stock, accept and fulfil orders, offer garden services, see earnings and payout history |
| **NIVA admins** | Approve or suspend nurseries, oversee orders and customers, moderate the community, record refunds and payouts, review an audit log of admin actions |

Other parts of the product:

- **Build My Garden**: a guided wizard that turns a space and a style into a
  garden plan. AI image generation is built but needs provider keys; without
  them the API answers `503 AI_NOT_CONFIGURED` and the UI shows an honest
  notice.
- **Money rules** are enforced on the server: delivery fee, free-delivery
  threshold, order discount, installation fee and a per-vendor commission
  calculated on item value. Ledger entries are immutable and payouts are
  recorded manually by an admin.
- **Realtime**: Socket.IO powers live updates such as neighbour lend and borrow.

## Project status

This README does not claim results that were not observed. The full evidence is
in the documents below.

- Live on Render; **cash on delivery is the only live payment**. Online
  payments via Razorpay are implemented in code (webhook verification, amount
  matching, idempotency, refunds) but switched off and never exercised against
  the live site.
- Many screens sit behind login and were reviewed from code and tests rather
  than driven end to end on the live site.
- Known open items: test nurseries in the live listing, marketing claims that
  have no data behind them, inconsistent cancellation wording, no Terms page,
  email delivery disabled.

| Document | Contents |
|---|---|
| [NIVA_PRD.md](NIVA_PRD.md) | Product requirements: users, features and their status, business rules, KPIs, risks, roadmap |
| [NIVA_Presentation.pdf](NIVA_Presentation.pdf) | 12-slide product overview (PowerPoint copy: [NIVA_Presentation.pptx](NIVA_Presentation.pptx)) |
| [docs/](docs) | Deployment, Docker, storage, backup, security and route-map documentation |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, hash routing, React Context |
| Backend | Node.js 22, Express 5, ES modules |
| Database | PostgreSQL 14+ (`pg` pool); ordered migrations with a checksum ledger |
| Realtime | Socket.IO on the same HTTP server as the API |
| Auth | bcrypt password hashing, HS256 JWTs, server-side token revocation |
| Storage | Local filesystem in development; private S3-compatible bucket in production |
| Payments | Disabled by default; Razorpay adapter available |
| Email | Disabled by default; Resend adapter available |
| Tests | Node test suites, isolated backend harness, Playwright |
| Deployment | Single-origin Docker image on Render; Docker Compose for local integration |

## Repository layout

```text
niva/
├── frontend/        React + Vite single-page app (components, context, lib, test)
├── backend/         Express API (routes, middleware, services, storage, orders, pricing)
├── database/        schema baseline, ordered migrations with runner, seeds
├── docs/            deployment, Docker, storage, security and route documentation
│   └── product/     product and UX documentation
├── e2e/             Playwright browser tests
├── scripts/         release orchestration
├── .github/workflows/ci.yml
├── docker-compose.yml   local four-service stack (postgres, migrate, backend, frontend)
├── render.yaml          production single-origin Render blueprint
├── NIVA_PRD.md          product requirements document
└── package.json         npm workspaces (frontend, backend)
```

## Architecture

```text
Development
  Browser → Vite :5173
    /api/*  /uploads/*  /socket.io  → proxy → Express :4000

Docker Compose
  Browser → Nginx :8080 → React build
    /api/*  /uploads/*  /socket.io/*  /health → backend:4000 → PostgreSQL (private network)

Production (Render)
  Browser → one HTTPS origin → Express
    /api/*       API
    /uploads/*   Express → private S3 bucket
    /socket.io   Socket.IO
    /*           frontend/dist served by Express
  Express → managed PostgreSQL through DATABASE_URL
```

The application does not run migrations at startup. Migrations are an explicit
operator action.

## Getting started

Requirements: Node.js 22 and npm. Docker is optional.

### Option 1: zero-setup (embedded PostgreSQL)

Uses an embedded PostgreSQL cluster in `backend/.pgdata` (gitignored).

```bash
npm install

# API + embedded database
cd backend
npm start

# optional: demo data (development only)
npm run seed

# in a second terminal, from the repository root
npm run dev
```

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API | http://localhost:4000 |
| Health check | http://localhost:4000/health |

Embedded mode is for development only. It does not install the production
migration ledger.

### Option 2: external PostgreSQL

Copy `backend/.env.example` to `backend/.env` and set at least:

```dotenv
DATABASE_URL=postgres://user:password@host:5432/niva
JWT_SECRET=<output of: openssl rand -hex 32>
NODE_ENV=development
PORT=4000
```

```bash
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
npm run start:external-db
```

Never run `apply-schema` against an existing database, and never run seeds
against production.

### Option 3: Docker Compose

```bash
cp .env.example .env     # then set POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
```

Open http://localhost:8080. Only the frontend is published (on loopback);
the backend and database stay on the private Docker network.

```bash
docker compose down        # keeps database and upload volumes
docker compose down -v     # DESTROYS local database and upload data
```

Details: [docs/DOCKER.md](docs/DOCKER.md).

## Configuration

| File | Purpose |
|---|---|
| `.env` (repo root) | Docker Compose only: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `APP_ORIGIN` |
| `backend/.env` | API configuration; the full list is in `backend/.env.example` |
| `VITE_API_URL` | Frontend API origin; leave empty for the Vite proxy and Compose, set only for a split-origin deployment |

Main backend variable groups: database (`DATABASE_URL`, `DATABASE_SSL`, pool
and timeouts), runtime (`NODE_ENV`, `PORT`), auth (`JWT_SECRET`,
`JWT_EXPIRES_IN`), network (`ALLOWED_ORIGIN`, `TRUST_PROXY_HOPS`), payments,
email, storage (`STORAGE_DRIVER`, `S3_*`), rate limits and optional AI keys.

Real `.env` files are gitignored. Never commit secrets.

### Payments, email, storage and AI

- `PAYMENTS_LIVE=false` is the default. Cash on delivery works independently.
  To enable Razorpay, set `PAYMENT_PROVIDER=razorpay` with the server-side
  `RAZORPAY_*` keys and `APP_PUBLIC_URL`; the API refuses to boot with an
  incomplete live configuration. Keys never go to the frontend.
- `EMAIL_PROVIDER=disabled` is the default. Password-reset and verification
  links are created but not delivered until Resend is configured.
- Development stores uploads locally. Production should use
  `STORAGE_DRIVER=s3` with a **private** bucket; images are streamed through
  the API. See [docs/STORAGE.md](docs/STORAGE.md).
- AI garden generation needs `HF_TOKEN` or `LEONARDO_API_KEY`, server-side only.

### Accounts

- Public signup always creates a `customer`; role fields in the request are
  ignored. There is no default administrator.
- Create an admin deliberately (the script prompts for the password):

  ```bash
  cd backend
  node scripts/create-admin.mjs admin@example.com --create
  ```

- Demo vendor and reviewer accounts are off by default and need a shell opt-in
  on a local or demo database only:

  ```bash
  cd backend
  ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD='<at least 8 characters>' npm run seed
  ```

  `NODE_ENV=production` refuses demo-account creation.

## Database migrations

Registry `database/migrations/registry.mjs`, runner
`database/migrations/runner.mjs`, ledger table `public.schema_migrations`.
Run from `backend/`:

```bash
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
npm run db:migrate:test
```

The runner applies pending migrations in order, skips applied ones, refuses
checksum drift, records only successful runs, and never resets, truncates or
drops data.

## Testing

Run tests against disposable databases, never the development database.

```bash
npm run build                                  # frontend production build
npm run lint                                   # frontend lint
npm run test:e2e-safety                        # database-safety guards
bash backend/test/run-isolated.sh              # backend suites on a throwaway niva_test_* database
(cd backend && npm run db:migrate:test)        # migration runner self-test
npm run test:browser                           # Playwright browser suite
```

`npm test` runs the registered backend suites against the configured database.
CI is defined in `.github/workflows/ci.yml`. Results are not recorded in this
README; run the commands in your own environment.

## Deployment

Production is a single-origin Docker web service on Render, described by
`render.yaml`. Auto-deploy is off, so deploys are deliberate.

1. Provision PostgreSQL and a private object-storage bucket.
2. Take and verify a backup before any migration.
3. Run migrations explicitly against the production database.
4. Create the first admin.
5. Set environment variables, including an exact `ALLOWED_ORIGIN` and
   `TRUST_PROXY_HOPS=1`.
6. Deploy, then verify `/health`, sign-in, catalog, uploads, a cash-on-delivery
   checkout, vendor order updates and admin access.

Guides: [Render](docs/NIVA-RENDER-DEPLOYMENT.md),
[database](docs/NIVA-DATABASE-DEPLOYMENT.md),
[runbook](docs/DEPLOYMENT-RUNBOOK.md),
[backup and restore](docs/NIVA-BACKUP-RESTORE.md),
[rollback](docs/NIVA-ROLLBACK-GUIDE.md),
[Vercel split frontend](docs/NIVA-VERCEL-DEPLOYMENT.md).

## Security notes

- Production startup fails closed on missing or unsafe configuration.
- CORS uses an exact origin allow-list in production; wildcards are rejected.
- JWTs are revocable through `users.token_version`. The frontend keeps its JWT
  in `localStorage`; CSP mitigates script injection, but httpOnly cookies would
  need a separate auth change.
- Rate limits and Socket.IO rooms are in memory, so run a single backend
  instance until a shared limiter and Socket.IO adapter are added.
- Back up the database and uploads separately; a database backup does not
  include image files.
- Never commit `.env` files, dumps, `.pgdata`, uploads, backups or keys.
  See [docs/NIVA-SECURITY-AUDIT.md](docs/NIVA-SECURITY-AUDIT.md).

## Further documentation

[Docker](docs/DOCKER.md) ·
[Route map](docs/ROUTE_MAP.md) ·
[Production environment checklist](docs/NIVA-PRODUCTION-ENVIRONMENT-CHECKLIST.md) ·
[Product documentation](docs/product/README.md)
