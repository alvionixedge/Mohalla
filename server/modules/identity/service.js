import { pool } from '../../db/pool.js';
import { requestOtp, verifyOtp } from '../../lib/otp.js';
import { verifyFirebaseIdToken } from '../../lib/firebaseVerify.js';
import { signAccessToken, newRefreshToken, hashRefreshToken } from '../../lib/jwt.js';
import { resolveCells } from '../../lib/h3.js';
import { badRequest, unauthorized } from '../../lib/errors.js';
import { assertLatLng } from '../../lib/validate.js';

const E164 = /^\+[1-9]\d{7,14}$/;

function assertPhone(phone) {
  if (!E164.test(phone)) throw badRequest('phone must be in E.164 format, e.g. +919876543210');
}

export async function sendOtp(phone) {
  assertPhone(phone);
  return requestOtp(phone);
}

async function findOrCreateUser(phone, displayName) {
  const existing = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  if (existing.rows[0]) {
    if (!existing.rows[0].phone_verified) {
      await pool.query('UPDATE users SET phone_verified = true, updated_at = now() WHERE id = $1', [existing.rows[0].id]);
    }
    return existing.rows[0];
  }
  const inserted = await pool.query(
    `INSERT INTO users (phone, phone_verified, display_name) VALUES ($1, true, $2) RETURNING *`,
    [phone, displayName || phone.slice(-4).padStart(phone.length, '•')]
  );
  return inserted.rows[0];
}

async function issueSession(user) {
  const accessToken = signAccessToken(user);
  const { raw, hash, expiresAt } = newRefreshToken();
  await pool.query(
    'INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [hash, user.id, expiresAt]
  );
  return {
    access_token: accessToken,
    refresh_token: raw,
    user: publicUser(user)
  };
}

export function publicUser(user) {
  return {
    id: user.id,
    phone: user.phone,
    display_name: user.display_name,
    avatar_url: user.avatar_url,
    bio: user.bio,
    preferred_lang: user.preferred_lang,
    status: user.status,
    created_at: user.created_at
  };
}

export async function verifyOtpAndLogin(phone, code, displayName) {
  assertPhone(phone);
  await verifyOtp(phone, code);
  const user = await findOrCreateUser(phone, displayName);
  return issueSession(user);
}

export async function loginWithFirebase(idToken, displayName) {
  const { phone } = await verifyFirebaseIdToken(idToken);
  const user = await findOrCreateUser(phone, displayName);
  return issueSession(user);
}

export async function refreshSession(rawToken) {
  if (!rawToken) throw badRequest('refresh_token is required');
  const hash = hashRefreshToken(rawToken);
  const { rows } = await pool.query(
    'SELECT * FROM refresh_tokens WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()',
    [hash]
  );
  if (!rows[0]) throw unauthorized('Refresh token is invalid, expired, or revoked');

  const userRes = await pool.query('SELECT * FROM users WHERE id = $1', [rows[0].user_id]);
  const user = userRes.rows[0];
  if (!user || user.status !== 'active') throw unauthorized('Account is not active');

  // Rotate: revoke the used refresh token, issue a fresh pair.
  await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1', [hash]);
  return issueSession(user);
}

export async function logout(rawToken) {
  if (!rawToken) return;
  const hash = hashRefreshToken(rawToken);
  await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1', [hash]);
}

export async function getProfile(userId) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
  if (!rows[0]) throw badRequest('User not found');
  return publicUser(rows[0]);
}

export async function updateProfile(userId, fields) {
  const allowed = ['display_name', 'avatar_url', 'bio', 'preferred_lang'];
  const sets = [];
  const values = [];
  let i = 1;
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = $${i++}`);
      values.push(fields[key]);
    }
  }
  if (!sets.length) throw badRequest('No updatable fields provided');
  values.push(userId);
  const { rows } = await pool.query(
    `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $${i} RETURNING *`,
    values
  );
  return publicUser(rows[0]);
}

export async function updateLocation(userId, { lat, lng, homeLat, homeLng, accuracyM }) {
  assertLatLng(lat, lng);
  if (homeLat != null && homeLng != null) assertLatLng(homeLat, homeLng, 'home_lat/home_lng must be finite numbers within valid range');

  const cells = resolveCells(lat, lng);
  const hasHome = homeLat != null && homeLng != null;

  await pool.query(
    `INSERT INTO user_locations (user_id, geo, h3_res8, h3_res9, home_geo, accuracy_m, updated_at)
     VALUES (
       $1, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, $4, $5,
       CASE WHEN $6 THEN ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography ELSE NULL END,
       $9, now()
     )
     ON CONFLICT (user_id) DO UPDATE SET
       geo = EXCLUDED.geo, h3_res8 = EXCLUDED.h3_res8, h3_res9 = EXCLUDED.h3_res9,
       home_geo = COALESCE(EXCLUDED.home_geo, user_locations.home_geo),
       accuracy_m = EXCLUDED.accuracy_m, updated_at = now()`,
    [userId, lng, lat, cells.h3_res8, cells.h3_res9, hasHome, homeLng ?? null, homeLat ?? null, accuracyM ?? null]
  );

  return { h3_res8: cells.h3_res8, h3_res9: cells.h3_res9 };
}
