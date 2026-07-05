import { pool } from '../../db/pool.js';

export async function insertSociety({ name, lat, lng, fenceGeoJson, fenceRadiusM, locality, createdBy }) {
  const { rows } = await pool.query(
    `INSERT INTO societies (name, geo_center, geo_fence, fence_radius_m, locality, created_by)
     VALUES (
       $1, ST_SetSRID(ST_MakePoint($2,$3),4326)::geography,
       CASE WHEN $4::text IS NOT NULL THEN ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)::geography ELSE NULL END,
       $5, $6, $7
     )
     RETURNING id`,
    [name, lng, lat, fenceGeoJson ? JSON.stringify(fenceGeoJson) : null, fenceRadiusM, locality || null, createdBy]
  );
  const societyId = rows[0].id;
  await pool.query(
    `INSERT INTO society_members (society_id, user_id, role, status, verified_via)
     VALUES ($1, $2, 'admin', 'approved', 'admin_invite')`,
    [societyId, createdBy]
  );
  return societyId;
}

export async function getSociety(id) {
  const { rows } = await pool.query(
    `SELECT id, name, locality, fence_radius_m, created_by, created_at,
            ST_Y(geo_center::geometry) AS lat, ST_X(geo_center::geometry) AS lng,
            geo_fence IS NOT NULL AS has_fence
     FROM societies WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function nearbySocieties({ lat, lng, radiusM = 5000, limit = 50 }) {
  const { rows } = await pool.query(
    `SELECT id, name, locality, fence_radius_m,
            ST_Y(geo_center::geometry) AS lat, ST_X(geo_center::geometry) AS lng,
            ST_Distance(geo_center, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography) AS distance_m
     FROM societies
     WHERE ST_DWithin(geo_center, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, $3)
     ORDER BY distance_m ASC LIMIT $4`,
    [lat, lng, radiusM, limit]
  );
  return rows;
}

export async function isInsideFence(societyId, lat, lng) {
  const { rows } = await pool.query(
    `SELECT
       CASE WHEN geo_fence IS NOT NULL
         THEN ST_Contains(geo_fence::geometry, ST_SetSRID(ST_MakePoint($2,$1),4326))
         ELSE ST_DWithin(geo_center, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, fence_radius_m)
       END AS inside
     FROM societies WHERE id = $3`,
    [lat, lng, societyId]
  );
  return rows[0]?.inside === true;
}

export async function mySocieties(userId) {
  const { rows } = await pool.query(
    `SELECT s.id, s.name, s.locality, sm.role, sm.status
     FROM society_members sm JOIN societies s ON s.id = sm.society_id
     WHERE sm.user_id = $1 AND sm.status = 'approved'
     ORDER BY s.name ASC`,
    [userId]
  );
  return rows;
}

export async function getMembership(societyId, userId) {
  const { rows } = await pool.query(
    'SELECT * FROM society_members WHERE society_id = $1 AND user_id = $2',
    [societyId, userId]
  );
  return rows[0] || null;
}

export async function upsertMembershipRequest(societyId, userId, { status, verifiedVia, flatNumber }) {
  const { rows } = await pool.query(
    `INSERT INTO society_members (society_id, user_id, role, status, verified_via, flat_number)
     VALUES ($1, $2, 'resident', $3, $4, $5)
     ON CONFLICT (society_id, user_id) DO UPDATE SET
       status = EXCLUDED.status, verified_via = EXCLUDED.verified_via,
       flat_number = COALESCE(EXCLUDED.flat_number, society_members.flat_number)
     RETURNING *`,
    [societyId, userId, status, verifiedVia, flatNumber || null]
  );
  return rows[0];
}

// Authorization (committee/admin role check) is enforced by the service layer
// before this is called — see requireCommitteeRole in society/service.js.
export async function reviewMembership(societyId, userId, decision) {
  const { rows } = await pool.query(
    `UPDATE society_members SET status = $3 WHERE society_id = $1 AND user_id = $2 RETURNING *`,
    [societyId, userId, decision]
  );
  return rows[0] || null;
}

export async function listMembers(societyId, status) {
  const { rows } = await pool.query(
    `SELECT sm.*, u.display_name, u.avatar_url, u.phone
     FROM society_members sm JOIN users u ON u.id = sm.user_id
     WHERE sm.society_id = $1 ${status ? 'AND sm.status = $2' : ''}
     ORDER BY sm.joined_at DESC`,
    status ? [societyId, status] : [societyId]
  );
  return rows;
}

export async function createInvite({ societyId, issuedBy, tokenHash, maxUses, expiresAt }) {
  await pool.query(
    `INSERT INTO society_invites (token_hash, society_id, issued_by, max_uses, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [tokenHash, societyId, issuedBy, maxUses, expiresAt]
  );
}

// Atomically validates and redeems an invite token in one statement, so
// concurrent redemptions can never exceed max_uses (spec §3.2 Method C).
export async function redeemInvite(tokenHash) {
  const { rows } = await pool.query(
    `UPDATE society_invites
     SET used_count = used_count + 1
     WHERE token_hash = $1 AND used_count < max_uses AND expires_at > now()
     RETURNING society_id`,
    [tokenHash]
  );
  return rows[0]?.society_id || null;
}

export async function insertVerificationDoc({ societyId, userId, docKey, ocrResult }) {
  const { rows } = await pool.query(
    `INSERT INTO society_verification_docs (society_id, user_id, doc_url, ocr_result)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [societyId, userId, docKey, ocrResult ? JSON.stringify(ocrResult) : null]
  );
  return rows[0].id;
}

export async function listVerificationDocs(societyId, status = 'pending') {
  const { rows } = await pool.query(
    `SELECT d.*, u.display_name, u.phone
     FROM society_verification_docs d JOIN users u ON u.id = d.user_id
     WHERE d.society_id = $1 AND d.review_status = $2
     ORDER BY d.created_at ASC`,
    [societyId, status]
  );
  return rows;
}

export async function reviewDocument(docId, reviewerId, decision) {
  const { rows } = await pool.query(
    `UPDATE society_verification_docs SET review_status = $2, reviewed_by = $3
     WHERE id = $1 RETURNING *`,
    [docId, decision, reviewerId]
  );
  return rows[0] || null;
}
