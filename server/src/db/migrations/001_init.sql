CREATE TABLE accounts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  steamid text NOT NULL UNIQUE,
  persona_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  country text NOT NULL DEFAULT 'FR',
  min_discount int NOT NULL DEFAULT 1 CHECK (min_discount BETWEEN 1 AND 100),
  locale text NOT NULL DEFAULT 'fr',
  personal_key bytea,
  personal_key_invalid boolean NOT NULL DEFAULT false,
  -- Alertes : les types voulus, l'heure (heure de Paris) du résumé, le dernier résumé envoyé et le dernier essai sans succès (pause d'une heure).
  notify_follow boolean NOT NULL DEFAULT true,
  notify_wishlist boolean NOT NULL DEFAULT true,
  notify_taste boolean NOT NULL DEFAULT false,
  notify_hour int NOT NULL DEFAULT 18 CHECK (notify_hour BETWEEN 0 AND 23),
  last_digest_at timestamptz,
  digest_attempt_at timestamptz
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions (account_id);

CREATE TABLE openid_nonces (
  nonce text PRIMARY KEY,
  seen_at timestamptz NOT NULL
);

CREATE TABLE libraries (
  account_id bigint PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  games jsonb NOT NULL,
  read_at timestamptz NOT NULL
);

-- Liste de souhaits du compte : lue à chaque classement, la dernière lecture est gardée si Steam est en panne, effacée s'il la dit privée ou vide.
CREATE TABLE wishlists (
  account_id bigint PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  appids int[] NOT NULL,
  read_at timestamptz NOT NULL
);

-- Catalogue partagé : collecté par le serveur seul, une fois par journée de collecte et par pays.
CREATE TABLE catalog_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country text NOT NULL,
  week_start date NOT NULL,
  collected_at timestamptz NOT NULL
);
CREATE INDEX ON catalog_runs (country, week_start, id);

-- Noms des étiquettes de la boutique, une langue de Steam à la fois, relus au plus une fois par jour.
CREATE TABLE tags (
  language text NOT NULL,
  id int NOT NULL,
  name text NOT NULL,
  read_at timestamptz NOT NULL,
  PRIMARY KEY (language, id)
);

-- Étiquettes, avis et image d'un jeu, communs à tous les comptes.
CREATE TABLE game_infos (
  appid int PRIMARY KEY,
  tag_ids int[] NOT NULL,
  review_percent int,
  review_count int NOT NULL,
  -- Borne basse de Wilson des avis (ranking-rules.ts), calculée à l'enregistrement : « Mieux notés » la trie.
  quality real NOT NULL,
  image_url text,
  is_game boolean NOT NULL,
  read_at timestamptz NOT NULL
);

-- Un jeu par pays et par semaine : dernier état, meilleure remise de la semaine, première apparition.
CREATE TABLE catalog_games (
  country text NOT NULL,
  week_start date NOT NULL,
  appid int NOT NULL,
  name text NOT NULL,
  search_name text NOT NULL,
  discount_pct int NOT NULL,
  best_discount_pct int NOT NULL,
  final_cents int NOT NULL,
  original_cents int NOT NULL,
  formatted_price text NOT NULL,
  ends_at timestamptz,
  first_run_id bigint NOT NULL REFERENCES catalog_runs (id),
  last_run_id bigint NOT NULL REFERENCES catalog_runs (id),
  first_seen_at timestamptz NOT NULL,
  ended_at timestamptz,
  PRIMARY KEY (country, week_start, appid)
);
CREATE INDEX ON catalog_games (country, week_start, discount_pct);
CREATE INDEX ON catalog_games (country, week_start, search_name text_pattern_ops);

-- Le classement d'un compte : ses sélections de la semaine, sans prix ni nom (ils sont dans le catalogue).
CREATE TABLE collections (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  collected_at timestamptz NOT NULL,
  week_start date NOT NULL,
  country text NOT NULL,
  library_read_at timestamptz NOT NULL,
  library_stale boolean NOT NULL,
  -- ok : lue ; stale : en panne, l'ancienne est gardée ; private : inaccessible, aucune ancienne ; none : pas lue.
  wishlist_state text NOT NULL DEFAULT 'none' CHECK (wishlist_state IN ('ok', 'stale', 'private', 'none')),
  -- Faux : « Pour vous » suit les avis, faute de temps de jeu ou d'étiquettes pour deviner les goûts.
  taste boolean NOT NULL
);
CREATE INDEX ON collections (account_id, collected_at);

-- Le score « Pour vous » de chaque jeu en promo de la semaine pour un compte : celui de sa dernière collecte.
CREATE TABLE account_scores (
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  week_start date NOT NULL,
  appid int NOT NULL,
  score real NOT NULL,
  PRIMARY KEY (account_id, week_start, appid)
);

-- Les jeux que le compte suit ou masque ; le nom est gardé pour les afficher même hors catalogue.
CREATE TABLE game_marks (
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  appid int NOT NULL,
  mark text NOT NULL CHECK (mark IN ('follow', 'hide')),
  name text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, appid)
);

-- Alertes préparées par le classement : une par jeu, par semaine et par type ; sent_at vide tant que non envoyée.
CREATE TABLE alerts (
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  appid int NOT NULL,
  kind text NOT NULL CHECK (kind IN ('follow', 'wishlist', 'taste')),
  week_start date NOT NULL,
  discount_pct int NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL,
  sent_at timestamptz,
  PRIMARY KEY (account_id, appid, week_start, kind)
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

CREATE TABLE settings (
  name text PRIMARY KEY,
  value bytea NOT NULL
);
