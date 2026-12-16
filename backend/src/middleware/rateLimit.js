import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

// ------------------------------------------------------------------------
// Authentication rate limiting
//
// Two layers, both keyed so that one misbehaving client can never lock
// out unrelated legitimate users:
//
//   1. loginLimiter   — per (IP + email), counts ONLY failed attempts
//                       (skipped on 2xx), so a legitimate user typing a
//                       correct password is never throttled while password
//                       guessing against ONE account is capped hard.
//   2. signupLimiter  — per IP, counts every signup request. Stops mass
//                       account creation from a single host. Does NOT
//                       apply to product browsing (mounted only on the
//                       auth router).
//
// Limits are configurable through environment variables (safe application
// configuration) with conservative defaults. The store is in-memory:
// fine for the single-instance deployments this app targets (Render web
// service = 1 instance); if you scale to multiple instances, back these
// limiters with a shared store (e.g. rate-limit-redis) — otherwise each
// instance counts separately and the effective limit is multiplied.
//
// The response is always a plain JSON 429 with Retry-After / RateLimit
// headers — and the SAME body whether or not the account exists, so
// throttling never reveals whether an email is registered.
// ------------------------------------------------------------------------

const intEnv = (name, fallback) => {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

// Window is shared by both limiters (default 15 minutes).
export const AUTH_WINDOW_MS = intEnv('AUTH_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000);

const TOO_MANY = {
  error: 'Too many attempts. Please wait a few minutes and try again.',
};

// Custom 429 handler: plain JSON body, identical for existing and
// non-existing accounts (the limiter runs before the route handler).
// express-rate-limit already set an accurate Retry-After header before
// calling the handler — don't overwrite it.
const json429 = (req, res) => res.status(429).json(TOO_MANY);

// Keyed by IP + normalized email from the request body. Falls back to a
// per-IP key when no email is present so the limiter still engages.
const loginKey = (req) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : '';
  return `${ipKeyGenerator(req.ip)}|${email}`;
};

// Per-IP: caps total auth attempts from one host regardless of how many
// distinct emails an attacker rotates through.
const ipKey = (req) => ipKeyGenerator(req.ip);

// Failed logins only: successful logins do not consume budget, so rate
// limiting can never lock a user out of their own account by logging in.
export const loginLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: intEnv('AUTH_LOGIN_RATE_LIMIT', 10),
  keyGenerator: loginKey,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});

// Public waitlist capture — unauthenticated by design (the whole point is
// to capture people we cannot yet serve, who may not have an account).
// Generous enough that a household filling it in a few times never notices,
// tight enough that one host cannot flood the table; a duplicate is a
// no-op anyway thanks to the (phone, society) unique index.
export const waitlistLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: intEnv('WAITLIST_RATE_LIMIT', 60),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});

// Every signup request counts (success or failure): the goal is to cap
// account creation rate per host.
export const signupLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: intEnv('AUTH_SIGNUP_RATE_LIMIT', 20),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});

// Public catalogue reads (plants, vendors, categories) are unauthenticated by
// design — browsing must work before signup. Without a budget a single host
// can scrape the whole catalogue or flood the API; the limit is generous
// enough (default 900 per 15 min ≈ one request per second) that a real
// shopper never notices. Batch I2e.
export const publicReadLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: intEnv('PUBLIC_READ_RATE_LIMIT', 900),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});

// ------------------------------------------------------------------------
// Authenticated write limits
//
// Mounted AFTER requireAuth so the key is the account (sub), not a shared IP
// — one customer cannot exhaust another's budget, and rotating IPs does not
// evade the limit. These guard endpoints that either cost money (AI garden
// generation), write files to disk (uploads) or can be used to spam other
// people (enquiries, reviews, community writes).
// ------------------------------------------------------------------------
const userKey = (req) => (req.user?.sub ? `u:${req.user.sub}` : ipKeyGenerator(req.ip));

const actionLimiter = (name, fallback, windowMs) => rateLimit({
  windowMs,
  limit: intEnv(name, fallback),
  keyGenerator: userKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});

export const uploadLimiter = actionLimiter('UPLOAD_RATE_LIMIT', 20, 60 * 60 * 1000);
export const gardenLimiter = actionLimiter('GARDEN_RATE_LIMIT', 5, 60 * 60 * 1000);
export const orderLimiter = actionLimiter('ORDER_RATE_LIMIT', 30, 10 * 60 * 1000);
// Booking creation is cheap server-side (no AI call, no file write), so its
// budget is generous: it stops pathological floods without ever blocking a
// household that is retrying a few rejected slots.
export const bookingLimiter = actionLimiter('BOOKING_RATE_LIMIT', 120, 10 * 60 * 1000);
export const reviewLimiter = actionLimiter('REVIEW_RATE_LIMIT', 10, 60 * 60 * 1000);
export const enquiryLimiter = actionLimiter('ENQUIRY_RATE_LIMIT', 10, 60 * 60 * 1000);
export const communityLimiter = actionLimiter('COMMUNITY_RATE_LIMIT', 20, 60 * 60 * 1000);
// Profile writes (name/phone/avatar/password) run a bcrypt hash and a
// transaction, and a password change is a credential operation — without a
// limit an authenticated script could burn CPU or brute-force the "current
// password" check. Generous enough that a household editing its profile a few
// times never notices.
// Neighbour-to-neighbour chat: message volume is naturally higher than post
// volume (a pickup conversation is several messages), so it gets its own
// budget instead of sharing the 20/hour community bucket.
export const messageLimiter = actionLimiter('MESSAGE_RATE_LIMIT', 120, 10 * 60 * 1000);
// AI assistant: every message costs an LLM call (and possibly an embedding call).
// Keyed per account when signed in and per IP for guests (userKey falls back to
// the IP), so one guest cannot drain the budget of signed-in users.
export const assistantLimiter = actionLimiter('ASSISTANT_RATE_LIMIT', 30, 10 * 60 * 1000);
export const profileLimiter = actionLimiter('PROFILE_RATE_LIMIT', 20, 60 * 60 * 1000);

// Payment initiation/verification/refund and webhook ingress. Webhooks are
// server-to-server but still need an IP budget so a broken retry loop cannot
// overwhelm the API. Auth-flow mail endpoints are per-IP and deliberately
// tighter: they trigger an outbound email (or reveal enumeration timing).
export const paymentLimiter = actionLimiter('PAYMENT_RATE_LIMIT', 40, 10 * 60 * 1000);
export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: intEnv('WEBHOOK_RATE_LIMIT', 300),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});
export const emailFlowLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: intEnv('EMAIL_FLOW_RATE_LIMIT', 10),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});
export const verifyEmailLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: intEnv('VERIFY_EMAIL_RATE_LIMIT', 30),
  keyGenerator: ipKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: json429,
  message: TOO_MANY,
});
