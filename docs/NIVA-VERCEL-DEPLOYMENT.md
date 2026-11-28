# NIVA — Vercel Deployment

**Prepared:** 2026-11-12
**Status:** configuration present; **no Vercel project has been created and nothing has been deployed**.

NIVA’s frontend is a Vite + React SPA. It can be deployed to Vercel and call the Render API, **or** served by the Render backend as a single origin. Pick one topology; do not mix relative and absolute API URLs.

---

## 1. Repository configuration

`frontend/vercel.json` already contains:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "installCommand": "npm install",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

The SPA uses hash routing, so deep links work even without rewrites; the rewrite is retained so any path-based link or refresh resolves to `index.html`.

**Recommended Vercel project settings:**

| Setting | Value |
|---|---|
| Framework Preset | **Vite** |
| Root Directory | **`frontend`** |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` |
| Node.js Version | **22.x** |
| Environment Variable | `VITE_API_URL` = Render HTTPS origin (Production) |

Monorepo note: the workspace lockfile is at the repository root, outside `frontend/`. Keep Vercel’s default source-inclusion behaviour; do not commit a second lockfile just to satisfy the dashboard. If the build cannot resolve files outside the root, set Root Directory to the repository root and override build/output to `frontend`/`frontend/dist` instead — do not do both.

---

## 2. Environment variable

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://<your-render-service>.onrender.com` |

Rules:

- No trailing slash.
- Must be the **https** origin; do not hardcode a placeholder production URL.
- `VITE_*` values are embedded in the browser bundle. Never put `JWT_SECRET`, `DATABASE_URL`, S3 keys, AI keys or any server secret in Vercel.
- `VITE_API_URL` empty means “same origin” and only works when the backend serves the SPA.
- The value is read at **build** time. Changing it requires a new Vercel deployment.

---

## 3. Backend CORS

Set on Render:

```text
ALLOWED_ORIGIN=https://<your-vercel-project>.vercel.app
```

- Comma-separate multiple origins; exact `scheme://host[:port]`, no wildcard, no path, no trailing slash.
- Preview deployments have different origins. Add each preview origin explicitly or test against production only; do not add `*`.
- The API uses Bearer tokens, not cookies, so `credentials` stays false.
- If you use a custom domain, add both the Vercel domain and the custom domain during the transition.
- Changing `ALLOWED_ORIGIN` on Render requires a redeploy/restart.

---

## 4. Deploy

1. Push the reviewed repository to GitHub (owner action).
2. Vercel → **Add New → Project** → import the repository.
3. Set Root Directory to `frontend`; keep the detected Vite settings or copy Section 1.
4. Add `VITE_API_URL` for **Production** (and **Preview** if testing previews).
5. Deploy.
6. On the Render service, set `ALLOWED_ORIGIN` to the assigned Vercel origin and redeploy the backend.
7. Open the deployed site and verify:
   - the catalogue loads from the Render API (Network tab shows requests to the Render host, not localhost);
   - sign-up/sign-in works and survives refresh;
   - an uploaded/generated private image is fetched with a signed URL;
   - checkout reaches the API and a COD order appears in My Orders;
   - refreshing a deep link (e.g. `/#/orders`) restores the view;
   - no console CORS or mixed-content errors.

A deployed URL returning 200 is not verification. Run the acceptance checklist in `docs/NIVA-DEPLOYMENT-HANDOFF.md`. In particular, confirm catalog images, vendor logos and signed garden images load from the Render host, not from a Vercel `/uploads` 404.

---

## 5. Asset paths and routing

- Vite emits hashed assets under `/assets/...`; Vercel serves them from `dist`.
- `frontend/vite.config.js` contains a development proxy for `/api`, `/uploads` and `/socket.io`. It is **not** used in production; production calls the absolute `VITE_API_URL`.
- Stored image refs are relative (`/uploads/<key>`) in PostgreSQL. The SPA resolves them through `assetUrl()` in `frontend/src/lib/api.js`, which prefixes `VITE_API_URL` for split-origin deployments. This is required: without it, a Vercel page would request `/uploads/...` from Vercel and return 404.
- The rewrite in `frontend/vercel.json` handles path-based refreshes. Hash routes (`/#/...`) do not depend on it.
- Do not set a custom `base` for Vercel unless you also change the API/image URLs; the current build expects the site root.

---

## 6. Browser console and headers

The production console cannot be checked until the project is deployed. After deploy, check DevTools **Console** and **Network** on the homepage, a product page, sign-in, cart and checkout.

Known limitation: the Vercel-hosted HTML does **not** receive the Express/Helmet CSP and security headers. The API responses do. For the split-origin topology, add equivalent headers (at minimum `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and a CSP compatible with the built app) in Vercel or a `vercel.json` `headers` block after reviewing the app’s inline-style requirements. Do not add a restrictive CSP blindly; it can break the SPA.

The JWT is stored in `localStorage`; a successful XSS can read it. The Render API’s CSP mitigates inline script, but the Vercel document does not inherit that protection.

---

## 7. Rollback

Vercel keeps immutable deployments. Use **Deployments → previous deployment → Promote to Production**. No database change is involved. If the API contract changed, redeploy the matching backend image instead of only rolling back the frontend. If you changed `VITE_API_URL`, redeploying the previous Vercel deployment restores its old embedded value.

---

## 8. Limitations

- Vercel hosts static assets only; all API, uploads, Socket.IO and database work stays on Render.
- Multi-instance realtime is not supported; Socket.IO runs on the single Render instance.
- The production console/CORS behaviour is unverified until both providers are connected.
- Do not put server secrets in Vercel; `VITE_*` is public.
