import { config } from '../config.js';

// Feed scoring formula, Tech Spec §3.1. Kept out of SQL so weights/formula can
// evolve without migrations.
export function recencyDecay(ageHours) {
  const halfLife = config.feed.recencyHalfLifeHours;
  return Math.exp(-Math.LN2 * ageHours / halfLife);
}

const TYPE_BOOST = {
  alert: 1.0,
  activity_partner: 0.8,
  lost_found: 0.7,
  recommendation: 0.4,
  update: 0.3
};

export function scorePost(post, { userGeo, radiusM, viewerId, viewerSocietyIds }) {
  const ageHours = (Date.now() - new Date(post.created_at).getTime()) / 36e5;
  const recency = recencyDecay(Math.max(0, ageHours));
  const proximity = radiusM > 0 ? Math.max(0, 1 - (post.distance_m || 0) / radiusM) : 0;
  const engagement = Math.log(1 + (post.like_count || 0) + 2 * (post.comment_count || 0));
  const typeBoost = TYPE_BOOST[post.type] ?? 0.3;
  const affinity = viewerSocietyIds && post.society_id && viewerSocietyIds.has(post.society_id) ? 1 : 0;

  const w = config.feed.weights;
  const score =
    w.recency * recency +
    w.proximity * proximity +
    w.engagement * engagement +
    w.type * typeBoost +
    w.affinity * affinity;

  return Math.round(score * 1000) / 1000;
}

export function rankPosts(posts, ctx) {
  return posts
    .map((p) => ({ ...p, score: scorePost(p, ctx) }))
    .sort((a, b) => b.score - a.score);
}
