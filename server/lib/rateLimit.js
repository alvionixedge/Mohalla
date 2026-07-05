import { getRedis } from './redis.js';
import { tooMany } from './errors.js';

const redis = getRedis();

// Fixed-window Redis rate limiter keyed by an arbitrary bucket (ip, phone, user id).
export function rateLimit({ bucket, max, windowSec }) {
  return async (req, _res, next) => {
    const key = `rl:${bucket}:${req.ip}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSec);
    if (count > max) return next(tooMany(`Rate limit exceeded (${max} per ${windowSec}s)`));
    next();
  };
}
