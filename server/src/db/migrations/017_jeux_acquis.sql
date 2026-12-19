-- Première lecture de chaque jeu dans la bibliothèque d'un compte (Steam ne donne pas la date d'achat).
-- `baseline` : jeu déjà présent à la toute première lecture du compte, donc jamais « acheté cette semaine-là ».
CREATE TABLE owned_games (
  account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  appid integer NOT NULL,
  first_seen_at timestamptz NOT NULL,
  baseline boolean NOT NULL,
  PRIMARY KEY (account_id, appid)
);
