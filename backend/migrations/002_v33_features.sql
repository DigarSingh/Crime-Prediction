-- CrimeSafe AI v3.3 Neon Postgres 18 Additive Migration
-- Safe to re-run (idempotent). RLS intentionally left OFF for compatibility with Neon Realtime.

CREATE TABLE IF NOT EXISTS citizen_watchlist (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(128) NOT NULL,
    label VARCHAR(140) NOT NULL,
    city VARCHAR(100),
    state VARCHAR(100),
    state_code INTEGER,
    district_code INTEGER,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_citizen_watchlist_user_id ON citizen_watchlist (user_id);
CREATE INDEX IF NOT EXISTS idx_citizen_watchlist_user_ts ON citizen_watchlist (user_id, created_at);

CREATE TABLE IF NOT EXISTS safety_digests (
    id SERIAL PRIMARY KEY,
    invocation_id VARCHAR(160) NOT NULL UNIQUE,
    scheduled_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    total_reports INTEGER NOT NULL DEFAULT 0,
    pending_reports INTEGER NOT NULL DEFAULT 0,
    verified_reports INTEGER NOT NULL DEFAULT 0,
    active_sos INTEGER NOT NULL DEFAULT 0,
    predictions_count INTEGER NOT NULL DEFAULT 0,
    summary_json JSON NOT NULL DEFAULT '{}'::json,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_safety_digests_scheduled_at ON safety_digests (scheduled_at);

-- Full-text search index over verified police stations (name, city, address, facilities)
CREATE INDEX IF NOT EXISTS idx_police_stations_fts
    ON police_stations
    USING GIN (to_tsvector('english', coalesce(name, '') || ' ' || coalesce(city, '') || ' ' || coalesce(address, '') || ' ' || coalesce(officer_in_charge, '') || ' ' || coalesce(facilities::text, '')));
