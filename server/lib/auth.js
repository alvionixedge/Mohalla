import { verifyAccessToken } from './jwt.js';
import { unauthorized } from './errors.js';

// Attaches req.user from a verified Bearer JWT. Required on any route behind auth.
export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(unauthorized('Missing bearer token'));
  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, phone: payload.phone, preferred_lang: payload.lang };
    next();
  } catch {
    next(unauthorized('Invalid or expired token'));
  }
}

// Attaches req.user if a valid token is present, but never rejects. Used on
// public-radius endpoints where auth only affects personalization (e.g. affinity score).
export function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      const payload = verifyAccessToken(token);
      req.user = { id: payload.sub, phone: payload.phone, preferred_lang: payload.lang };
    } catch {
      // ignore invalid token on optional-auth routes
    }
  }
  next();
}
