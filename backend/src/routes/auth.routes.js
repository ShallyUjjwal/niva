import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';
import {
  loginLimiter, signupLimiter, profileLimiter, emailFlowLimiter, verifyEmailLimiter,
} from '../middleware/rateLimit.js';
import {
  consumeEmailToken, invalidateUserTokens, issueEmailToken,
  sendPasswordChangedEmail, sendPasswordResetEmail, sendVerificationEmail,
} from '../services/email.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_LENGTH = 128;

// Compared against when the email is unknown, so a missing account and a
// wrong password take the same bcrypt time (no account-enumeration oracle).
const DUMMY_HASH = bcrypt.hashSync('niva-timing-equalizer-not-a-password', 10);

// Request bodies are JSON and can carry any type. Touching a non-string with
// .toLowerCase() (or handing it to bcrypt) threw and surfaced as a generic
// 500, so a malformed client looked like a server fault. Every auth entry
// point normalises through these two helpers and rejects bad types with 400.
const normalizeEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const cleanString = (v) => (typeof v === 'string' ? v.trim() : '');
// Every token carries an expiry. JWT_EXPIRES_IN overrides it; without the
// variable (the shipped dev .env has none) we still default to 7d instead of
// minting tokens that never expire. jwt.verify() rejects expired tokens as
// 401 and the client then drops the stale session (see setOnAuthLost).
//
// The algorithm is pinned on BOTH sides: verify() already passes
// `algorithms: ['HS256']`, and signing now states the same algorithm
// explicitly instead of relying on the library default — so a future jsonwebtoken
// upgrade (or an attacker-supplied `alg` header) cannot quietly change the
// signing family. `none` is impossible: a seeded secret is always required.
const JWT_OPTS = { expiresIn: process.env.JWT_EXPIRES_IN || '7d', algorithm: 'HS256' };

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      // Revocation generation. requireAuth compares this with the CURRENT
      // users.token_version; incrementing that column invalidates every
      // token issued before the change. Tokens minted before migration 0014
      // have no `tv` and are treated as version 0.
      tv: Number(user.token_version) || 0,
    },
    process.env.JWT_SECRET,
    JWT_OPTS
  );
}

function publicUser(u) {
  return {
    id: u.id, email: u.email, role: u.role, fullName: u.full_name, phone: u.phone,
    avatarUrl: u.avatar_url,
    emailVerified: Boolean(u.email_verified_at),
    emailVerificationRequired: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  };
}

// -------------------------------------------------------------------------
// POST /api/auth/signup — PUBLIC REGISTRATION. Always creates a customer.
//
// This route previously promoted the FIRST registrant to admin — anyone who
// reached a fresh database (new environment, emptied table) could take over
// the platform. That bootstrap path is gone:
//   • role is hard-coded to 'customer'; any `role` field in the body is
//     ignored, so no public endpoint can mint an admin or vendor here.
//   • Vendor onboarding still works: POST /api/vendors promotes the caller
//     to 'vendor' behind its own approval workflow.
//   • Admin accounts are provisioned ONLY via the operator script
//     `node backend/scripts/create-admin.mjs <email>` (see backend/README.md).
// -------------------------------------------------------------------------
router.post('/signup', signupLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const email = normalizeEmail(b.email);
  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'A valid email is required.' });
  }
  if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must be 8–${MAX_PASSWORD_LENGTH} characters.` });
  }
  for (const k of ['fullName', 'phone']) {
    if (b[k] !== undefined && b[k] !== null && typeof b[k] !== 'string') {
      return res.status(400).json({ error: `${k} must be a string.` });
    }
  }

  const { rows: existing } = await pool.query('select id from users where email = $1', [email]);
  if (existing.length) {
    return res.status(409).json({
      field: 'email',
      error: 'An account with this email address already exists. Please log in or use another email.',
    });
  }

  const passwordHash = await bcrypt.hash(b.password, 10);
  let user;
  let verification;
  // A concurrent signup can win the race between the email pre-check above
  // and this INSERT, and the phone column is unique too. Both are mapped to a
  // friendly, field-scoped message instead of leaking the constraint name.
  let duplicate = null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `insert into users (email, password_hash, role, full_name, phone)
       values ($1, $2, 'customer', $3, $4) returning *`,
      [email, passwordHash, cleanString(b.fullName) || null, cleanString(b.phone) || null]
    );
    user = rows[0];
    // Issue the verification token in the same transaction as the account, so
    // a committed account always has a usable verification path.
    verification = await issueEmailToken({ userId: user.id, purpose: 'verify_email', client });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505' && err.constraint === 'users_phone_key') {
      duplicate = {
        field: 'phone',
        error: 'An account with this phone number already exists. Please use another number or log in.',
      };
    } else if (err.code === '23505' && err.constraint === 'users_email_key') {
      duplicate = {
        field: 'email',
        error: 'An account with this email address already exists. Please log in or use another email.',
      };
    } else {
      throw err;
    }
  } finally {
    client.release();
  }
  if (duplicate) return res.status(409).json(duplicate);

  // Email delivery is best-effort: a provider outage must not roll back a
  // successfully created account. The response never includes the token.
  await sendVerificationEmail({
    to: user.email, name: user.full_name, rawToken: verification.raw,
  }).catch(() => ({ sent: false }));

  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

// -------------------------------------------------------------------------
// POST /api/auth/login — throttled per (IP + email), failed attempts only
// -------------------------------------------------------------------------
router.post('/login', loginLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const email = normalizeEmail(b.email);
  const password = typeof b.password === 'string' ? b.password : '';
  if (!email || !EMAIL_RE.test(email) || !password) {
    return res.status(400).json({ error: 'A valid email and password are required.' });
  }

  const { rows } = await pool.query('select * from users where email = $1', [email]);
  const user = rows[0];
  // Always run bcrypt — an early return for an unknown email would leak
  // account existence through response timing.
  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !user.email_verified_at) {
    return res.status(403).json({
      error: 'Please verify your email before signing in. You can request a new verification link.',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  res.json({ token: signToken(user), user: publicUser(user) });
}));

// -------------------------------------------------------------------------
// GET /api/auth/me — current user (used to restore sessions)
// -------------------------------------------------------------------------
router.get('/me', requireAuth, ah(async (req, res) => {
  const { rows } = await pool.query('select * from users where id = $1', [req.user.sub]);
  if (!rows[0]) return res.status(404).json({ error: 'User not found.' });
  res.json(publicUser(rows[0]));
}));

// -------------------------------------------------------------------------
// PATCH /api/auth/me — update own profile (name, phone, password)
// -------------------------------------------------------------------------
// -------------------------------------------------------------------------
// POST /api/auth/verify-email — consume a single-use verification token.
// -------------------------------------------------------------------------
router.post('/verify-email', verifyEmailLimiter, ah(async (req, res) => {
  const raw = typeof req.body?.token === 'string' ? req.body.token : '';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const token = await consumeEmailToken(client, { raw, purpose: 'verify_email' });
    if (!token || token.reason) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
    }
    const { rows } = await client.query(
      `update users set email_verified_at = coalesce(email_verified_at, now())
        where id = $1 returning id, email, role, full_name, phone, avatar_url, email_verified_at`,
      [token.user_id],
    );
    await client.query('COMMIT');
    if (!rows[0]) return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
    res.json({ ok: true, user: publicUser(rows[0]) });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

// -------------------------------------------------------------------------
// POST /api/auth/resend-verification — authenticated, rate-limited and always
// returns the same response for unverified and already-verified accounts.
// -------------------------------------------------------------------------
router.post('/resend-verification', requireAuth, emailFlowLimiter, ah(async (req, res) => {
  const { rows } = await pool.query('select * from users where id = $1', [req.user.sub]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: 'Invalid or expired token.' });
  if (!user.email_verified_at) {
    const token = await issueEmailToken({ userId: user.id, purpose: 'verify_email' });
    await sendVerificationEmail({ to: user.email, name: user.full_name, rawToken: token.raw })
      .catch(() => ({ sent: false }));
  }
  res.status(202).json({ ok: true, message: 'If this account needs verification, a new link has been sent.' });
}));

// -------------------------------------------------------------------------
// POST /api/auth/forgot-password — non-enumerating. The same 202 is returned
// whether or not the address exists, and whether or not email is configured.
// -------------------------------------------------------------------------
router.post('/forgot-password', emailFlowLimiter, ah(async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (email && EMAIL_RE.test(email)) {
    const { rows } = await pool.query('select id, email, full_name from users where email = $1', [email]);
    const user = rows[0];
    if (user) {
      const token = await issueEmailToken({ userId: user.id, purpose: 'reset_password' });
      await sendPasswordResetEmail({ to: user.email, name: user.full_name, rawToken: token.raw })
        .catch(() => ({ sent: false }));
    }
  }
  // Same status and body for unknown/invalid addresses: this endpoint must
  // never become an account-existence oracle.
  res.status(202).json({ ok: true, message: 'If an account exists for that email, a reset link has been sent.' });
}));

// -------------------------------------------------------------------------
// POST /api/auth/reset-password — single-use token, revokes every old session
// and invalidates all outstanding verification/reset tokens.
// -------------------------------------------------------------------------
router.post('/reset-password', emailFlowLimiter, ah(async (req, res) => {
  const raw = typeof req.body?.token === 'string' ? req.body.token : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must be 8–${MAX_PASSWORD_LENGTH} characters.` });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  let user;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const token = await consumeEmailToken(client, { raw, purpose: 'reset_password' });
    if (!token || token.reason) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }
    const { rows } = await client.query(
      `update users
          set password_hash = $1, token_version = token_version + 1,
              email_verified_at = coalesce(email_verified_at, now())
        where id = $2 returning id, email, full_name`,
      [passwordHash, token.user_id],
    );
    user = rows[0];
    if (!user) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }
    // A reset is a credential reset: kill every other outstanding token too.
    await invalidateUserTokens(client, user.id);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await sendPasswordChangedEmail({ to: user.email, name: user.full_name }).catch(() => ({ sent: false }));
  res.json({ ok: true, message: 'Password updated. Sign in with your new password.' });
}));

// -------------------------------------------------------------------------
// POST /api/auth/logout-all — revoke every token issued for this account.
//
// Logout in the SPA only deletes the browser copy; this is the server-side
// kill switch. The token used for this request is revoked as well.
// -------------------------------------------------------------------------
router.post('/logout-all', requireAuth, profileLimiter, ah(async (req, res) => {
  await pool.query(
    'update users set token_version = token_version + 1 where id = $1',
    [req.user.sub]
  );
  res.json({ ok: true, message: 'All sessions have been signed out.' });
}));

// -------------------------------------------------------------------------
// PATCH /api/auth/me — update own profile (name, phone, password)
// -------------------------------------------------------------------------
router.patch('/me', requireAuth, profileLimiter, ah(async (req, res) => {
  const b = req.body || {};

  // Validate the whole payload before writing: the password used to be
  // written first, so a later 400 on another field still changed the
  // password. A rejected update must leave the profile untouched.
  if (b.password !== undefined && (
    typeof b.password !== 'string' || b.password.length < 8 || b.password.length > MAX_PASSWORD_LENGTH
  )) {
    return res.status(400).json({ error: `Password must be 8–${MAX_PASSWORD_LENGTH} characters.` });
  }
  for (const k of ['fullName', 'phone', 'avatarUrl']) {
    if (b[k] !== undefined && b[k] !== null && typeof b[k] !== 'string') {
      return res.status(400).json({ error: `${k} must be a string.` });
    }
  }

  // Hash outside the transaction: CPU work must not hold a connection or a
  // row lock. The write itself is transactional so a password change and a
  // profile change succeed or fail together — a duplicate phone must not
  // return 409 while silently changing the password underneath the user.
  const passwordHash = typeof b.password === 'string' ? await bcrypt.hash(b.password, 10) : null;

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };

  if (b.fullName !== undefined) bind('full_name', cleanString(b.fullName) || null);
  if (b.phone !== undefined) bind('phone', cleanString(b.phone) || null);
  if (b.avatarUrl !== undefined) bind('avatar_url', cleanString(b.avatarUrl) || null);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let rows;
    if (passwordHash) {
      // A password change revokes every existing token, including the one
      // that made this request. The response carries a replacement token so
      // the current browser stays signed in while all other sessions die.
      const changed = await client.query(
        'update users set password_hash = $1, token_version = token_version + 1 where id = $2 returning *',
        [passwordHash, req.user.sub]
      );
      rows = changed.rows;
    }

    if (sets.length) {
      params.push(req.user.sub);
      const updated = await client.query(
        `update users set ${sets.join(', ')} where id = $${params.length} returning *`,
        params
      );
      rows = updated.rows;
    } else {
      const current = await client.query('select * from users where id = $1', [req.user.sub]);
      rows = current.rows;
    }

    await client.query('COMMIT');
    if (passwordHash) {
      await invalidateUserTokens(pool, req.user.sub).catch(() => {});
      await sendPasswordChangedEmail({ to: rows[0].email, name: rows[0].full_name }).catch(() => ({ sent: false }));
    }
    return res.json({
      ...publicUser(rows[0]),
      ...(passwordHash ? { token: signToken(rows[0]) } : {}),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

export default router;
