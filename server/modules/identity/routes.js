import { Router } from 'express';
import { wrap } from '../../lib/errors.js';
import { requireAuth } from '../../lib/auth.js';
import { rateLimit } from '../../lib/rateLimit.js';
import * as identity from './service.js';

export const router = Router();

router.post('/auth/otp/request', rateLimit({ bucket: 'otp_request', max: 10, windowSec: 3600 }), wrap(async (req, res) => {
  const { phone } = req.body;
  const result = await identity.sendOtp(phone);
  res.json(result);
}));

router.post('/auth/otp/verify', rateLimit({ bucket: 'otp_verify', max: 20, windowSec: 3600 }), wrap(async (req, res) => {
  const { phone, code, display_name } = req.body;
  const session = await identity.verifyOtpAndLogin(phone, code, display_name);
  res.json(session);
}));

router.post('/auth/firebase/verify', wrap(async (req, res) => {
  const { id_token, display_name } = req.body;
  const session = await identity.loginWithFirebase(id_token, display_name);
  res.json(session);
}));

router.post('/auth/refresh', wrap(async (req, res) => {
  const session = await identity.refreshSession(req.body.refresh_token);
  res.json(session);
}));

router.post('/auth/logout', wrap(async (req, res) => {
  await identity.logout(req.body.refresh_token);
  res.json({ ok: true });
}));

router.get('/users/me', requireAuth, wrap(async (req, res) => {
  res.json(await identity.getProfile(req.user.id));
}));

router.patch('/users/me', requireAuth, wrap(async (req, res) => {
  res.json(await identity.updateProfile(req.user.id, req.body));
}));

router.put('/users/me/location', requireAuth, wrap(async (req, res) => {
  const { lat, lng, home_lat, home_lng, accuracy_m } = req.body;
  const result = await identity.updateLocation(req.user.id, {
    lat, lng, homeLat: home_lat, homeLng: home_lng, accuracyM: accuracy_m
  });
  res.json(result);
}));
