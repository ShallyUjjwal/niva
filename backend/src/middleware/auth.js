import jwt from 'jsonwebtoken';
import { pool } from '../db.js';

// Wraps an async route handler so a rejected promise reaches Express's
// error handler with a clean JSON response, instead of an unhandled
// rejection crashing the process.
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// maxAge is enforced in addition to the token's own exp claim: tokens minted
// before expiry was added carry no exp at all, and without this they would be
// accepted forever. All tokens carry iat, so maxAge closes that gap.
const MAX_TOKEN_AGE = process.env.JWT_EXPIRES_IN || '7d';

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header.' });
  }
  let payload;
  try {
    payload = jwt.verify(header.slice(7), process.env.JWT_SECRET, {
      maxAge: MAX_TOKEN_AGE,
      algorithms: ['HS256'],
    });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }

  // The token carries the role it was minted with. Reading the CURRENT role
  // from the database on every authenticated request means a demoted admin or
  // vendor loses privileged access immediately instead of keeping it for the
  // rest of the token's lifetime. It also rejects tokens for deleted users.
  try {
    const { rows } = await pool.query(
      'select role, token_version from users where id = $1',
      [payload.sub]
    );
    if (!rows[0]) {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }
    // Server-side revocation: a token minted before a logout-all or password
    // change carries an older `tv` and is rejected here. Missing `tv` means a
    // pre-0014 token and is version 0, matching the column default.
    if ((Number(payload.tv) || 0) !== Number(rows[0].token_version || 0)) {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }
    req.user = { ...payload, role: rows[0].role };
    next();
  } catch (err) {
    next(err);
  }
}

// Optional auth: attaches req.user if a valid token is present, but
// doesn't reject the request if it's missing. Useful for endpoints
// that behave slightly differently for logged-in vs anonymous users.
export function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();

  let payload;
  try {
    payload = jwt.verify(header.slice(7), process.env.JWT_SECRET, {
      maxAge: MAX_TOKEN_AGE,
      algorithms: ['HS256'],
    });
  } catch (err) {
    return next(); // invalid or expired token — treat as anonymous
  }

  // Batch I2c: the role is re-read from the database exactly as requireAuth
  // does. Previously this path trusted the role baked into the token, so a
  // demoted vendor or admin kept the old role on every endpoint that used
  // optional auth. A deleted user is now anonymous instead of authenticated.
  pool.query('select role, token_version from users where id = $1', [payload.sub])
    .then(({ rows }) => {
      const current = rows[0];
      const versionMatches = current
        && (Number(payload.tv) || 0) === Number(current.token_version || 0);
      if (versionMatches) req.user = { ...payload, role: current.role };
      next();
    })
    .catch(next);
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) {
      return res.status(403).json({ error: `This action requires the "${role}" role.` });
    }
    next();
  };
}
