# Mohalla Connect — Technical Specification Document

**Version:** 1.0
**Status:** Architecture Baseline
**Author:** Principal Architect / CTO
**Platforms:** Android, iOS (cross-platform), with multilingual support for all 22 scheduled Indian languages
**Last Updated:** June 2026

---

## Table of Contents

0. Brand Identity & Logo
1. System Architecture & Tech Stack
2. Database Schema Design
3. Core Technical Mechanics & API Design
4. Key Architectural Challenges & Mitigations
5. Internationalization (i18n) Strategy
6. Phased Rollout Recommendation

---

## 0. Brand Identity & Logo

### 0.1 The Mark — "The Mohalla Hex"

The logo encodes the product's core architecture directly into its brand. The mark is a **hexagon** — the same H3 hexagonal cell that the geospatial engine (§1.4) uses to bucket every neighborhood — with a **neighbor figure nested inside it**. The brand metaphor and the system metaphor are one and the same: *the hex cell is the mohalla.*

```svg
<svg width="320" height="160" viewBox="0 0 320 160" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Mohalla Connect logo">
  <g transform="translate(14,22)">
    <path d="M55 6 L101 32 L101 84 L55 110 L9 84 L9 32 Z"
          fill="none" stroke="#0B5ED7" stroke-width="7"
          stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="55" cy="48" r="15" fill="#F97316"/>
    <path d="M55 66 C36 66 30 82 30 94 L80 94 C80 82 74 66 55 66 Z" fill="#0B5ED7"/>
  </g>
  <text x="140" y="92" font-family="Inter, sans-serif" font-size="34" font-weight="600" fill="#11243E">Mohalla<tspan fill="#F97316">.</tspan></text>
  <text x="142" y="116" font-family="Inter, sans-serif" font-size="15" font-weight="500" letter-spacing="3" fill="#0B5ED7">CONNECT</text>
</svg>
```

> The source asset is delivered alongside this document as `mohalla_connect_logo.svg`. Most Markdown renderers (GitHub, VS Code preview, Obsidian) will display the inline SVG above; if yours does not, reference the standalone file.

### 0.2 Why this mark

- **Architecturally coherent.** The H3 hexagon is literally the unit the feed, cache, and fan-out are built on. Few consumer brands get a logo that *is* their system diagram — this makes the brand story tell itself in a pitch.
- **Distinct in category.** The hex avoids the two clichés this space drowns in (the generic map pin and the literal house) and is geometrically unlike Nextdoor's leaf-green mark.
- **Survives the home screen.** It stays legible at a 48px app-icon size and works in a single flat color (see monochrome rule below).

### 0.3 Color palette

| Token | Role | Hex |
|---|---|---|
| **Tech Blue** | Primary — hex outline, figure, "CONNECT" | `#0B5ED7` |
| **Accent Orange** | Spark — the neighbor's head, the wordmark dot | `#F97316` |
| **Deep Navy** | Wordmark text, dark surfaces | `#11243E` |

> Note: this is a placeholder palette carried over from existing brand work. Mohalla Connect is a consumer community product with a different audience than a B2B consultancy; consider a warmer, more clearly differentiated palette before final lock so the two brands don't visually blur.

### 0.4 Usage rules

- **App icon:** the hex + figure only (no wordmark), centered on a solid Tech Blue rounded-square, with the figure knocked out in white and the head in Accent Orange. Maintain clear space ≥ 25% of the icon width on all sides.
- **Monochrome:** the full mark must remain legible in a single ink — render the hex outline and figure in one color (`--text-primary`), drop the orange. Required for embossing, watermarks, and low-color print.
- **Minimum size:** 24px for the icon-only mark; 120px width for the full horizontal lockup.
- **Don't:** stretch, recolor outside the palette, add gradients/shadows, rotate the hex, or place the figure outside the cell.

### 0.5 Caveat

This is a **concept-stage mark, not a finished brand asset.** Wordmark kerning, optical balance at small sizes, and a proper icon grid still need a professional design pass. Before committing, run an Indian **trademark search** in the relevant classes — "Mohalla" is a common word, so distinctiveness will rest on the mark-plus-name combination rather than the word alone.

---

## 1. System Architecture & Tech Stack

### 1.1 Design Philosophy

Mohalla Connect is **read-heavy, geo-bound, and write-bursty**. The dominant access pattern is "give me everything relevant within X km of my current coordinates, ranked by freshness and proximity." This shapes every decision below: we optimize aggressively for geospatial reads, accept eventual consistency on feeds, and keep the write path simple.

We recommend a **modular monolith at launch**, not microservices. A solo or small team building for the Indian market should not pay the operational tax of distributed systems before product-market fit. The codebase is organized into clear domain modules (`identity`, `feed`, `business`, `society`, `media`, `notifications`) with strict internal boundaries, so that individual modules can later be carved out into services if a specific one becomes a scaling bottleneck.

### 1.2 Recommended Stack

| Layer | Choice | Rationale |
|---|---|---|
| **Mobile frontend** | **React Native (Expo)** or **Flutter** | Single codebase → Android + iOS. React Native if your team is JS/TS-leaning; Flutter for smoother 60fps feeds on low-end Android (the bulk of the Indian market). Recommendation: **Flutter** for this product, given the dense feed UI and the prevalence of sub-₹15k Android devices. |
| **Backend** | **NestJS (Node.js/TypeScript)** modular monolith, or **Go (Fiber/Echo)** if raw geo-query throughput is paramount | TypeScript gives velocity and shared types with the frontend layer if RN is chosen. Go is the alternative for peak concurrency. |
| **Primary DB** | **PostgreSQL 16 + PostGIS** | The geospatial workhorse. Native `GEOGRAPHY` type, `ST_DWithin`, and GiST indexes handle radius queries natively. |
| **Spatial index layer** | **H3 (Uber's hexagonal hierarchical index)** as a denormalized column alongside PostGIS | H3 gives O(1) cell-bucketing for caching and fan-out; PostGIS gives exact-distance correctness. We use both (see §1.4). |
| **Cache / hot feed** | **Redis 7** (with Redis Geo as a secondary tool) | Caches assembled feeds keyed by H3 cell, session data, rate limits, and verification tokens. |
| **Object storage** | **Cloudflare R2** (zero egress fees) | UGC images/videos. R2's no-egress pricing is decisive for a media-heavy Indian consumer app. |
| **CDN** | **Cloudflare** (R2 native integration + India edge PoPs) | Image resizing at the edge, adaptive delivery for 4G. |
| **Async / jobs** | **BullMQ** (Redis-backed) | OCR processing, push fan-out, feed pre-warming, notification batching. |
| **Search** | **Postgres full-text** at launch → **Meilisearch/Typesense** later | Local business name + locality search. |
| **Push** | **Firebase Cloud Messaging (FCM)** | Free, cross-platform, reliable in India. |
| **Auth** | **OTP-based phone auth** (MSG91 / Firebase Auth) | Phone-first is non-negotiable in India; email is secondary. |
| **Hosting** | **AWS Mumbai (ap-south-1)** or **GCP Mumbai** | Data residency (DPDP Act 2023 compliance) + low latency. |

### 1.3 High-Level Architecture

```
                          ┌─────────────────────────────┐
                          │   Mobile Clients (Flutter)   │
                          │   Android  •  iOS            │
                          │   GPS → H3 cell resolution   │
                          └──────────────┬──────────────┘
                                         │ HTTPS / REST + WebSocket
                                         │
                          ┌──────────────▼──────────────┐
                          │   API Gateway / Load Balancer │
                          │   (Nginx / Cloudflare)        │
                          │   TLS, rate limiting, WAF     │
                          └──────────────┬──────────────┘
                                         │
                ┌────────────────────────▼────────────────────────┐
                │        Modular Monolith (NestJS / Go)            │
                │  ┌──────────┐ ┌──────────┐ ┌─────────────────┐  │
                │  │ identity │ │   feed   │ │    business     │  │
                │  ├──────────┤ ├──────────┤ ├─────────────────┤  │
                │  │  society │ │  media   │ │  notifications  │  │
                │  └──────────┘ └──────────┘ └─────────────────┘  │
                └───┬───────────────┬────────────────┬───────────┘
                    │               │                │
       ┌────────────▼───┐   ┌───────▼───────┐  ┌─────▼────────┐
       │ PostgreSQL 16  │   │   Redis 7      │  │  BullMQ      │
       │ + PostGIS      │   │ - feed cache   │  │  workers     │
       │ (ap-south-1)   │   │ - geo / H3     │  │ - OCR        │
       │ read replicas  │   │ - sessions     │  │ - push f/out │
       └────────────────┘   │ - rate limits  │  │ - feed warm  │
                            └────────────────┘  └──────────────┘
                                         │
                          ┌──────────────▼──────────────┐
                          │  Cloudflare R2 + CDN          │
                          │  images, short video, OCR docs│
                          │  edge resize, adaptive quality│
                          └──────────────────────────────┘
```

Clients resolve their own GPS coordinate to an **H3 cell index on-device** (the H3 library has native Dart/Kotlin/Swift bindings), and send both the raw lat/long and the cell index. This lets the server hit a cache by cell first and fall back to PostGIS only on a cache miss.

### 1.4 Geospatial Strategy — The Core of the System

We use a **hybrid H3 + PostGIS model**. Neither alone is sufficient:

- **PostGIS** answers *"who is exactly within 3km of this precise point?"* with correct, distance-accurate results, but every query is a real computation against an index — expensive to repeat thousands of times per second over the same neighborhood.
- **H3** buckets the entire country into a fixed hexagonal grid. Two users in the same H3 cell share a cache key. This makes fan-out and feed caching O(1), but H3 cells are fixed shapes — not perfect circles around a user.

**How they combine:**

1. **On write** (a post is created), we compute and store the post's H3 index at **resolution 8** (~0.7 km² hexagons, edge ~0.46 km — a good "neighborhood block" size for dense Indian metros) *and* its PostGIS `GEOGRAPHY(POINT)`.
2. **On read**, the client's cell + its H3 ring neighbors (`gridDisk(cell, k)`) define a candidate set of cells. `k` scales with the requested radius: k=1 covers ~1km, k=3 covers ~3–5km.
3. We pull cached/indexed posts for those cells from Redis, then apply an exact `ST_DWithin` filter in Postgres only on the candidate set — cheap, because the candidate set is already small and pre-bucketed.

```
Resolution guide (H3):
  res 7  → ~5.16 km²   → city-district level ("New to Mumbai" coarse)
  res 8  → ~0.74 km²   → neighborhood / mohalla  ← PRIMARY
  res 9  → ~0.11 km²   → building cluster / society precision
```

**Why this wins for India:** In ultra-dense areas (a single Mumbai high-rise cluster), thousands of users collapse into a handful of H3 cells, so a single warmed cache entry serves an entire tower. In sparse areas, we simply widen `k`. The same code path scales from Bandra to a small-town mohalla.

PostGIS GiST index keeps exact-distance queries fast:

```sql
CREATE INDEX idx_posts_geo ON posts USING GIST (geo);
CREATE INDEX idx_posts_h3_res8 ON posts (h3_res8);
```

---

## 2. Database Schema Design

PostgreSQL 16 + PostGIS. All geo columns use `GEOGRAPHY(POINT, 4326)` (WGS84, meter-accurate distance math). H3 indices stored as `BIGINT` for index efficiency.

### 2.1 Users & Profiles

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TYPE user_status AS ENUM ('active', 'suspended', 'deactivated');

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone           VARCHAR(15) UNIQUE NOT NULL,        -- E.164, primary identity
    phone_verified  BOOLEAN NOT NULL DEFAULT FALSE,
    display_name    VARCHAR(80) NOT NULL,
    avatar_url      TEXT,
    bio             VARCHAR(280),
    preferred_lang  VARCHAR(10) NOT NULL DEFAULT 'en',  -- BCP-47: 'hi', 'mr', 'ta', 'bn'...
    status          user_status NOT NULL DEFAULT 'active',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Geolocation kept in a separate table: it updates frequently (every session)
-- and we don't want to bloat the main users row or its indexes.
CREATE TABLE user_locations (
    user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    geo             GEOGRAPHY(POINT, 4326) NOT NULL,    -- last known coordinate
    h3_res8         BIGINT NOT NULL,                    -- neighborhood cell
    h3_res9         BIGINT NOT NULL,                    -- precise cell
    home_geo        GEOGRAPHY(POINT, 4326),             -- self-declared home (for society checks)
    accuracy_m      REAL,                               -- GPS accuracy in meters
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_loc_geo    ON user_locations USING GIST (geo);
CREATE INDEX idx_user_loc_h3r8   ON user_locations (h3_res8);
```

### 2.2 Posts & Feeds

```sql
CREATE TYPE post_type AS ENUM ('update', 'alert', 'activity_partner', 'recommendation', 'lost_found');
CREATE TYPE visibility AS ENUM ('public_radius', 'society_only');

CREATE TABLE posts (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type            post_type NOT NULL DEFAULT 'update',
    body            TEXT,                               -- supports Unicode (all Indian scripts)
    body_lang       VARCHAR(10),                        -- detected/declared language
    media_urls      JSONB DEFAULT '[]',                 -- ["https://cdn.../img1.webp", ...]

    -- Geo anchoring
    geo             GEOGRAPHY(POINT, 4326) NOT NULL,    -- where the post is "about"
    h3_res8         BIGINT NOT NULL,
    h3_res9         BIGINT NOT NULL,

    -- Visibility control
    visibility      visibility NOT NULL DEFAULT 'public_radius',
    radius_m        INTEGER NOT NULL DEFAULT 3000,      -- author-chosen broadcast radius
    society_id      UUID REFERENCES societies(id) ON DELETE CASCADE, -- non-null iff society_only

    -- Activity-partner specific (nullable)
    activity_at     TIMESTAMPTZ,                        -- "today at 6 PM"
    expires_at      TIMESTAMPTZ,                        -- auto-hide stale posts

    like_count      INTEGER NOT NULL DEFAULT 0,
    comment_count   INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_posts_geo          ON posts USING GIST (geo);
CREATE INDEX idx_posts_h3r8_time    ON posts (h3_res8, created_at DESC);
CREATE INDEX idx_posts_society      ON posts (society_id, created_at DESC)
                                     WHERE visibility = 'society_only';
CREATE INDEX idx_posts_active       ON posts (h3_res8, created_at DESC)
                                     WHERE expires_at IS NULL OR expires_at > now();
```

The partial index `idx_posts_society` enforces that society feeds are queried on a completely separate index path from public radius feeds — there is no query plan in which a public-radius read can touch society-only rows.

### 2.3 Local Business Listings

```sql
CREATE TYPE biz_category AS ENUM (
    'cafe','restaurant','salon','grocery','pharmacy','clinic',
    'tuition','services','retail','fitness','other'
);

CREATE TABLE businesses (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            VARCHAR(120) NOT NULL,
    category        biz_category NOT NULL,
    description     TEXT,
    cover_url       TEXT,
    phone           VARCHAR(15),
    whatsapp        VARCHAR(15),

    geo             GEOGRAPHY(POINT, 4326) NOT NULL,
    h3_res8         BIGINT NOT NULL,
    address_text    TEXT,
    locality        VARCHAR(120),                       -- "Bandra West", "Koramangala"

    -- "New to [Locality]" logic: a listing is "new" for a fixed window after launch.
    launched_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_verified     BOOLEAN NOT NULL DEFAULT FALSE,
    rating_avg      NUMERIC(2,1) DEFAULT 0.0,
    rating_count    INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_biz_geo        ON businesses USING GIST (geo);
CREATE INDEX idx_biz_h3r8_cat   ON businesses (h3_res8, category);
-- "New to area" = launched within last 30 days; surface these in the dedicated tab.
CREATE INDEX idx_biz_new        ON businesses (h3_res8, launched_at DESC)
                                 WHERE launched_at > (now() - INTERVAL '30 days');
```

**"New to [Locality]" mechanic:** A business appears in the *New to Area* tab while `launched_at > now() - 30 days`. The partial index `idx_biz_new` makes this tab a trivial, fast lookup — and the index automatically "forgets" rows as they age out, keeping it small. After 30 days the business still exists in normal discovery; it just stops being flagged as new.

### 2.4 Society / Community Groups

```sql
CREATE TYPE member_role AS ENUM ('resident', 'committee', 'admin');
CREATE TYPE join_status  AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE verify_method AS ENUM ('geo_fence', 'document_ocr', 'admin_invite');

CREATE TABLE societies (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name            VARCHAR(160) NOT NULL,              -- "Lodha Bellissimo"
    geo_center      GEOGRAPHY(POINT, 4326) NOT NULL,
    geo_fence       GEOGRAPHY(POLYGON, 4326),           -- exact society boundary
    fence_radius_m  INTEGER DEFAULT 150,                -- fallback circular fence
    locality        VARCHAR(120),
    created_by      UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_societies_fence ON societies USING GIST (geo_fence);
CREATE INDEX idx_societies_center ON societies USING GIST (geo_center);

CREATE TABLE society_members (
    society_id      UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            member_role NOT NULL DEFAULT 'resident',
    status          join_status NOT NULL DEFAULT 'pending',
    verified_via    verify_method,
    flat_number     VARCHAR(20),                        -- "A-1203"
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (society_id, user_id)
);

CREATE INDEX idx_members_user ON society_members (user_id) WHERE status = 'approved';

-- Time-boxed, single-use invite tokens issued by admins/committee.
CREATE TABLE society_invites (
    token_hash      TEXT PRIMARY KEY,                   -- store SHA-256, never the raw token
    society_id      UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
    issued_by       UUID NOT NULL REFERENCES users(id),
    max_uses        INTEGER NOT NULL DEFAULT 1,
    used_count      INTEGER NOT NULL DEFAULT 0,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Document uploads pending OCR verification.
CREATE TABLE society_verification_docs (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    society_id      UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doc_url         TEXT NOT NULL,                      -- R2 private bucket
    ocr_result      JSONB,                              -- extracted name/address/flat
    review_status   join_status NOT NULL DEFAULT 'pending',
    reviewed_by     UUID REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

Access control is enforced at the data layer: a user can read a `society_only` post **only if** a row exists in `society_members` with `status='approved'` matching the post's `society_id`. We additionally recommend **Postgres Row-Level Security (RLS)** policies so even a buggy query cannot leak society data (see §4.2).

---

## 3. Core Technical Mechanics & API Design

REST over HTTPS (simpler for mobile clients on flaky networks than GraphQL; predictable caching). All endpoints versioned under `/v1`. Auth via short-lived JWT access token + refresh token.

### 3.1 The Hyperlocal Feed Algorithm

**Fetch → Rank → Cache** pipeline:

**Step 1 — Candidate retrieval (geo-bounded).**
Client sends its H3 cell. Server computes `gridDisk(cell, k)` where `k` is derived from `radius_m`. It checks Redis for a pre-warmed feed per cell; on miss, it queries Postgres:

```sql
SELECT p.*, ST_Distance(p.geo, :user_geo) AS distance_m
FROM posts p
WHERE p.h3_res8 = ANY(:candidate_cells)        -- H3 pre-filter (index scan)
  AND p.visibility = 'public_radius'
  AND (p.expires_at IS NULL OR p.expires_at > now())
  AND ST_DWithin(p.geo, :user_geo, :radius_m)  -- exact distance correctness
ORDER BY p.created_at DESC
LIMIT 200;
```

**Step 2 — Ranking.** Candidates are scored in-app (not in SQL, so the formula can evolve without migrations):

```
score = w_recency  · recency_decay(age)        // exponential half-life ~6h
      + w_proximity · (1 - distance_m/radius_m) // closer = higher
      + w_engagement· log(1 + likes + 2·comments)
      + w_type      · type_boost                // alerts/activity ranked up
      + w_affinity  · same_society_or_followed   // social graph nudge

recency_decay(age_hours) = exp(-ln(2) · age_hours / 6)
```

Default weights: recency 0.40, proximity 0.30, engagement 0.15, type 0.10, affinity 0.05. Tunable per-segment later.

**Step 3 — Caching.** The assembled, ranked feed for a popular H3 cell is cached in Redis with a short TTL (30–60s) and **pre-warmed** by a BullMQ job for high-traffic cells. Because users in dense areas collapse into shared cells, one cache fill serves thousands.

```
Cache key:  feed:v1:{h3_res8}:{radius_bucket}:{lang}
TTL:        45s
Strategy:   read-through + scheduled pre-warm for hot cells
```

**API:**

```http
GET /v1/feed?lat=19.0596&lng=72.8295&radius_m=3000&cursor=<opaque>&lang=mr
Authorization: Bearer <jwt>
```

```json
{
  "items": [
    {
      "id": "a1b2...",
      "type": "activity_partner",
      "author": { "id": "u9...", "display_name": "Rohan", "avatar_url": "https://cdn..." },
      "body": "Looking for a pickleball partner in Bandra today at 6 PM 🏓",
      "body_lang": "en",
      "media_urls": [],
      "distance_m": 420,
      "activity_at": "2026-06-22T18:00:00+05:30",
      "like_count": 3,
      "comment_count": 1,
      "created_at": "2026-06-22T11:14:00+05:30",
      "score": 0.871
    }
  ],
  "next_cursor": "eyJvZmZzZXQiOjIwMH0=",
  "cell": "8860a4b1fffffff"
}
```

**Create post:**

```http
POST /v1/posts
{
  "type": "alert",
  "body": "पानी की सप्लाई आज शाम 5 बजे तक बंद रहेगी",
  "lat": 19.0596, "lng": 72.8295,
  "radius_m": 1500,
  "visibility": "public_radius",
  "media_urls": []
}
```

### 3.2 The Gated Society Verification System

A user requesting to join a private society must prove residency. We support **three independent methods**, any one of which (per society policy) can grant approval. This tiered approach respects that not every Indian resident has a utility bill in their name (tenants, joint families).

```
┌──────────────────────────────────────────────────────────────┐
│  USER REQUESTS TO JOIN SOCIETY "Lodha Bellissimo"            │
└───────────────────────────┬──────────────────────────────────┘
                            │
      ┌─────────────────────┼─────────────────────┐
      ▼                     ▼                     ▼
┌───────────┐       ┌──────────────┐      ┌──────────────┐
│ METHOD A  │       │  METHOD B    │      │  METHOD C    │
│ Geo-fence │       │ Document OCR │      │ Admin invite │
│ check     │       │ (utility bill│      │ token        │
│           │       │  / rent deed)│      │              │
└─────┬─────┘       └──────┬───────┘      └──────┬───────┘
      │                    │                     │
      ▼                    ▼                     ▼
 Is user's GPS        Upload to R2,        Validate token
 inside geo_fence     async OCR job        hash, check
 right now AND        extracts addr,       expiry + uses,
 home_geo inside?     committee reviews    auto-approve
      │                    │                     │
      └──────────┬─────────┴──────────┬──────────┘
                 ▼                     ▼
        status='approved'     status='pending' → committee review
        verified_via set      → approved on confirmation
```

**Method A — Geo-fence check.** On join request, the server validates the user's live coordinate (and self-declared `home_geo`) against the society polygon:

```sql
SELECT ST_Contains(geo_fence::geometry, :user_home_geo::geometry) AS inside
FROM societies WHERE id = :society_id;
```

This alone is **weak** (anyone walking past a gate is "inside"), so geo-fence passing typically still routes to committee confirmation unless the society explicitly trusts it.

**Method B — Document OCR.** User uploads a utility bill / rent agreement to a **private** R2 bucket. A BullMQ worker runs OCR (Google Cloud Vision / AWS Textract, or an open model like PaddleOCR for cost control — important since Indian bills appear in many scripts) and extracts name + address + flat number. Result is staged for committee review, never auto-trusted.

```http
POST /v1/societies/{id}/verify/document
Content-Type: multipart/form-data
  file: <utility_bill.jpg>
```
```json
{ "doc_id": "d4f...", "review_status": "pending", "message": "Submitted for committee review" }
```

OCR worker output stored in `society_verification_docs.ocr_result`:
```json
{
  "extracted_name": "ROHAN MEHTA",
  "extracted_address": "A-1203, Lodha Bellissimo, Mahalaxmi",
  "extracted_flat": "A-1203",
  "confidence": 0.92,
  "address_match_score": 0.88
}
```

**Method C — Admin invite token.** Committee generates a time-boxed token; only the SHA-256 hash is stored. The raw token is shared via WhatsApp/QR. Redemption is auto-approved.

```http
POST /v1/societies/{id}/invites      → committee only
{ "max_uses": 50, "expires_in_hours": 168 }
→ { "token": "MOH-X7K2-9QPL", "expires_at": "2026-06-29T..." }

POST /v1/societies/join
{ "invite_token": "MOH-X7K2-9QPL" }
→ { "status": "approved", "verified_via": "admin_invite" }
```

Server validates: `used_count < max_uses AND expires_at > now()`, then increments atomically inside a transaction.

---

## 4. Key Architectural Challenges & Mitigations

### 4.1 Dense Urban Scalability

**The problem:** Thousands of users simultaneously active within a 1km radius in Mumbai/Bengaluru means many requests collapse onto the *same few H3 cells* and *same hot posts*. Naive per-request PostGIS queries would melt the database.

**Mitigations:**

| Technique | Effect |
|---|---|
| **H3 cell-level cache collapsing** | All users in cell `X` share one cached feed → cache hit ratio in dense areas approaches 99%. One DB query serves thousands. |
| **Pre-warming hot cells** | A scheduled BullMQ job identifies high-traffic cells (by request volume in Redis) and refreshes their feeds *before* TTL expiry, so users almost never hit a cold cache. |
| **Read replicas** | Feed reads go to Postgres read replicas; the primary handles only writes. Add replicas linearly as load grows. |
| **Counter denormalization** | `like_count`/`comment_count` stored on the row and updated via Redis increment + periodic flush, avoiding `COUNT(*)` aggregation on hot posts. |
| **Cursor pagination, never OFFSET** | Keyset pagination on `(created_at, id)` keeps deep scrolls O(log n). |
| **Write buffering for engagement** | Likes are written to Redis first and flushed in batches; the feed reads the Redis counter. Protects the DB from like-storms on viral local alerts. |
| **Connection pooling (PgBouncer)** | Transaction-mode pooling keeps thousands of mobile connections from exhausting Postgres backends. |

The architecture degrades gracefully: if a single neighborhood goes viral (a local festival, an emergency alert), the load concentrates on a handful of cache keys that are trivially served and pre-warmed, rather than fanning out across the database.

### 4.2 Data Privacy & Security

**The hard guarantee required:** a user outside a society **absolutely cannot** read that society's private feed — not through the API, not through a crafted query, not through a bug.

**Defense in depth:**

1. **Separate query paths.** Public-radius feeds and society feeds never share a code path or an index. The partial index `WHERE visibility='society_only'` means public reads physically cannot scan society rows.

2. **Postgres Row-Level Security (RLS)** as the last line of defense:

```sql
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY society_read_isolation ON posts
FOR SELECT USING (
    visibility = 'public_radius'
    OR society_id IN (
        SELECT society_id FROM society_members
        WHERE user_id = current_setting('app.user_id')::uuid
          AND status = 'approved'
    )
);
```
Even if application code forgets a `WHERE` clause, the database refuses to return society rows to non-members. The app sets `app.user_id` per request from the verified JWT.

3. **Authorization at the service boundary.** Every society endpoint re-checks membership (`status='approved'`) before serving — no reliance on the client sending the right `society_id`.

4. **Private media buckets.** Verification documents live in a **private R2 bucket** served only via short-lived signed URLs to committee reviewers. Society post media is access-gated the same way.

5. **DPDP Act 2023 compliance.** Data resident in India (ap-south-1), explicit consent for location collection, right-to-erasure honored via `ON DELETE CASCADE` across the schema, and verification documents auto-purged after a retention window.

6. **PII minimization.** We never store raw invite tokens (only hashes), phone numbers are encrypted at rest, and precise `home_geo` is access-restricted.

### 4.3 Media Storage & Content Delivery

**The problem:** UGC images and short video on Indian mobile networks (variable 4G, patchy 5G, data-cost-sensitive users) — must be cheap to store and fast to deliver at every bandwidth.

**Mitigations:**

| Technique | Effect |
|---|---|
| **Cloudflare R2 storage** | Zero egress fees — decisive for a media-heavy app where bandwidth would otherwise be the largest bill. |
| **Direct-to-storage uploads** | Clients upload straight to R2 via pre-signed URLs; the backend never proxies bytes, so the API stays light. |
| **Edge transcoding + WebP/AVIF** | Images served as WebP/AVIF at the CDN edge, 30–50% smaller than JPEG at equal quality. |
| **Adaptive quality by network** | The client reports connection type; the CDN serves a lower-resolution variant on slow 4G and full-res on 5G/Wi-Fi. Multiple pre-generated renditions (thumbnail / feed / full). |
| **Short video → HLS** | Short clips transcoded to adaptive-bitrate HLS so playback starts fast and steps up quality as bandwidth allows. |
| **Aggressive client caching** | Immutable, content-hashed URLs (`/media/<hash>.webp`) with long cache headers; the same image is fetched from the device cache on re-scroll. |
| **Lazy + progressive loading** | Feed loads blurred LQIP placeholders first, then sharp images — perceived performance on slow networks. |

Pre-signed upload flow:

```http
POST /v1/media/upload-url
{ "content_type": "image/jpeg", "size_bytes": 842000 }
→
{
  "upload_url": "https://<r2>/uploads/...?X-Amz-Signature=...",
  "public_url": "https://cdn.mohalla.in/media/9f2c....webp",
  "expires_in": 300
}
```
Client PUTs the file to `upload_url`, then references `public_url` in the post. A post-upload worker generates renditions and the AVIF/WebP variants.

---

## 5. Internationalization (i18n) Strategy

Support for **all 22 scheduled Indian languages** plus English.

- **Storage:** All text columns are `TEXT`/`VARCHAR` over UTF-8 — Postgres handles every Indian script (Devanagari, Tamil, Bengali, Telugu, Kannada, Malayalam, Gujarati, Gurmukhi, Odia, etc.) natively. No schema changes needed per language.
- **UI strings:** Externalized into per-locale resource bundles (Flutter `.arb` files / `flutter_localizations`), keyed by BCP-47 codes. The `users.preferred_lang` column drives UI locale.
- **Content language:** `posts.body_lang` is auto-detected (on-device language detection or a lightweight server model) so feeds can optionally be filtered/boosted by the reader's preferred language.
- **Search:** Postgres FTS with language-aware configs where available; transliteration support (e.g., Romanized Hindi "paani" → "पानी") via a transliteration layer for search input, important because many Indian users type phonetically in Latin script.
- **Fonts & rendering:** Bundle Noto Sans Indic fonts to guarantee correct rendering across devices, including older Android that may lack certain scripts.
- **Voice/keyboard:** Lean on native OS multilingual keyboards; optionally integrate speech-to-text for low-literacy users (a meaningful segment in India).

---

## 6. Phased Rollout Recommendation

| Phase | Scope | Goal |
|---|---|---|
| **Phase 0** | Schema + auth (OTP) + media pipeline | Foundation |
| **Phase 1** | Individual pillar: posts, hyperlocal feed, activity partners, alerts | Core loop, single launch city/locality |
| **Phase 2** | Business pillar: listings + "New to Area" tab | Monetization-adjacent value |
| **Phase 3** | Society pillar: gated groups + 3-tier verification | Retention & defensibility |
| **Phase 4** | Scale hardening: read replicas, cell pre-warming, RLS audit, multilingual rollout | Metro density readiness |

**Launch strategy:** Pick *one* dense locality (e.g., a Bandra or Koramangala cluster) and saturate it before widening. Hyperlocal networks are worthless when empty — density in one mohalla beats sparse presence across a city.

---

*End of specification. This document defines the architectural baseline; ranking weights, OCR provider selection, and the modular-monolith-to-microservices split point should be revisited against real traffic data post-launch.*
