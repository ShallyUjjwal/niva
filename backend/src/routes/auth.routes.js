import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { ah, requireAuth } from '../middleware/auth.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const JWT_OPTS = process.env.JWT_EXPIRES_IN ? { expiresIn: process.env.JWT_EXPIRES_IN } : undefined;

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    JWT_OPTS
  );
}

function publicUser(u) {
  return { id: u.id, email: u.email, role: u.role, fullName: u.full_name, phone: u.phone, avatarUrl: u.avatar_url };
}

// -------------------------------------------------------------------------
// POST /api/auth/signup — customers (and the very first admin, see below)
// -------------------------------------------------------------------------
router.post('/signup', ah(async (req, res) => {
  const b = req.body || {};
  if (!b.email || !EMAIL_RE.test(b.email)) {
    return res.status(400).json({ error: 'A valid email is required.' });
  }
  if (!b.password || String(b.password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const { rows: existing } = await pool.query('select id from users where email = $1', [b.email.toLowerCase()]);
  if (existing.length) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  // The first account ever created becomes the platform admin — this is how
  // you get an admin without any manual database step.
  const { rows: userCount } = await pool.query('select count(*)::int as n from users');
  const role = userCount[0].n === 0 ? 'admin' : (b.role === 'admin' ? 'customer' : 'customer');

  const passwordHash = await bcrypt.hash(b.password, 10);
  const { rows } = await pool.query(
    `insert into users (email, password_hash, role, full_name, phone)
     values ($1, $2, $3, $4, $5) returning *`,
    [b.email.toLowerCase(), passwordHash, role, b.fullName || null, b.phone || null]
  );

  res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
}));

// -------------------------------------------------------------------------
// POST /api/auth/login
// -------------------------------------------------------------------------
router.post('/login', ah(async (req, res) => {
  const b = req.body || {};
  if (!b.email || !b.password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const { rows } = await pool.query('select * from users where email = $1', [b.email.toLowerCase()]);
  const user = rows[0];
  const ok = user && (await bcrypt.compare(b.password, user.password_hash));
  if (!ok) {
    return res.status(401).json({ error: 'Invalid email or password.' });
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
router.patch('/me', requireAuth, ah(async (req, res) => {
  const b = req.body || {};

  if (b.password !== undefined) {
    if (typeof b.password !== 'string' || b.password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const passwordHash = await bcrypt.hash(b.password, 10);
    await pool.query('update users set password_hash = $1 where id = $2', [passwordHash, req.user.sub]);
  }

  const sets = [];
  const params = [];
  const bind = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };

  if (b.fullName !== undefined) bind('full_name', String(b.fullName).trim() || null);
  if (b.phone !== undefined) bind('phone', String(b.phone).trim() || null);
  if (b.avatarUrl !== undefined) bind('avatar_url', b.avatarUrl || null);

  if (sets.length) {
    params.push(req.user.sub);
    const { rows } = await pool.query(
      `update users set ${sets.join(', ')} where id = $${params.length} returning *`,
      params
    );
    return res.json(publicUser(rows[0]));
  }

  const { rows } = await pool.query('select * from users where id = $1', [req.user.sub]);
  res.json(publicUser(rows[0]));
}));

export default router;
