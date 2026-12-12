-- Noms des jeux dans la langue d'interface (lus chez Steam à faible priorité, jamais au-delà de la moitié du budget du jour).
-- Un jeu sans nom dans la langue du lecteur garde le nom du catalogue de son pays.
CREATE TABLE game_names (
  appid integer NOT NULL,
  language text NOT NULL,
  name text NOT NULL,
  read_at timestamptz NOT NULL,
  PRIMARY KEY (appid, language)
);

-- Langues d'interface vues récemment (comptes et visiteurs) : seules celles-là ont leurs noms de jeux lus.
CREATE TABLE used_languages (
  language text PRIMARY KEY,
  seen_at timestamptz NOT NULL
);
