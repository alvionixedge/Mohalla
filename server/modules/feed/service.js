import { pool } from '../../db/pool.js';
import { getRedis } from '../../lib/redis.js';
import { resolveCells, candidateCellsBigInt } from '../../lib/h3.js';
import { rankPosts } from '../../lib/ranking.js';
import { config } from '../../config.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { assertLatLng } from '../../lib/validate.js';
import { notifyForPost } from '../notifications/service.js';
import * as repo from './repo.js';

const redis = getRedis();
const POST_TYPES = new Set(['update', 'alert', 'activity_partner', 'recommendation', 'lost_found']);

function encodeCursor(row) {
  if (!row) return null;
  return Buffer.from(JSON.stringify({ createdAt: row.created_at, id: row.id })).toString('base64url');
}
function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw badRequest('Invalid cursor');
  }
}

function radiusBucket(radiusM) {
  // Coarse buckets so nearby radius choices share a cache entry (spec §3.1 cache key).
  if (radiusM <= 1500) return '1k';
  if (radiusM <= 3500) return '3k';
  if (radiusM <= 6000) return '5k';
  return '10k';
}

function serialize(row) {
  return {
    id: row.id,
    type: row.type,
    author: { id: row.author_id, display_name: row.author_name, avatar_url: row.author_avatar },
    body: row.body,
    body_lang: row.body_lang,
    media_urls: row.media_urls,
    distance_m: row.distance_m != null ? Math.round(row.distance_m) : null,
    activity_at: row.activity_at,
    like_count: row.like_count,
    comment_count: row.comment_count,
    created_at: row.created_at,
    score: row.score
  };
}

export async function getFeed(userId, { lat, lng, radiusM, cursorRaw, lang }) {
  assertLatLng(lat, lng);
  const radius = radiusM || config.geo.defaultRadiusM;
  const cursor = decodeCursor(cursorRaw);
  const { cell, k, cells } = candidateCellsBigInt(lat, lng, radius);

  // Read-through cache only applies to the first (uncursored) page of hot cells —
  // deep pagination always hits Postgres directly (spec §3.1 step 3).
  const cacheKey = `feed:v1:${cell}:${radiusBucket(radius)}:${lang || 'en'}`;
  if (!cursor) {
    const cached = await redis.get(cacheKey);
    if (cached) {
      await redis.zincrby('feed:hot_cells', 1, cell);
      return JSON.parse(cached);
    }
  }

  const rows = await repo.candidatePublicPosts(userId, { cells, lat, lng, radiusM: radius, cursor, limit: 200 });
  const societyIds = await repo.userSocietyIds(userId);
  const ranked = rankPosts(rows, { userGeo: { lat, lng }, radiusM: radius, viewerId: userId, viewerSocietyIds: societyIds });
  const page = ranked.slice(0, 50);

  const result = {
    items: page.map(serialize),
    next_cursor: page.length === 50 ? encodeCursor(rows[Math.min(49, rows.length - 1)]) : null,
    cell,
    k_ring: k,
    candidate_cells: cells.length
  };

  if (!cursor) {
    await redis.set(cacheKey, JSON.stringify(result), 'EX', config.feed.cacheTtlSec);
    await redis.zincrby('feed:hot_cells', 1, cell);
  }
  return result;
}

// Used by the pre-warm job (server/jobs/prewarm.js) to refresh a hot cell's
// cache entry before its TTL expires, so real users almost never hit a cold
// cache in dense areas (spec §4.1). Runs anonymously — the cached page is
// necessarily un-personalized since it's shared across everyone in the cell.
export async function refreshCellCache(cell, lat, lng, radiusM, lang) {
  const { k, cells } = candidateCellsBigInt(lat, lng, radiusM);
  const rows = await repo.candidatePublicPosts(null, { cells, lat, lng, radiusM, cursor: null, limit: 200 });
  const ranked = rankPosts(rows, { userGeo: { lat, lng }, radiusM, viewerId: null, viewerSocietyIds: new Set() });
  const page = ranked.slice(0, 50);
  const result = {
    items: page.map(serialize),
    next_cursor: page.length === 50 ? encodeCursor(rows[Math.min(49, rows.length - 1)]) : null,
    cell, k_ring: k, candidate_cells: cells.length
  };
  const cacheKey = `feed:v1:${cell}:${radiusBucket(radiusM)}:${lang || 'en'}`;
  await redis.set(cacheKey, JSON.stringify(result), 'EX', config.feed.cacheTtlSec);
  return result;
}

export async function getSocietyFeed(userId, societyId, { cursorRaw }) {
  const cursor = decodeCursor(cursorRaw);
  const rows = await repo.societyFeed(userId, societyId, { cursor, limit: 50 });
  return {
    items: rows.map((r) => serialize({ ...r, score: undefined })),
    next_cursor: rows.length === 50 ? encodeCursor(rows[rows.length - 1]) : null
  };
}

export async function createPost(userId, {
  type, body, bodyLang, mediaUrls, lat, lng, radiusM, visibility, societyId, activityAt, expiresAt
}) {
  if (!POST_TYPES.has(type)) throw badRequest(`type must be one of ${[...POST_TYPES].join(', ')}`);
  assertLatLng(lat, lng);
  if (!body && !(mediaUrls || []).length) throw badRequest('post must have body text or media');
  if (visibility === 'society_only') {
    if (!societyId) throw badRequest('society_id is required for society_only posts');
    const membership = await pool.query(
      `SELECT 1 FROM society_members WHERE society_id = $1 AND user_id = $2 AND status = 'approved'`,
      [societyId, userId]
    );
    if (!membership.rows[0]) throw forbidden('You must be an approved member of this society to post here');
  }

  const cells = resolveCells(lat, lng);
  const created = await repo.insertPost(pool, {
    authorId: userId, type, body, bodyLang: bodyLang || null, mediaUrls,
    lng, lat, h3Res8: cells.h3_res8, h3Res9: cells.h3_res9,
    visibility: visibility || 'public_radius',
    radiusM: radiusM || config.geo.defaultRadiusM,
    societyId: visibility === 'society_only' ? societyId : null,
    activityAt, expiresAt
  });

  // Invalidate the hot-cell cache entries this post now belongs to (all radius/lang buckets).
  invalidateCellCache(cells.h3_res8).catch((err) => console.error('[feed] cache invalidation failed', err));

  notifyForPost({
    id: created.id, type, body,
    h3Res8: cells.h3_res8,
    societyId: visibility === 'society_only' ? societyId : null
  }).catch((err) => console.error('[feed] push fan-out failed', err));

  return getPostById(userId, created.id);
}

async function invalidateCellCache(h3Res8) {
  const pattern = `feed:v1:${h3Res8}:*`;
  // ioredis fallback (dev) has no SCAN — best-effort only, TTL will expire it regardless.
  if (typeof redis.scanStream === 'function') {
    const stream = redis.scanStream({ match: pattern, count: 100 });
    for await (const keys of stream) {
      if (keys.length) await redis.del(...keys);
    }
  }
}

export async function getPostById(userId, postId) {
  const row = await repo.getPost(userId, postId);
  if (!row) throw notFound('Post not found');
  return serialize({ ...row, score: undefined });
}

export async function deletePost(userId, postId) {
  const ok = await repo.deletePost(userId, postId);
  if (!ok) throw notFound('Post not found or you are not the author');
}

export async function like(userId, postId) {
  return repo.likePost(userId, postId);
}
export async function unlike(userId, postId) {
  return repo.unlikePost(userId, postId);
}

export async function comment(userId, postId, body) {
  if (!body || !body.trim()) throw badRequest('Comment body is required');
  return repo.addComment(userId, postId, body.trim());
}

export async function comments(postId) {
  return repo.listComments(postId);
}
