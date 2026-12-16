# NIVA backend production image.
#
# Build context is the repository ROOT. The default final target is
# `single-origin`: it contains the built SPA, the API and the migration tooling,
# and is what Render uses. Compose builds the `backend-runtime` target instead,
# which contains only the API and migration tooling behind its Nginx frontend.
#
#   docker build -f backend/Dockerfile -t niva-backend .                 # single-origin
#   docker build --target backend-runtime -f backend/Dockerfile -t niva-api .
#
# The image contains no .env, no database and no user uploads.

# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# 1. Build the Vite SPA (the default single-origin target serves frontend/dist)
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS frontend-build

WORKDIR /app

# Workspace manifests first so dependency layers cache independently of source.
COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/
COPY backend/package.json ./backend/
# The embedded-Postgres packages are optional and platform-specific; npm skips
# them on Linux. The frontend build only needs the workspace dev tooling.
RUN npm ci --workspace frontend --include-workspace-root --no-audit --no-fund

COPY frontend ./frontend
RUN npm run build --workspace frontend


# ---------------------------------------------------------------------------
# 2. Install only the backend's production dependencies
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS backend-deps

WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
# Optional packages must stay INSTALLED: sharp (used by the local embedding library) ships its Linux binaries as
# optional packages, and without them the assistant's embeddings cannot load. The dev-only embedded-Postgres
# launcher is also optional, so it is deleted afterwards to keep it out of the production image.
RUN npm ci --omit=dev --no-audit --no-fund \
 && rm -rf node_modules/embedded-postgres node_modules/@embedded-postgres


# ---------------------------------------------------------------------------
# 3. API-only runtime
#
# Compose uses this target: Nginx serves the SPA and proxies API, uploads and
# Socket.IO to this container. The migration runner and database tooling are
# included for the one-shot migration service. No frontend/dist is copied.
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS backend-runtime

ENV NODE_ENV=production \
    PORT=4000

WORKDIR /app

# Dependencies resolved from /app/node_modules (Node walks up from backend/).
COPY --from=backend-deps /app/node_modules ./node_modules
COPY --from=backend-deps /app/package.json ./package.json
COPY backend/package.json ./backend/package.json
COPY backend/src ./backend/src

# Migration/verification tooling. No seeds are executed automatically.
COPY database ./database

# Writable fallback for STORAGE_DRIVER=local. Production should use S3; the
# Compose stack mounts a named volume here. This directory is never persisted
# by the image itself.
RUN mkdir -p /app/uploads && chown -R node:node /app

USER node

EXPOSE 4000

# Liveness/readiness: the API returns 503 when the database is unreachable.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "backend/src/index.js"]


# ---------------------------------------------------------------------------
# 4. Default final target: single-origin production image
#
# This preserves the existing Render deployment: Express serves the API, the
# SPA, /uploads and Socket.IO from one origin. It is intentionally the last
# stage so `docker build` without --target keeps building it.
# ---------------------------------------------------------------------------
FROM backend-runtime AS single-origin

# The API resolves ../../frontend/dist relative to backend/src.
COPY --from=frontend-build --chown=node:node /app/frontend/dist ./frontend/dist
