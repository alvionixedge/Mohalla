import { pool, withUserContext } from '../../db/pool.js';

const POST_COLUMNS = `
  p.id, p.author_id, p.type, p.body, p.body_lang, p.media_urls,
  ST_Y(p.geo::geometry) AS lat, ST_X(p.geo::geometry) AS lng,
  p.visibility, p.radius_m, p.society_id, p.activity_at, p.expires_at,
  p.like_count, p.comment_count, p.created_at,
  u.display_name AS author_name, u.avatar_url AS author_avatar
`;

export async function insertPost(client, {
  authorId, type, body, bodyLang, mediaUrls, lng, lat, h3Res8, h3Res9,
  visibility, radiusM, societyId, activityAt, expiresAt
}) {
  const { rows } = await client.query(
    `INSERT INTO posts (
       author_id, type, body, body_lang, media_urls, geo, h3_res8, h3_res9,
       visibility, radius_m, society_id, activity_at, expires_at
     ) VALUES (
       $1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography, $8, $9,
       $10, $11, $12, $13, $14
     ) RETURNING id, created_at`,
    [authorId, type, body, bodyLang, JSON.stringify(mediaUrls || []), lng, lat, h3Res8, h3Res9,
      visibility, radiusM, societyId || null, activityAt || null, expiresAt || null]
  );
  return rows[0];
}

// Candidate retrieval per spec §3.1 step 1: H3 pre-filter (cheap index scan)
// narrowed by an exact ST_DWithin distance filter. RLS (see migrations/0002)
// additionally guarantees society-only rows never leak to non-members even
// if this query were ever reused without the visibility clause below.
export async function candidatePublicPosts(userId, { cells, lat, lng, radiusM, cursor, limit = 50 }) {
  return withUserContext(userId, async (client) => {
    const params = [cells, lng, lat, radiusM];
    let cursorClause = '';
    if (cursor) {
      params.push(cursor.createdAt, cursor.id);
      cursorClause = `AND (p.created_at, p.id) < ($5, $6)`;
    }
    params.push(limit);

    const { rows } = await client.query(
      `SELECT ${POST_COLUMNS}, ST_Distance(p.geo, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) AS distance_m
       FROM posts p
       JOIN users u ON u.id = p.author_id
       WHERE p.h3_res8 = ANY($1::bigint[])
         AND p.visibility = 'public_radius'
         AND (p.expires_at IS NULL OR p.expires_at > now())
         AND ST_DWithin(p.geo, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, $4)
         ${cursorClause}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $${params.length}`,
      params
    );
    return rows;
  });
}

export async function societyFeed(userId, societyId, { cursor, limit = 50 }) {
  return withUserContext(userId, async (client) => {
    const params = [societyId];
    let cursorClause = '';
    if (cursor) {
      params.push(cursor.createdAt, cursor.id);
      cursorClause = `AND (p.created_at, p.id) < ($2, $3)`;
    }
    params.push(limit);
    const { rows } = await client.query(
      `SELECT ${POST_COLUMNS}, NULL::float AS distance_m
       FROM posts p
       JOIN users u ON u.id = p.author_id
       WHERE p.society_id = $1 AND p.visibility = 'society_only'
         ${cursorClause}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $${params.length}`,
      params
    );
    return rows;
  });
}

export async function getPost(userId, postId) {
  return withUserContext(userId, async (client) => {
    const { rows } = await client.query(
      `SELECT ${POST_COLUMNS}, NULL::float AS distance_m FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = $1`,
      [postId]
    );
    return rows[0] || null;
  });
}

export async function deletePost(userId, postId) {
  return withUserContext(userId, async (client) => {
    const { rowCount } = await client.query('DELETE FROM posts WHERE id = $1 AND author_id = $2', [postId, userId]);
    return rowCount > 0;
  });
}

export async function likePost(userId, postId) {
  const { rowCount } = await pool.query(
    'INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [postId, userId]
  );
  if (rowCount > 0) {
    await pool.query('UPDATE posts SET like_count = like_count + 1 WHERE id = $1', [postId]);
  }
  return rowCount > 0;
}

export async function unlikePost(userId, postId) {
  const { rowCount } = await pool.query('DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2', [postId, userId]);
  if (rowCount > 0) {
    await pool.query('UPDATE posts SET like_count = GREATEST(0, like_count - 1) WHERE id = $1', [postId]);
  }
  return rowCount > 0;
}

export async function addComment(userId, postId, body) {
  const { rows } = await pool.query(
    'INSERT INTO post_comments (post_id, author_id, body) VALUES ($1, $2, $3) RETURNING id, created_at',
    [postId, userId, body]
  );
  await pool.query('UPDATE posts SET comment_count = comment_count + 1 WHERE id = $1', [postId]);
  return rows[0];
}

export async function listComments(postId, { limit = 50 } = {}) {
  const { rows } = await pool.query(
    `SELECT c.id, c.body, c.created_at, c.author_id, u.display_name AS author_name, u.avatar_url AS author_avatar
     FROM post_comments c JOIN users u ON u.id = c.author_id
     WHERE c.post_id = $1 ORDER BY c.created_at ASC LIMIT $2`,
    [postId, limit]
  );
  return rows;
}

export async function userSocietyIds(userId) {
  if (!userId) return new Set();
  const { rows } = await pool.query(
    `SELECT society_id FROM society_members WHERE user_id = $1 AND status = 'approved'`,
    [userId]
  );
  return new Set(rows.map((r) => r.society_id));
}
