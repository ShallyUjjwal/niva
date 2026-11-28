# Evidence and Source Register

**Owner:** Product operations (proposed) · **Audience:** All document users · **Status:** Current repository evidence map · **Version:** 1.0 / 2026-11-24

| Claim area | Primary source | What it establishes | What it does not establish |
|---|---|---|---|
| Frontend routes/state/API calls | `frontend/src/App.jsx`, `routes.js`, `context/GardenContext.jsx`, `lib/api.js`, components | UI and client-side workflows; local vs API state | User adoption, persistence where state is local, usability |
| Backend APIs/auth | `backend/src/app.js`, `index.js`, `middleware/auth.js`, `backend/src/routes/*.js` | Mounted routes, auth and server behavior by inspection | Live server/provider correctness |
| Persistence/integrity | `database/schema/schema.sql`, `database/migrations/registry.mjs`, migration files, services | Intended schema, migration controls and data rules | Actual deployed schema/data; audit could not connect without `DATABASE_URL` |
| Tests | `backend/test/*.test.mjs`, `e2e/tests/*.spec.mjs`, `database/migrations/runner.test.mjs`, `.github/workflows/ci.yml` | Test coverage exists in repository | Current results unless command was run; live provider behavior |
| Deployment/integrations | `backend/Dockerfile`, `render.yaml`, `frontend/vercel.json`, `.env.example`, `docs/` | Prepared configuration and documented intent | Provisioned resources, deployment, correct live secrets or external acceptance |
| Current execution in this review | `npm run test:e2e-safety`; `npm run lint`; migration commands; offline audit | 8 safety tests passed; lint warnings emitted; DB status/verify lacked target; offline audit reported 0 production findings | Full suite/build, live DB, current online vulnerability database |

## Evidence handling

Use source and tests over historical readiness documents when they conflict. Readiness reports provide leads and dated context only. No credentials, secrets or personal customer data are included. The repository had substantial pre-existing working-tree changes; this documentation does not assert commit attribution.
