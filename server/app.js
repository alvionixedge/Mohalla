import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { errorHandler, notFoundHandler, wrap, badRequest } from './lib/errors.js';
import { searchPlaces, reverseGeocode, placeDetails } from './lib/places.js';

import { router as identityRoutes } from './modules/identity/routes.js';
import { router as feedRoutes } from './modules/feed/routes.js';
import { router as businessRoutes } from './modules/business/routes.js';
import { router as societyRoutes } from './modules/society/routes.js';
import { router as mediaRoutes, publicMediaRouter } from './modules/media/routes.js';
import { router as notificationRoutes } from './modules/notifications/routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: config.corsOrigin }));
  app.use(compression());
  app.use(morgan(config.env === 'production' ? 'combined' : 'dev'));
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req, res) => res.json({ ok: true, env: config.env }));

  app.get('/v1/places/search', wrap(async (req, res) => {
    if (!req.query.q) throw badRequest('q is required');
    res.json({ items: await searchPlaces(req.query.q) });
  }));
  app.get('/v1/places/reverse', wrap(async (req, res) => {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) throw badRequest('lat and lng are required');
    res.json({ address: await reverseGeocode(lat, lng) });
  }));
  app.get('/v1/places/details', wrap(async (req, res) => {
    if (!req.query.place_id) throw badRequest('place_id is required');
    res.json(await placeDetails(req.query.place_id));
  }));

  app.use('/v1', identityRoutes);
  app.use('/v1', feedRoutes);
  app.use('/v1', businessRoutes);
  app.use('/v1', societyRoutes);
  app.use('/v1', mediaRoutes);
  app.use('/v1', notificationRoutes);
  app.use(publicMediaRouter);

  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: config.env === 'production' ? '1h' : 0 }));

  app.use('/v1', notFoundHandler);
  app.use(errorHandler);

  return app;
}
