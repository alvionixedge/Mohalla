import { Router } from 'express';
import express from 'express';
import fs from 'node:fs';
import { wrap, badRequest, notFound } from '../../lib/errors.js';
import { requireAuth } from '../../lib/auth.js';
import { createUploadUrl, saveLocalUpload, localMediaPath } from '../../lib/storage.js';

export const router = Router();

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']);
const EXT_BY_TYPE = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4' };

router.post('/media/upload-url', requireAuth, wrap(async (req, res) => {
  const { content_type, size_bytes } = req.body;
  if (!ALLOWED_TYPES.has(content_type)) throw badRequest(`content_type must be one of ${[...ALLOWED_TYPES].join(', ')}`);
  if (size_bytes && size_bytes > 20 * 1024 * 1024) throw badRequest('File too large (max 20MB)');
  const result = await createUploadUrl(content_type, EXT_BY_TYPE[content_type]);
  res.json({ upload_url: result.uploadUrl, public_url: result.publicUrl, expires_in: result.expiresIn });
}));

// Dev/demo-only fallback used when R2 env vars aren't set (see server/lib/storage.js).
// Not durable across deploys — production must configure R2_* env vars.
router.put('/media/local-upload/:key', express.raw({ type: '*/*', limit: '20mb' }), wrap(async (req, res) => {
  await saveLocalUpload(decodeURIComponent(req.params.key), req.body);
  res.json({ ok: true });
}));

router.get('/media/local-doc/:key', requireAuth, wrap(async (req, res) => {
  const filePath = localMediaPath(decodeURIComponent(req.params.key));
  if (!fs.existsSync(filePath)) throw notFound('File not found');
  res.sendFile(filePath);
}));

// Public media (post/business images) uploaded via the local fallback — served
// without auth since these are meant to be publicly visible in the feed.
export const publicMediaRouter = Router();
publicMediaRouter.get('/media/:filename', wrap(async (req, res) => {
  const filePath = localMediaPath(decodeURIComponent(req.params.filename));
  if (!fs.existsSync(filePath)) throw notFound('File not found');
  res.sendFile(filePath);
}));
