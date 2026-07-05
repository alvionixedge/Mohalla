import { pool } from '../../db/pool.js';

const BIZ_COLUMNS = `
  b.id, b.owner_id, b.name, b.category, b.description, b.cover_url, b.phone, b.whatsapp,
  ST_Y(b.geo::geometry) AS lat, ST_X(b.geo::geometry) AS lng,
  b.address_text, b.locality, b.launched_at, b.is_verified, b.rating_avg, b.rating_count, b.created_at,
  (b.launched_at > now() - INTERVAL '30 days') AS is_new
`;

export async function insertBusiness({
  ownerId, name, category, description, coverUrl, phone, whatsapp, lat, lng, h3Res8, addressText, locality
}) {
  const { rows } = await pool.query(
    `INSERT INTO businesses (
       owner_id, name, category, description, cover_url, phone, whatsapp,
       geo, h3_res8, address_text, locality
     ) VALUES ($1,$2,$3,$4,$5,$6,$7, ST_SetSRID(ST_MakePoint($8,$9),4326)::geography, $10, $11, $12)
     RETURNING id`,
    [ownerId, name, category, description || null, coverUrl || null, phone || null, whatsapp || null,
      lng, lat, h3Res8, addressText || null, locality || null]
  );
  return rows[0].id;
}

export async function getBusiness(id) {
  const { rows } = await pool.query(`SELECT ${BIZ_COLUMNS} FROM businesses b WHERE b.id = $1`, [id]);
  return rows[0] || null;
}

export async function updateBusiness(id, ownerId, fields) {
  const allowed = ['name', 'category', 'description', 'cover_url', 'phone', 'whatsapp', 'address_text', 'locality'];
  const sets = [];
  const values = [];
  let i = 1;
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = $${i++}`);
      values.push(fields[key]);
    }
  }
  if (!sets.length) return getBusiness(id);
  values.push(id, ownerId);
  const { rows } = await pool.query(
    `UPDATE businesses SET ${sets.join(', ')} WHERE id = $${i++} AND owner_id = $${i} RETURNING id`,
    values
  );
  return rows[0] ? getBusiness(id) : null;
}

// Browse nearby businesses, optionally filtered to the "New to Area" tab
// (spec §2.3 — backed by the partial index that self-prunes after 30 days).
export async function browseBusinesses({ cells, lat, lng, radiusM, category, onlyNew, limit = 100 }) {
  const params = [cells, lng, lat, radiusM];
  let categoryClause = '';
  if (category) {
    params.push(category);
    categoryClause = `AND b.category = $${params.length}`;
  }
  const newClause = onlyNew ? `AND b.launched_at > (now() - INTERVAL '30 days')` : '';
  params.push(limit);

  const { rows } = await pool.query(
    `SELECT ${BIZ_COLUMNS}, ST_Distance(b.geo, ST_SetSRID(ST_MakePoint($2,$3),4326)::geography) AS distance_m
     FROM businesses b
     WHERE b.h3_res8 = ANY($1::bigint[])
       AND ST_DWithin(b.geo, ST_SetSRID(ST_MakePoint($2,$3),4326)::geography, $4)
       ${categoryClause}
       ${newClause}
     ORDER BY b.launched_at DESC
     LIMIT $${params.length}`,
    params
  );
  return rows;
}
