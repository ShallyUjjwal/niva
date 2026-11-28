# NIVA frontend production image.
#
# Build context is the repository root so the root npm workspace lockfile can
# be used. The runtime image contains only the built SPA and Nginx; no Node
# runtime or source is shipped.
#
#   docker build -f frontend/Dockerfile -t niva-frontend .
#
# The frontend talks to the backend through the same origin in this image:
#   /api/*, /uploads/*, /socket.io/* -> backend:4000
# Set VITE_API_URL only for a split-origin deployment (for example Vercel).
# For the Compose stack it stays empty and all requests remain relative.

# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build

WORKDIR /app

# Root workspace manifests are required for npm ci to resolve the frontend
# workspace against the single root lockfile.
COPY package.json package-lock.json ./
COPY frontend/package.json ./frontend/
COPY backend/package.json ./backend/

RUN npm ci --workspace frontend --include-workspace-root --no-audit --no-fund

COPY frontend ./frontend

ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build --workspace frontend


FROM nginx:1.27-alpine AS runtime

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz >/dev/null 2>&1 || exit 1

# nginx:alpine already has the correct foreground command. Keep it explicit.
CMD ["nginx", "-g", "daemon off;"]
