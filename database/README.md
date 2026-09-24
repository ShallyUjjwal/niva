# NIVA Database — schema, migrations & seeds

Source-of-truth SQL and scripts for the NIVA PostgreSQL database.

**Layout**

```text
database/
├── schema/
│   ├── schema.sql          # full schema (tables, indexes, triggers, PostGIS helpers)
│   └── apply-schema.mjs    # applies schema.sql over pg (idempotent entry, used by dev-db.mjs)
├── migrations/
│   └── migrate-installers.mjs  # one-shot idempotent migration: reviews.plant_id, rating trigger, vendor_installers
└── seeds/
    ├── seed.mjs            # main demo data (users, vendors, plants, categories) — imports mock data from frontend/src/data
    ├── seed-community.mjs  # community posts
    ├── seed-seeds-pots.mjs # seeds & pots catalog
    └── legacy-supabase-seed.mjs  # archived Supabase-era seeder (not used by the Express API)
```

**Usage** (run from `backend/` — scripts read `DATABASE_URL` from `backend/.env`):

```bash
cd backend
npm run apply-schema       # apply schema.sql (fresh database only — no-op-safe statements)
npm run migrate:installers # apply the installers migration (idempotent)
npm run seed               # demo data (optional; dev/demo environments)
```

**Production (Supabase PostgreSQL):** point `DATABASE_URL` (in `backend/.env` or the Render
environment) at the Supabase connection string, run `apply-schema` + `migrate:installers`
once against it, then start the backend with `npm run start:external-db`.
Do **not** run demo seeders against production.

⚠️ Runtime data never lives here: the local embedded database runs in `backend/.pgdata`
(gitignored). Nothing in this folder is generated data.
