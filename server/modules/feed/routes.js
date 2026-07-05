import { Router } from 'express';
import { wrap } from '../../lib/errors.js';
import { requireAuth, optionalAuth } from '../../lib/auth.js';
import * as feed from './service.js';

export const router = Router();

router.get('/feed', optionalAuth, wrap(async (req, res) => {
  const { lat, lng, radius_m, cursor, lang } = req.query;
  const result = await feed.getFeed(req.user?.id, {
    lat: parseFloat(lat), lng: parseFloat(lng),
    radiusM: radius_m ? parseInt(radius_m, 10) : undefined,
    cursorRaw: cursor, lang
  });
  res.json(result);
}));

router.get('/societies/:id/feed', requireAuth, wrap(async (req, res) => {
  const result = await feed.getSocietyFeed(req.user.id, req.params.id, { cursorRaw: req.query.cursor });
  res.json(result);
}));

router.post('/posts', requireAuth, wrap(async (req, res) => {
  const b = req.body;
  const post = await feed.createPost(req.user.id, {
    type: b.type, body: b.body, bodyLang: b.body_lang, mediaUrls: b.media_urls,
    lat: b.lat, lng: b.lng, radiusM: b.radius_m, visibility: b.visibility,
    societyId: b.society_id, activityAt: b.activity_at, expiresAt: b.expires_at
  });
  res.status(201).json(post);
}));

router.get('/posts/:id', optionalAuth, wrap(async (req, res) => {
  res.json(await feed.getPostById(req.user?.id, req.params.id));
}));

router.delete('/posts/:id', requireAuth, wrap(async (req, res) => {
  await feed.deletePost(req.user.id, req.params.id);
  res.status(204).end();
}));

router.post('/posts/:id/like', requireAuth, wrap(async (req, res) => {
  const liked = await feed.like(req.user.id, req.params.id);
  res.json({ liked });
}));

router.delete('/posts/:id/like', requireAuth, wrap(async (req, res) => {
  const unliked = await feed.unlike(req.user.id, req.params.id);
  res.json({ unliked });
}));

router.get('/posts/:id/comments', wrap(async (req, res) => {
  res.json({ items: await feed.comments(req.params.id) });
}));

router.post('/posts/:id/comments', requireAuth, wrap(async (req, res) => {
  const created = await feed.comment(req.user.id, req.params.id, req.body.body);
  res.status(201).json(created);
}));
