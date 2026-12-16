import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { publicReadLimiter } from './middleware/rateLimit.js';
import { getStorage } from './storage/index.js';
import { isPrivateKey, validateObjectKey } from './storage/keys.js';
import { verifyGardenImageAccess } from './services/garden/imageAccess.js';
import { reportError } from './services/observability.js';

import authRoutes from './routes/auth.routes.js';
import vendorsRoutes from './routes/vendors.routes.js';
import vendorMeRoutes from './routes/vendor-me.routes.js';
import plantsRoutes from './routes/plants.routes.js';
import plantAdminRoutes from './routes/plant-admin.routes.js';
import enquiriesRoutes from './routes/enquiries.routes.js';
import reviewsRoutes from './routes/reviews.routes.js';
import categoriesRoutes from './routes/categories.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import paymentsRoutes from './routes/payments.routes.js';
import webhooksRoutes from './routes/webhooks.routes.js';
import settlementsRoutes from './routes/settlements.routes.js';
import vendorFinanceRoutes from './routes/vendor-finance.routes.js';
import accountRoutes from './routes/account.routes.js';
import communityRoutes from './routes/community.routes.js';
import adminRoutes from './routes/admin.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';
import installersRoutes from './routes/installers.routes.js';
import gardenRoutes from './routes/garden.routes.js';
import servicesRoutes from './routes/services.routes.js';
import locationsRoutes from './routes/locations.routes.js';
import waitlistRoutes from './routes/waitlist.routes.js';
import lendRoutes from './routes/lend.routes.js';
import assistantRoutes from './routes/assistant.routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const app = express();

const isProduction = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Request id + structured access log (no PII, no secrets)
//
// The id is generated server-side — never copied from a client header, which
// would let a caller forge log lines — echoed as X-Request-Id and stamped on
// the error log and the 500 body so a user-reported failure maps to one line.
// Deliberately logged: method, path, status, duration. Deliberately NOT
// logged: IP, user-agent, query string (search terms and emails travel in
// it), headers (Authorization, cookies) and bodies (passwords).
// ---------------------------------------------------------------------------
app.use((req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    // Liveness probes hit /health every few seconds — logging them would
    // bury real traffic.
    if (req.path === '/health' && res.statusCode < 400) return;
    const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
    console.log(JSON.stringify({
      t: new Date().toISOString(),
      id: req.requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Math.round(ms),
    }));
  });
  next();
});

// Behind a reverse proxy (Render/nginx) req.ip would otherwise be the
// proxy's IP and every user would share one rate-limit bucket. Express 5
// defaults trust proxy to false; opt in with TRUST_PROXY_HOPS (number of
// proxy hops, "1" behind a single proxy) — never `true` blindly.
const proxyHops = parseInt(process.env.TRUST_PROXY_HOPS, 10);
if (Number.isInteger(proxyHops) && proxyHops > 0) {
  app.set('trust proxy', proxyHops);
}

// ---------------------------------------------------------------------------
// Security headers (helmet) — Content Security Policy is ON (Phase 2)
//
// This API also serves the built SPA in production, so the policy has to
// describe what NIVA's frontend actually needs. Derived from the code, not
// guessed:
//   script-src 'self'      Vite emits external module bundles only — there is
//                           no inline <script>, no eval and no new Function()
//                           anywhere in frontend/src, so no 'unsafe-inline',
//                           no 'unsafe-eval' and no nonce is needed.
//   script-src-attr 'none' blocks on-handler injection (onclick="…").
//   style-src 'self' 'unsafe-inline' fonts.googleapis.com
//                           REQUIRED: the app renders ~2500 style={{…}}
//                           attributes and <style>{css}</style> blocks in
//                           components — inline styles are demonstrable
//                           behaviour, and they cannot execute script.
//   font-src / img-src     Google Fonts files; 'self' for /uploads and the
//                           favicon, data: for the inline SVG favicon and
//                           base64 previews, images.unsplash.com for catalog
//                           photography. No blanket https:.
//   connect-src 'self'     REST + Socket.IO share this origin in production
//                           (single-origin deployment); in dev the SPA is
//                           served by Vite, which sets no CSP.
//   frame-ancestors 'none' the app is never embedded in a frame.
//   upgrade-insecure-requests: removed — it would rewrite local http:// dev
//                           URLs. Re-enable together with HSTS once the
//                           deployment is confirmed on HTTPS (ENABLE_HSTS).
// CORP stays cross-origin so the frontend origin can still <img> /uploads.
// ---------------------------------------------------------------------------
const cspDirectives = {
  'default-src': ["'self'"],
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'form-action': ["'self'"],
  'script-src': ["'self'"],
  'script-src-attr': ["'none'"],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
  'img-src': ["'self'", 'data:', 'blob:', 'https://images.unsplash.com'],
  'connect-src': ["'self'"],
  'manifest-src': ["'self'"],
  'media-src': ["'self'"],
  'worker-src': ["'self'", 'blob:'],
  // Disabled until an HTTPS deployment exists (Phase 2: HSTS only when the
  // deployment is confirmed to use HTTPS). Set ENABLE_HSTS=true to turn it on.
  'upgrade-insecure-requests': null,
};

// Batch I2a — HSTS defaults ON in production.
//
// It used to be opt-in (ENABLE_HSTS=true), so a deployment that simply forgot
// the variable served plaintext-negotiable traffic while its operator believed
// TLS was enforced. Production now enables it unless explicitly disabled with
// ENABLE_HSTS=false; development and test keep it off unless opted in, so
// local http:// URLs keep working.
export function hstsEnabledFor(env = process.env) {
  if (env.NODE_ENV === 'production') return env.ENABLE_HSTS !== 'false';
  return env.ENABLE_HSTS === 'true';
}

app.use(helmet({
  contentSecurityPolicy: { directives: cspDirectives },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  hsts: hstsEnabledFor(),
}));

// ---------------------------------------------------------------------------
// CORS — allow-list only (Phase 3)
//
// Local dev keeps today's behaviour: with ALLOWED_ORIGIN unset the Vite dev
// server (:5173) and the API proxy are same-origin, and a developer hitting
// the API directly is not a threat model. In production ALLOWED_ORIGIN is
// required (validated in src/index.js) and every entry must be a plain
// scheme://host[:port] origin — no wildcards, no paths, no trailing slash —
// so a copied "*" or "https://example.com/api" cannot silently disable the
// allow-list. No credentials are used (the API is Bearer-token only), so no
// Access-Control-Allow-Credentials is ever sent and a wildcard could not
// leak cookies.
// ---------------------------------------------------------------------------
const ORIGIN_RE = /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i;

export function parseAllowedOrigins(raw) {
  const entries = String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
  const valid = [];
  const invalid = [];
  for (const entry of entries) {
    const normalised = entry.replace(/\/$/, '');
    if (entry === '*' || entry.includes('*')) invalid.push(entry);
    else if (!ORIGIN_RE.test(normalised)) invalid.push(entry);
    else valid.push(normalised);
  }
  return { valid, invalid, empty: entries.length === 0 };
}

const originPolicy = parseAllowedOrigins(process.env.ALLOWED_ORIGIN);
if (originPolicy.invalid.length) {
  // A malformed entry in production would mean guessing which origins to
  // trust; refuse instead. In development, drop the bad entries and say so.
  const message = `ALLOWED_ORIGIN contains invalid origin(s): ${originPolicy.invalid.join(', ')}`
    + ' — expected scheme://host[:port] with no path, no wildcard.';
  if (isProduction) {
    console.error(`Refusing to start: ${message}`);
    process.exit(1);
  }
  console.warn(`⚠ ${message}`);
}
// Batch I2a — production never runs on permissive CORS.
//
// This mirrors the check in src/index.js so that importing the app directly
// (tests, future entrypoints) cannot produce a production API with an open
// origin policy when ALLOWED_ORIGIN is simply absent.
if (isProduction && originPolicy.empty) {
  console.error(
    'Refusing to start: ALLOWED_ORIGIN is not set. A production API must name '
    + 'the frontend origin(s) it serves, comma-separated.'
  );
  process.exit(1);
}
export const allowedOrigins = originPolicy.valid;
if (allowedOrigins.some((o) => o.startsWith('http://'))) {
  console.warn('⚠ ALLOWED_ORIGIN contains an http:// origin — browsers will treat it as mixed content on an https deployment.');
}
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins, credentials: false } : { credentials: false }));
// Image delivery goes through the storage adapter, never a static directory:
// the same route serves local disk in development and a private bucket in
// staging/production.
//
//   • `garden-*` (AI results) and `gardenref-*` (customer reference photos) are
//     private: a short-lived HMAC capability (`?exp=&uid=&sig=`) issued only to
//     the owning user is required, and the object is streamed, never exposed
//     as a bucket URL.
//   • Catalog/vendor uploads keep public-read behaviour.
// Inert bytes only: nosniff plus a CSP that cannot execute script.
app.get('/uploads/:name', async (req, res) => {
  const name = req.params.name;
  if (!validateObjectKey(name).ok) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ error: 'Not found.' });
  }

  const privateObject = isPrivateKey(name);
  if (privateObject) {
    const access = verifyGardenImageAccess({
      name,
      exp: typeof req.query.exp === 'string' ? req.query.exp : '',
      uid: typeof req.query.uid === 'string' ? req.query.uid : '',
      sig: typeof req.query.sig === 'string' ? req.query.sig : '',
    });
    if (!access.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(access.reason === 'expired' ? 410 : 403).json({
        error: 'This image requires a valid, short-lived link.',
      });
    }
  }

  try {
    const object = await getStorage().getStream(name);
    res.setHeader('Content-Type', object.contentType);
    res.setHeader('Cache-Control', privateObject ? 'private, max-age=300' : 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
    if (object.size) res.setHeader('Content-Length', String(object.size));
    object.stream.on('error', () => res.destroy());
    return object.stream.pipe(res);
  } catch (err) {
    if (err?.code === 'OBJECT_NOT_FOUND') {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).json({ error: 'Image not found.' });
    }
    console.error(`[uploads] storage read failed (${name}):`, err?.message || 'unknown error');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'Image storage is unavailable.' });
  }
});
// Batch I2e — a per-IP budget on anonymous catalogue reads. GET/HEAD only:
// authenticated writes keep their own account-keyed limiters.
const publicReadGetOnly = (req, res, next) =>
  (req.method === 'GET' || req.method === 'HEAD'
    ? publicReadLimiter(req, res, next)
    : next());
app.use(['/api/plants', '/api/vendors', '/api/categories'], publicReadGetOnly);

// Provider webhooks need the exact raw body for HMAC verification. This must
// be mounted BEFORE express.json(), which would otherwise consume the stream.
app.use('/api/webhooks', webhooksRoutes);

app.use(express.json({ limit: '2mb' }));

// Liveness + database readiness. A plain 200 here is what kept a DB-dead API
// in rotation during the Phase 10 audit: the load balancer saw a healthy
// instance whose every data route answered 500. Probe the pool instead and
// answer 503 so the instance is removed, without echoing the driver error.
app.get('/health', async (req, res) => {
  try {
    await pool.query('select 1');
    res.json({ ok: true, db: 'up' });
  } catch (err) {
    console.error('Health check failed: database unreachable —', err.message);
    res.status(503).json({ ok: false, db: 'down' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/vendors', vendorFinanceRoutes);        // /me/earnings + /me/payouts, vendor-scoped
app.use('/api/vendors', vendorMeRoutes);             // defines /me* — MUST precede vendorsRoutes' '/:slug'
app.use('/api/vendors', vendorsRoutes);
app.use('/api/plants', plantsRoutes);                 // includes /api/plants/mine
app.use('/api/my-plants', plantAdminRoutes);
app.use('/api/enquiries', enquiriesRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/orders', paymentsRoutes);              // /:id/payment before the general order detail route
app.use('/api/orders', ordersRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/admin', settlementsRoutes);             // settlements/payments/refunds + commission controls
app.use('/api/admin', adminRoutes);
app.use('/api/community', communityRoutes);          // public feed + authed writes
app.use('/api/my-installers', installersRoutes);      // vendor-managed installer CRUD
app.use('/api/garden', gardenRoutes);                // AI garden recreation (image-to-image)
app.use('/api/services', servicesRoutes);            // vendor services marketplace
app.use('/api/locations', locationsRoutes);         // real societies/cities/nearby location data
app.use('/api/waitlist', waitlistRoutes);           // capture demand outside served areas
app.use('/api/lend', lendRoutes);                   // neighbour Lend & Borrow + DMs
app.use('/api/assistant', assistantRoutes);         // AI plant assistant (RAG + read-only marketplace tools)
app.use('/api/uploads', uploadsRoutes);

// In the single-origin production deployment, serve the Vite build from the
// same Node process as the API and Socket.IO. This keeps relative `/api`,
// `/uploads` and `/socket.io` requests on one origin and avoids split-origin
// CORS/image URL mismatches. Local Vite development continues to use its proxy.
const frontendDist = path.resolve(here, '../../frontend/dist');
app.use(express.static(frontendDist, {
  index: 'index.html',
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
}));

app.use((req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

// Central error handler — every ah()-wrapped route lands here on throw.
// Customers only ever see generic messages: no stack traces, tokens,
// passwords or config values are echoed into responses (full details are
// logged server-side only, tagged with the request id so an operator can
// match a user-reported failure to one line).
app.use((err, req, res, next) => {
  console.error(`[${req.requestId || '-'}]`, err);
  // Remote error reporting gets identifiers and a short message only — the
  // full stack stays in the server log. Never include headers or bodies.
  if (!err.status || err.status >= 500) {
    void reportError('http.request_failed', err, {
      requestId: req.requestId, method: req.method, path: req.path, status: err.status || 500,
    });
  }
  if (err.code === '23505') { // Postgres unique_violation
    return res.status(409).json({ error: 'That value is already in use.' });
  }
  if (err.code === '23503') { // foreign_key_violation
    return res.status(400).json({ error: 'Referenced record does not exist.' });
  }
  if (err.code === '22P02') { // invalid uuid / enum input
    return res.status(400).json({ error: 'Invalid identifier format.' });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: `Upload failed: ${err.message}` });
  }
  // A catalog slug shared by several nurseries has no single answer: return
  // the listings so the UI can ask which one is meant.
  if (err.code === 'AMBIGUOUS_PLANT_SLUG' && err.payload) {
    return res.status(err.status || 409).json(err.payload);
  }
  if (err.status && err.expose) {
    return res.status(err.status).json({ error: err.message });
  }
  res.status(500).json({ error: 'Internal server error.', requestId: req.requestId });
});
