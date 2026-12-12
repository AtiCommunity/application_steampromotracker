-- Statistiques d'usage et accès administrateur.
-- Aucune adresse IP : un visiteur du jour est une empreinte (IP + navigateur + sel du jour) ; le sel est effacé
-- le lendemain, donc l'empreinte ne se recoupe pas d'un jour à l'autre.

CREATE TABLE usage_salts (
  day date PRIMARY KEY,
  salt bytea NOT NULL
);

CREATE TABLE usage_visitors (
  day date NOT NULL,
  hash bytea NOT NULL,
  signed_in boolean NOT NULL,
  PRIMARY KEY (day, hash)
);

-- kind : view (rubrique), country, locale, device (mobile|pc), status (5xx|429). Pays, langue et appareil
-- comptent une personne une fois par jour ; les rubriques comptent les lectures.
CREATE TABLE usage_daily (
  day date NOT NULL,
  kind text NOT NULL,
  key text NOT NULL,
  hits int NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, key)
);

CREATE TABLE usage_account_days (
  day date NOT NULL,
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  view text NOT NULL,
  hits int NOT NULL DEFAULT 0,
  PRIMARY KEY (day, account_id, view)
);
CREATE INDEX ON usage_account_days (account_id, day);

-- Lien d'accès à usage unique (haché) et appareils autorisés.
CREATE TABLE admin_links (
  token_hash bytea PRIMARY KEY,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE admin_devices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz,
  label text
);
