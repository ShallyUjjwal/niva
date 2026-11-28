# NIVA — Plant Marketplace

NIVA is a two-sided plant marketplace connecting customers with local nurseries.
Customers discover nearby stores, browse live inventory, place pickup or delivery
orders, book services, and track their garden and orders. Vendors manage their
storefront, catalog, stock, images, orders and services. Administrators approve
vendors and manage marketplace operations.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, hash routing, React Context |
| Backend | Node.js 22, Express 5, ES modules |
| Database | PostgreSQL 14+ (`pg` pool), migrations with a checksum ledger |
| Realtime | Socket.IO on the same HTTP server as the API |
| Auth | bcrypt password hashing, HS256 JWTs, server-side token revocation |
| Storage | Local filesystem for development; private S3-compatible bucket in production |
| Payments | Disabled/test mode by default; Razorpay adapter available |
| Email | Disabled by default; Resend adapter available |
| Tests | Node test suites, isolated backend harness, Playwright |
| Deployment | Single-origin Render Docker image; optional Vercel split frontend |

## Repository layout

```text
NIVA/
├── frontend/                 React + Vite SPA
│   ├── src/
│   │   ├── components/       Domain-oriented views and UI
│   │   ├── context/          Shared application state
│   │   ├── data/             Catalog/reference data
│   │   ├── lib/              API, routing, presentation and socket helpers
│   │   └── assets/
│   ├── public/
│   ├── test/
│   ├── Dockerfile            Nginx production image (Compose)
│   └── nginx.conf
├── backend/                  Express API
│   ├── src/
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── services/
│   │   ├── storage/
│   │   ├── catalog/
│   │   ├── orders/
│   │   ├── location/
│   │   └── utils/
│   ├── test/
│   ├── scripts/
│   ├── Dockerfile            backend-runtime + default single-origin targets
│   └── dev-db.mjs
├── database/
│   ├── schema/
│   ├── migrations/           15 ordered migrations + ledger runner
│   └── seeds/
├── docs/
│   ├── DOCKER.md             Compose architecture and commands
│   ├── DEPLOYMENT-RUNBOOK.md
│   ├── ROUTE_MAP.md
│   ├── NIVA-*.md
│   ├── archive/              Historical readiness reports
│   └── product/              Product and UX documentation
├── e2e/                      Playwright tests
├── scripts/                  Release orchestration
├── .github/workflows/ci.yml
├── docker-compose.yml        Local/integration four-service stack
├── render.yaml               Production single-origin Render blueprint
├── .env.example              Compose-only environment template
└── package.json              npm workspaces
```

## Architecture

```text
Development:
Browser → Vite :5173
  /api/*      → proxy → Express :4000
  /uploads/*  → proxy → Express :4000
  /socket.io  → proxy → Express :4000

Docker Compose:
Browser → Nginx :8080
  /            → React build
  /api/*       → backend:4000
  /uploads/*   → backend:4000
  /socket.io/* → backend:4000
  /health      → backend:4000
                   │
                   ▼
              PostgreSQL 18 (private network)

Production Render:
Browser → one HTTPS origin
  /api/*      → Express API
  /uploads/*  → Express → private S3
  /socket.io  → Socket.IO
  /*          → frontend/dist served by Express
Express → managed PostgreSQL through DATABASE_URL
```

The application does not run database migrations at startup. Migrations are an
explicit operator action; Compose uses a one-shot migration service, while
Render expects migrations to be run before deployment.

## Quick start — embedded PostgreSQL

This is the zero-setup development path. It uses an embedded PostgreSQL cluster
in `backend/.pgdata` and applies the schema baseline on first run.

```bash
# 1. Install workspace dependencies
npm install

# 2. Optional: build the SPA for the single-origin API
npm run build --workspace frontend

# 3. Start the API and embedded database
cd backend
npm start

# 4. Optional: seed demo data (development only)
npm run seed

# 5. Start the frontend dev server from the repository root
npm run dev
```

- API: `http://localhost:4000`
- Frontend: `http://localhost:5173`
- Health: `http://localhost:4000/health`
- Embedded database: `backend/.pgdata` (gitignored; never commit)

The embedded mode is for development. It does not install the production
migration ledger on an existing database. Use an external PostgreSQL database
or Docker Compose when you need the full migration history.

## External PostgreSQL

Create `backend/.env` from `backend/.env.example` and set at least:

```dotenv
DATABASE_URL=postgres://user:password@host:5432/niva
JWT_SECRET=<openssl rand -hex 32>
NODE_ENV=development
PORT=4000
```

Then:

```bash
cd backend
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
npm run start:external-db
```

Do not run `apply-schema` against an existing database. Do not run seeds against
production.

## Docker Compose

The Compose stack runs four services:

| Service | Responsibility |
|---|---|
| `postgres` | Official `postgres:18`, named persistent volume |
| `migrate` | One-shot pending-migration runner |
| `backend` | Private Express API + Socket.IO |
| `frontend` | Nginx SPA and same-origin proxy |

Setup:

```bash
cp .env.example .env
# edit .env: set POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
```

Open `http://localhost:8080`.

Useful commands:

```bash
docker compose ps
docker compose logs --tail=100 postgres migrate backend frontend
curl -fsS http://127.0.0.1:8080/health
docker compose down          # preserves database and upload volumes
docker compose down -v       # DESTROYS local database and upload data
```

The backend and PostgreSQL are private on the Docker network. Only the frontend
is published, and only on loopback. See [docs/DOCKER.md](docs/DOCKER.md) for
architecture, environment details, migration behavior, persistence and
troubleshooting.

## Database migrations

- Registry: `database/migrations/registry.mjs`
- Runner: `database/migrations/runner.mjs`
- Ledger: `public.schema_migrations`
- Current migration count: **15**
- Current expected schema: **42 tables** including the ledger

Commands, from `backend/`:

```bash
npm run db:migrate:status
npm run db:migrate -- --dry-run
npm run db:migrate
npm run db:migrate:verify
npm run db:migrate:test
```

The runner:

- applies pending migrations in registry order;
- skips already-applied migrations;
- refuses checksum drift;
- records only successful migrations;
- refuses to migrate a schema that has no ledger unless it is deliberately
  baselined;
- never runs automatically at application startup;
- never resets, truncates or drops the database.

`database/schema/apply-schema.mjs` is a fresh-database bootstrap only. It is not
idempotent and must not be used against an existing database.

## Tests

Run tests against disposable databases, not the development database.

```bash
# Frontend production build
npm run build

# Frontend lint
npm run lint

# Frontend unit test
node --test frontend/test/paymentPresentation.test.mjs

# DB-safety guard tests
npm run test:e2e-safety

# Safest backend suite: creates/drops a disposable niva_test_* database
bash backend/test/run-isolated.sh

# Migration runner self-test on a disposable cluster
cd backend && npm run db:migrate:test

# Playwright browser suite
npm run test:browser
```

`npm test` / `npm run test:all` runs the registered backend suites and expects a
suitable database configuration. Prefer `backend/test/run-isolated.sh` when you
want isolation from local development data.

The legacy API harness remains at `backend/e2e_test.sh`; it requires
`API_BASE=http://127.0.0.1:4300`, a disposable `niva_test_*` database, and the
demo/admin test passwords. It refuses to run against the development API or
database.

No test result should be inferred from this README; run the commands in your
environment.

## Environment variables

### Root `.env` — Docker Compose only

```dotenv
POSTGRES_DB=niva
POSTGRES_USER=niva
POSTGRES_PASSWORD=replace-with-a-local-password
JWT_SECRET=replace-with-openssl-rand-hex-32
APP_ORIGIN=http://localhost:8080
```

The root `.env` is gitignored. It is read by Compose for interpolation only.

### Backend

See `backend/.env.example` for the complete list. Important groups:

- `DATABASE_URL`, `DATABASE_SSL`, pool/timeout controls
- `NODE_ENV`, `PORT`, `HOST`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `ALLOWED_ORIGIN`, `TRUST_PROXY_HOPS`
- payment provider variables
- email provider variables
- storage/S3 variables
- upload limits and rate limits
- optional AI provider keys

### Frontend

```dotenv
VITE_API_URL=
```

Leave empty for Vite-proxied development and for the Compose Nginx proxy. Set
it only for a split-origin deployment.

## Demo accounts (development only)

Demo vendor and reviewer accounts are disabled by default and contain no
published password. Opt in only for a local/demo database with both variables:

```bash
cd backend
ENABLE_DEMO_ACCOUNTS=true DEMO_ACCOUNT_PASSWORD='<at least 8 characters>' npm run seed
```

The flag must come from the shell for the seeding run; a value that exists only
in `backend/.env` is intentionally not treated as opt-in. `NODE_ENV=production`
refuses demo-account creation even when the flag is set. Never run seeds against
production.

## Authentication and admin access

- Public signup always creates a `customer`; role fields in the request body are
  ignored.
- JWTs use HS256 and expire by default after 7 days.
- Production requires a non-default secret of at least 32 characters.
- Token revocation uses `users.token_version`; logout-all and password changes
  invalidate previous tokens.
- There is no default administrator.

Create an admin deliberately:

```bash
cd backend
node scripts/create-admin.mjs admin@example.com --create
```

The script prompts for the password. Never put the password in argv, a log, an
environment file committed to Git, or Render configuration.

## Payments, email and storage

- `PAYMENTS_LIVE=false` by default. Online checkout remains in honest test mode;
  COD works independently.
- To enable live payments, set `PAYMENT_PROVIDER=razorpay` and provide the
  server-side Razorpay variables. Do not expose keys to the frontend.
- `EMAIL_PROVIDER=disabled` by default. Password-reset and verification links
  are generated but not delivered until Resend is configured.
- Development uses local uploads. Production should use `STORAGE_DRIVER=s3`
  with a **private** bucket. Uploaded images are streamed through the API.

## Production deployment

The prepared Render topology is a **single-origin Docker web service**:

- `render.yaml` builds `backend/Dockerfile` with its default `single-origin`
  target.
- Express serves the SPA, API, `/uploads` and Socket.IO from one HTTPS origin.
- PostgreSQL is an external managed Render database.
- Uploads use a private S3-compatible bucket; the container filesystem is
  ephemeral.
- `autoDeployTrigger` is off; deploys are deliberate.

Production steps:

1. Provision PostgreSQL and private object storage.
2. Take and verify a backup before any migration.
3. Run migrations explicitly against the external database.
4. Create the first admin.
5. Set Render environment variables, including an exact `ALLOWED_ORIGIN` and
   `TRUST_PROXY_HOPS=1`.
6. Deploy manually and verify `/health`, authentication, catalog, uploads, COD
   checkout, vendor order updates and admin access.

See [docs/NIVA-RENDER-DEPLOYMENT.md](docs/NIVA-RENDER-DEPLOYMENT.md),
[docs/NIVA-DATABASE-DEPLOYMENT.md](docs/NIVA-DATABASE-DEPLOYMENT.md),
[docs/DEPLOYMENT-RUNBOOK.md](docs/DEPLOYMENT-RUNBOOK.md) and
[docs/STORAGE.md](docs/STORAGE.md).

## Security notes

- Never commit `.env`, database dumps, `.pgdata`, uploads, backups, `raw/`,
  `.freebuff/`, keys or credentials.
- Production startup fails closed if required configuration is missing or
  unsafe.
- CORS uses an exact origin allow-list in production; wildcards are rejected.
- The frontend stores its JWT in `localStorage`. CSP mitigates script injection,
  but an httpOnly-cookie design would require a separate auth change.
- Rate limits and Socket.IO rooms are in-memory. Keep one backend instance until
  a shared limiter and Socket.IO adapter are introduced.
- Back up the database and uploads separately; a database backup does not
  include image bytes.

## Documentation

- [Docker Compose](docs/DOCKER.md)
- [Deployment runbook](docs/DEPLOYMENT-RUNBOOK.md)
- [Render deployment](docs/NIVA-RENDER-DEPLOYMENT.md)
- [Database deployment](docs/NIVA-DATABASE-DEPLOYMENT.md)
- [Backup and restore](docs/NIVA-BACKUP-RESTORE.md)
- [Storage](docs/STORAGE.md)
- [Security audit](docs/NIVA-SECURITY-AUDIT.md)
- [Rollback](docs/NIVA-ROLLBACK-GUIDE.md)
- [Route map](docs/ROUTE_MAP.md)
- [Product documentation](docs/product/README.md)
- [Archived reports](docs/archive/)
