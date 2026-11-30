CREATE TABLE accounts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  steamid text NOT NULL UNIQUE,
  persona_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  country text NOT NULL DEFAULT 'FR',
  min_discount int NOT NULL DEFAULT 50 CHECK (min_discount BETWEEN 50 AND 100),
  locale text NOT NULL DEFAULT 'fr',
  personal_key bytea,
  personal_key_invalid boolean NOT NULL DEFAULT false
);

CREATE TABLE invites (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  used_at timestamptz,
  used_by bigint REFERENCES accounts (id) ON DELETE SET NULL
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions (account_id);

CREATE TABLE signups (
  token_hash bytea PRIMARY KEY,
  steamid text NOT NULL,
  persona_name text,
  expires_at timestamptz NOT NULL
);

CREATE TABLE openid_nonces (
  nonce text PRIMARY KEY,
  seen_at timestamptz NOT NULL
);

CREATE TABLE libraries (
  account_id bigint PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  games jsonb NOT NULL,
  read_at timestamptz NOT NULL
);

CREATE TABLE collections (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  collected_at timestamptz NOT NULL,
  week_start date NOT NULL,
  country text NOT NULL,
  min_discount int NOT NULL,
  library_read_at timestamptz NOT NULL,
  library_stale boolean NOT NULL
);
CREATE INDEX ON collections (account_id, collected_at);

CREATE TABLE collection_games (
  collection_id bigint NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
  appid int NOT NULL,
  rank int NOT NULL,
  name text NOT NULL,
  discount_pct int NOT NULL,
  final_cents int NOT NULL,
  original_cents int NOT NULL,
  formatted_price text NOT NULL,
  ends_at timestamptz,
  image_url text,
  review_percent int,
  review_count int NOT NULL,
  is_new boolean NOT NULL,
  ended_at timestamptz,
  PRIMARY KEY (collection_id, appid)
);

CREATE TABLE collection_failures (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  failed_at timestamptz NOT NULL,
  reason text NOT NULL
);
CREATE INDEX ON collection_failures (account_id, failed_at);

CREATE TABLE push_subscriptions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  session_hash bytea NOT NULL REFERENCES sessions (token_hash) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL
);
