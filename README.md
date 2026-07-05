# Mohalla Connect

A hyperlocal community web app for India — neighborhood feed, local business directory, and gated society (housing complex) groups. Built from [`Mohalla_Connect_Tech_Spec.md`](Mohalla_Connect_Tech_Spec.md).

Implemented as a Node.js/Express modular monolith (identity, feed, business, society, media, notifications) with a responsive vanilla-JS web client, backed by PostgreSQL + PostGIS and Redis. This is a deliberate simplification of the tech spec's original Flutter + NestJS recommendation: a testable, deployable web app that implements the same architecture (H3 + PostGIS hybrid geospatial feed, 3-tier society verification, i18n) rather than native mobile apps.

## Stack

- **Backend**: Node.js (ESM) + Express, `server/modules/{identity,feed,business,society,media,notifications}`
- **Database**: PostgreSQL 16 + PostGIS (`server/db/migrations`)
- **Cache/queues**: Redis + BullMQ (`server/lib/redis.js`, `server/jobs/`)
- **Media**: Cloudflare R2 (S3-compatible), pre-signed direct uploads
- **Geospatial**: H3 (`h3-js`) + PostGIS `ST_DWithin`/`ST_Contains`, per tech spec §1.4
- **Frontend**: vanilla JS (ES modules, no build step), `public/`
- **i18n**: 11 of the 22 scheduled Indian languages fully translated (`public/locales/`), remaining 11 represented in the language switcher as documented stubs falling back to English — see caveat below

## Local development

This project is meant to be deployed and tested online (see [DEPLOYMENT.md](DEPLOYMENT.md)) rather than run locally for manual checking. That said, for iterating on code:

```bash
cp .env.example .env   # all values optional — the app runs in demo/fallback modes without any of them
npm install
npm run migrate         # requires DATABASE_URL to be set to a real Postgres+PostGIS instance
npm start                # http://localhost:5050
npm run worker           # optional: only meaningful with REDIS_URL set
npm test
```

Without `DATABASE_URL`/`REDIS_URL` set, the app still boots and serves static assets and health checks, but data-backed endpoints (feed, posts, businesses, societies) require a real Postgres+PostGIS connection.

## Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for the full pre/post deployment runbook (Railway + Cloudflare R2 + optional MSG91/Firebase/Google integrations).

## Caveats (read before treating this as launch-ready)

- **Translation quality**: the 11 complete language files were AI-translated using common app-UI terminology, not reviewed by native speakers. Get a native-speaker pass before a real launch — see `public/locales/manifest.json` for which languages are `"complete"` vs `"stub"`.
- **Brand palette**: the logo/colors in `mohalla_connect_logo.svg` are explicitly flagged in the tech spec (§0.5) as a concept-stage mark needing a professional design pass and an Indian trademark search before commit.
- **Data residency**: this deployment path (Railway) does not run in an India region, unlike the tech spec's original AWS/GCP Mumbai recommendation — see DEPLOYMENT.md Part H before handling real user PII/documents at scale.
- **No account-deletion endpoint yet**: cascading deletes exist at the DB schema level, but there's no `DELETE /v1/users/me` API route — needed for a real DPDP-compliant right-to-erasure flow.
- **OCR is heuristic**: `server/lib/ocr.js` does naive text extraction, not a production-grade document parser; every verification document still requires committee review by design (spec §3.2).
