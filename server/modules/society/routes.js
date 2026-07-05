import { Router } from 'express';
import multer from 'multer';
import { wrap, badRequest } from '../../lib/errors.js';
import { requireAuth } from '../../lib/auth.js';
import * as society from './service.js';

export const router = Router();
const upload = multer({ limits: { fileSize: 8 * 1024 * 1024 } }); // 8MB cap for utility bill / rent deed scans

router.post('/societies', requireAuth, wrap(async (req, res) => {
  const b = req.body;
  const created = await society.createSociety(req.user.id, {
    name: b.name, lat: b.lat, lng: b.lng, fenceGeoJson: b.geo_fence_geojson,
    fenceRadiusM: b.fence_radius_m, locality: b.locality
  });
  res.status(201).json(created);
}));

router.get('/societies', wrap(async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  const radiusM = req.query.radius_m ? parseInt(req.query.radius_m, 10) : 5000;
  const items = await society.nearby(lat, lng, radiusM);
  res.json({ items });
}));

router.get('/societies/mine', requireAuth, wrap(async (req, res) => {
  res.json({ items: await society.mine(req.user.id) });
}));

router.get('/societies/:id', wrap(async (req, res) => {
  res.json(await society.getById(req.params.id));
}));

router.post('/societies/:id/join/geo-fence', requireAuth, wrap(async (req, res) => {
  const { lat, lng, flat_number } = req.body;
  res.json(await society.joinByGeoFence(req.user.id, req.params.id, { lat, lng, flatNumber: flat_number }));
}));

router.post('/societies/:id/verify/document', requireAuth, upload.single('file'), wrap(async (req, res) => {
  if (!req.file) throw badRequest('file is required (multipart/form-data field "file")');
  const result = await society.submitVerificationDoc(req.user.id, req.params.id, {
    buffer: req.file.buffer, mimeType: req.file.mimetype, flatNumber: req.body.flat_number
  });
  res.status(201).json(result);
}));

router.post('/societies/:id/invites', requireAuth, wrap(async (req, res) => {
  const { max_uses, expires_in_hours } = req.body;
  res.status(201).json(await society.createInvite(req.user.id, req.params.id, { maxUses: max_uses, expiresInHours: expires_in_hours }));
}));

router.post('/societies/join', requireAuth, wrap(async (req, res) => {
  const { invite_token, flat_number } = req.body;
  res.json(await society.redeemInvite(req.user.id, invite_token, flat_number));
}));

router.get('/societies/:id/members', requireAuth, wrap(async (req, res) => {
  res.json({ items: await society.listMembers(req.user.id, req.params.id, req.query.status) });
}));

router.post('/societies/:id/members/:userId/review', requireAuth, wrap(async (req, res) => {
  res.json(await society.reviewMember(req.user.id, req.params.id, req.params.userId, req.body.decision));
}));

router.get('/societies/:id/verification-docs', requireAuth, wrap(async (req, res) => {
  res.json({ items: await society.listVerificationDocs(req.user.id, req.params.id, req.query.status) });
}));

router.post('/societies/:id/verification-docs/:docId/review', requireAuth, wrap(async (req, res) => {
  res.json(await society.reviewDocument(req.user.id, req.params.id, req.params.docId, req.body.decision));
}));
