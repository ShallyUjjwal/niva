import jwt from 'jsonwebtoken';

// Wraps an async route handler so a rejected promise reaches Express's
// error handler with a clean JSON response, instead of an unhandled
// rejection crashing the process.
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header.' });
  }
  const token = header.slice(7);
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

// Optional auth: attaches req.user if a valid token is present, but
// doesn't reject the request if it's missing. Useful for endpoints
// that behave slightly differently for logged-in vs anonymous users.
export function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      req.user = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    } catch (err) {
      // ignore invalid token — treat as anonymous
    }
  }
  next();
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) {
      return res.status(403).json({ error: `This action requires the "${role}" role.` });
    }
    next();
  };
}
