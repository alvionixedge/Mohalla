import { Router } from 'express';
import { wrap, badRequest, forbidden, notFound } from '../../lib/errors.js';
import { requireAuth } from '../../lib/auth.js';
import { resolveCells, candidateCellsBigInt } from '../../lib/h3.js';
import { assertLatLng } from '../../lib/validate.js';
import * as repo from './repo.js';

export const router = Router();

const CATEGORIES = new Set([
  'cafe', 'restaurant', 'salon', 'grocery', 'pharmacy', 'clinic',
  'tuition', 'services', 'retail', 'fitness', 'other'
]);

router.get('/businesses', wrap(async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  assertLatLng(lat, lng);
  const radiusM = req.query.radius_m ? parseInt(req.query.radius_m, 10) : 5000;
  const { cells } = candidateCellsBigInt(lat, lng, radiusM);

  const rows = await repo.browseBusinesses({
    cells, lat, lng, radiusM,
    category: req.query.category,
    onlyNew: req.query.new === '1' || req.query.new === 'true',
    limit: 100
  });

  res.json({
    items: rows.map((r) => ({ ...r, distance_m: r.distance_m != null ? Math.round(r.distance_m) : null }))
  });
}));

router.post('/businesses', requireAuth, wrap(async (req, res) => {
  const b = req.body;
  if (!b.name || !CATEGORIES.has(b.category)) {
    throw badRequest(`name is required and category must be one of ${[...CATEGORIES].join(', ')}`);
  }
  assertLatLng(b.lat, b.lng);

  const cells = resolveCells(b.lat, b.lng);
  const id = await repo.insertBusiness({
    ownerId: req.user.id, name: b.name, category: b.category, description: b.description,
    coverUrl: b.cover_url, phone: b.phone, whatsapp: b.whatsapp,
    lat: b.lat, lng: b.lng, h3Res8: cells.h3_res8, addressText: b.address_text, locality: b.locality
  });
  res.status(201).json(await repo.getBusiness(id));
}));

router.get('/businesses/:id', wrap(async (req, res) => {
  const biz = await repo.getBusiness(req.params.id);
  if (!biz) throw notFound('Business not found');
  res.json(biz);
}));

router.patch('/businesses/:id', requireAuth, wrap(async (req, res) => {
  const updated = await repo.updateBusiness(req.params.id, req.user.id, req.body);
  if (!updated) throw forbidden('Business not found or you are not the owner');
  res.json(updated);
}));
