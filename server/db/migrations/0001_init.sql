-- Mohalla Connect — initial schema (Tech Spec §2)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── 2.1 Users & Profiles ─────────────────────────────────────────────────
CREATE TYPE user_status AS ENUM ('active', 'suspended', 'deactivated');

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone           VARCHAR(15) UNIQUE NOT NULL,
    phone_verified  BOOLEAN NOT NULL DEFAULT FALSE,
    display_name    VARCHAR(80) NOT NULL,
    avatar_url      TEXT,
    bio             VARCHAR(280),
    preferred_lang  VARCHAR(10) NOT NULL DEFAULT 'en',
    status          user_status NOT NULL DEFAULT 'active',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_locations (
    user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    geo             GEOGRAPHY(POINT, 4326) NOT NULL,
    h3_res8         BIGINT NOT NULL,
    h3_res9         BIGINT NOT NULL,
    home_geo        GEOGRAPHY(POINT, 4326),
    accuracy_m      REAL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_loc_geo    ON user_locations USING GIST (geo);
CREATE INDEX idx_user_loc_h3r8   ON user_locations (h3_res8);

-- ── 2.4 Society / Community Groups (created before posts: posts.society_id refs it) ──
CREATE TYPE member_role AS ENUM ('resident', 'committee', 'admin');
CREATE TYPE join_status  AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE verify_method AS ENUM ('geo_fence', 'document_ocr', 'admin_invite');

CREATE TABLE societies (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name            VARCHAR(160) NOT NULL,
    geo_center      GEOGRAPHY(POINT, 4326) NOT NULL,
    geo_fence       GEOGRAPHY(POLYGON, 4326),
    fence_radius_m  INTEGER DEFAULT 150,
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
    flat_number     VARCHAR(20),
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (society_id, user_id)
);

CREATE INDEX idx_members_user ON society_members (user_id) WHERE status = 'approved';

CREATE TABLE society_invites (
    token_hash      TEXT PRIMARY KEY,
    society_id      UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
    issued_by       UUID NOT NULL REFERENCES users(id),
    max_uses        INTEGER NOT NULL DEFAULT 1,
    used_count      INTEGER NOT NULL DEFAULT 0,
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE society_verification_docs (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    society_id      UUID NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doc_url         TEXT NOT NULL,
    ocr_result      JSONB,
    review_status   join_status NOT NULL DEFAULT 'pending',
    reviewed_by     UUID REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── 2.2 Posts & Feeds ────────────────────────────────────────────────────
CREATE TYPE post_type AS ENUM ('update', 'alert', 'activity_partner', 'recommendation', 'lost_found');
CREATE TYPE visibility AS ENUM ('public_radius', 'society_only');

CREATE TABLE posts (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type            post_type NOT NULL DEFAULT 'update',
    body            TEXT,
    body_lang       VARCHAR(10),
    media_urls      JSONB DEFAULT '[]',

    geo             GEOGRAPHY(POINT, 4326) NOT NULL,
    h3_res8         BIGINT NOT NULL,
    h3_res9         BIGINT NOT NULL,

    visibility      visibility NOT NULL DEFAULT 'public_radius',
    radius_m        INTEGER NOT NULL DEFAULT 3000,
    society_id      UUID REFERENCES societies(id) ON DELETE CASCADE,

    activity_at     TIMESTAMPTZ,
    expires_at      TIMESTAMPTZ,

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

CREATE TABLE post_likes (
    post_id         UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE post_comments (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id         UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_comments_post ON post_comments (post_id, created_at ASC);

-- ── 2.3 Local Business Listings ──────────────────────────────────────────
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
    locality        VARCHAR(120),

    launched_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_verified     BOOLEAN NOT NULL DEFAULT FALSE,
    rating_avg      NUMERIC(2,1) DEFAULT 0.0,
    rating_count    INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_biz_geo        ON businesses USING GIST (geo);
CREATE INDEX idx_biz_h3r8_cat   ON businesses (h3_res8, category);
CREATE INDEX idx_biz_new        ON businesses (h3_res8, launched_at DESC)
                                 WHERE launched_at > (now() - INTERVAL '30 days');

-- ── Refresh tokens (identity module) ─────────────────────────────────────
CREATE TABLE refresh_tokens (
    token_hash      TEXT PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at      TIMESTAMPTZ NOT NULL,
    revoked_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_refresh_user ON refresh_tokens (user_id);

-- ── Push tokens (notifications module) ───────────────────────────────────
CREATE TABLE push_tokens (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fcm_token       TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, fcm_token)
);
