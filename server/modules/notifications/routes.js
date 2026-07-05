import { Router } from 'express';
import { wrap, badRequest } from '../../lib/errors.js';
import { requireAuth } from '../../lib/auth.js';
import { pool } from '../../db/pool.js';

export const router = Router();

router.post('/notifications/register-token', requireAuth, wrap(async (req, res) => {
  const { fcm_token } = req.body;
  if (!fcm_token) throw badRequest('fcm_token is required');
  await pool.query(
    'INSERT INTO push_tokens (user_id, fcm_token) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [req.user.id, fcm_token]
  );
  res.status(201).json({ ok: true });
}));

router.delete('/notifications/register-token', requireAuth, wrap(async (req, res) => {
  const { fcm_token } = req.body;
  await pool.query('DELETE FROM push_tokens WHERE user_id = $1 AND fcm_token = $2', [req.user.id, fcm_token]);
  res.status(204).end();
}));
