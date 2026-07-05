import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { config } from '../config.js';

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, phone: user.phone, lang: user.preferred_lang },
    config.jwt.secret,
    { expiresIn: config.jwt.accessTtlSec }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.secret);
}

export function newRefreshToken() {
  const raw = crypto.randomBytes(48).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const expiresAt = new Date(Date.now() + config.jwt.refreshTtlSec * 1000);
  return { raw, hash, expiresAt };
}

export function hashRefreshToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}
