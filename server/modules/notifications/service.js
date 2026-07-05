import { pool } from '../../db/pool.js';
import { sendPush } from '../../lib/fcm.js';
import { defineQueue, registerInlineHandler } from '../../jobs/queue.js';

const pushQueue = defineQueue('pushFanout');

export async function processPushFanout(_jobName, { postId, h3Res8, societyId, title, body }) {
  const tokens = societyId
    ? await tokensForSociety(societyId)
    : await tokensNearCell(h3Res8);

  await Promise.allSettled(tokens.map((t) => sendPush(t, { title, body, data: { post_id: postId } })));
}
registerInlineHandler('pushFanout', processPushFanout);

async function tokensNearCell(h3Res8) {
  const { rows } = await pool.query(
    `SELECT DISTINCT pt.fcm_token
     FROM push_tokens pt
     JOIN user_locations ul ON ul.user_id = pt.user_id
     WHERE ul.h3_res8 = $1
     LIMIT 5000`,
    [h3Res8]
  );
  return rows.map((r) => r.fcm_token);
}

async function tokensForSociety(societyId) {
  const { rows } = await pool.query(
    `SELECT DISTINCT pt.fcm_token
     FROM push_tokens pt
     JOIN society_members sm ON sm.user_id = pt.user_id
     WHERE sm.society_id = $1 AND sm.status = 'approved'
     LIMIT 5000`,
    [societyId]
  );
  return rows.map((r) => r.fcm_token);
}

// Only high-signal post types page nearby devices — everything else is feed-pull only.
const PUSH_WORTHY_TYPES = new Set(['alert', 'lost_found']);

export async function notifyForPost({ id, type, body, h3Res8, societyId }) {
  if (!PUSH_WORTHY_TYPES.has(type)) return;
  const title = type === 'alert' ? 'New alert nearby' : 'Lost & found nearby';
  await pushQueue.add('fanout', { postId: id, h3Res8, societyId, title, body: (body || '').slice(0, 120) });
}
