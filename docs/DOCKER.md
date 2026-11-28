# NIVA — Docker Compose stack

This document describes the local/integration Docker stack created in Phase 2.
It does **not** change the production Render topology: `render.yaml` still
builds the single-origin image and serves the API and SPA from one HTTPS
origin.

## Architecture

```text
Browser :8080
   │
   ▼
frontend (Nginx)
   ├── /            → React/Vite build
   ├── /api/*       → backend:4000
   ├── /uploads/*   → backend:4000
   ├── /socket.io/* → backend:4000 (WebSocket upgrade)
   └── /health      → backend:4000
                         │
                         ▼
                    backend:4000
                    Express + Socket.IO
                         │
                         ▼
                    postgres:5432
                    official postgres:18
                    named volume niva_pgdata
```

A separate one-shot `migrate` service runs before the backend:

```text
postgres healthy → migrate (pending migrations only) → backend healthy → frontend
```

The backend does **not** run migrations at startup. The migration service uses
the existing registry and ledger in `database/migrations/runner.mjs apply`; it
skips already-applied migrations and records new ones. It never seeds.

## Services and exposure

| Service | Image/build | Host exposure | Persistence |
|---|---|---|---|
| `postgres` | official `postgres:18` | none | `niva_pgdata:/var/lib/postgresql` |
| `migrate` | `backend/Dockerfile`, `backend-runtime` target | none | none |
| `backend` | `backend/Dockerfile`, `backend-runtime` target | none; internal `:4000` | `niva_uploads:/app/uploads` |
| `frontend` | `frontend/Dockerfile` | `127.0.0.1:8080:80` | none |

PostgreSQL is **not** published to the host. The backend is **not** published
to the host. This prevents a local `docker compose up` from exposing the API or
database to the LAN. Use `docker compose exec` for psql or diagnostics.

## Prerequisites

- Docker Desktop with the Linux container engine running.
- Docker Compose v2 (`docker compose`).
- About 2 GB of free memory for PostgreSQL, Node, Nginx and the build cache.

Confirm the daemon is available:

```bash
docker info
docker compose version
```

If `docker info` cannot connect to the Docker Desktop Linux engine, start Docker
Desktop and retry. Do not treat a stopped daemon as a successful build.

## First run

```bash
cp .env.example .env
# edit .env and set POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
```

Open:

```text
http://localhost:8080
```

The frontend uses relative URLs; Nginx proxies API, uploads and Socket.IO to the
private backend service. `VITE_API_URL` is intentionally empty in this stack.

Check the stack:

```bash
docker compose ps
docker compose logs --tail=100 postgres migrate backend frontend
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/api/categories
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/api/auth/me
```

Expected:

- `/health` returns `{"ok":true,"db":"up"}`.
- `/api/categories` returns JSON.
- `/api/auth/me` returns 401 without a token.
- The migration service exits successfully after applying pending migrations.
- The frontend container is healthy.

## Environment variables

The root `.env` is for Compose interpolation only. It is gitignored.

| Variable | Required | Purpose |
|---|---|---|
| `POSTGRES_DB` | no (default `niva`) | Local database name |
| `POSTGRES_USER` | no (default `niva`) | Local database user |
| `POSTGRES_PASSWORD` | yes | Local database password; URL-safe |
| `JWT_SECRET` | yes | Backend signing secret; use `openssl rand -hex 32` |
| `APP_ORIGIN` | no (default `http://localhost:8080`) | Frontend/public origin |

The `backend` and `migrate` services receive the internal database URL
explicitly. Do not use the root `.env` for production Render values; Render has
its own secret configuration.

For the full backend variable reference, see `backend/.env.example`.

## Migrations

The `migrate` service runs:

```bash
node database/migrations/runner.mjs apply
```

It applies only pending migrations in registry order and records them in
`public.schema_migrations`. It does not reset, truncate or seed the database.

Useful commands:

```bash
docker compose run --rm migrate node database/migrations/runner.mjs status
docker compose run --rm migrate node database/migrations/runner.mjs verify
docker compose exec postgres psql -U niva -d niva -c 'select count(*) from schema_migrations;'
```

Expected current migration count: **15**.

Do not run `database/schema/apply-schema.mjs` against an existing Compose
database. It is a fresh-database baseline only.

## Seeds

No seed runs automatically. The Compose database starts empty and is migrated.

For local demo data only, after the stack is healthy:

```bash
docker compose run --rm backend node database/seeds/seed.mjs
```

Seeds are development/demo tooling. Never run them against production or a
shared database. Demo accounts require explicit opt-in and are refused in
production by the seed policy.

## Persistent data

- PostgreSQL: named volume `niva_pgdata`.
- Local uploads: named volume `niva_uploads` mounted at `/app/uploads`.
- `docker compose down` preserves both volumes.
- `docker compose down -v` **deletes both volumes and all local database/upload
  data**. Do not use `-v` unless you intentionally want to destroy local state.

Production Render does not use these volumes. It uses managed PostgreSQL and a
private S3-compatible bucket.

## Rebuild and logs

```bash
docker compose build
docker compose up -d
docker compose ps
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f postgres
docker compose exec backend node -e "fetch('http://127.0.0.1:4000/health').then(r=>r.text()).then(console.log)"
```

After changing only the SPA:

```bash
docker compose build frontend
docker compose up -d frontend
```

After changing backend source:

```bash
docker compose build backend
docker compose up -d backend
```

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `docker info` fails | Docker Desktop daemon is stopped | Start Docker Desktop; retry |
| Compose complains `POSTGRES_PASSWORD` is required | Root `.env` missing or incomplete | Copy `.env.example` to `.env`; set values |
| Compose complains `JWT_SECRET` is required | Root `.env` missing the secret | Generate one with `openssl rand -hex 32` |
| Backend exits immediately | Production startup validation failed | Check logs for missing `ALLOWED_ORIGIN`, `JWT_SECRET` or `DATABASE_URL` |
| Migration service fails | Database not healthy or migration checksum drift | Inspect `docker compose logs migrate`; run status/verify; do not edit applied migrations |
| Frontend loads but API 502 | Backend not healthy or Nginx started before it | `docker compose ps`; inspect backend logs; retry after health |
| Images disappear after `down -v` | The uploads volume was deleted | Restore from backup; avoid `-v` unless intentional |
| PostgreSQL data disappears | Wrong volume path or `down -v` | For PostgreSQL 18, mount `/var/lib/postgresql`, not `/var/lib/postgresql/data` |
| Upload returns 503 | Local storage path missing or volume not mounted | Check `UPLOAD_DIR=/app/uploads` and the `niva_uploads` mount |

## Production note

The Render blueprint remains single-origin:

- `render.yaml` builds `backend/Dockerfile` with the default target
  (`single-origin`), which includes `frontend/dist`.
- `backend-runtime` is used only by Compose for an API-only container.
- The Render database is external and must be migrated explicitly before the
  service is deployed.
- Keep `PAYMENTS_LIVE=false` until a real gateway is configured and verified.
- Keep production secrets in Render, never in this repository or the image.
