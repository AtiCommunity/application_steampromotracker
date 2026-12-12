-- Budget des appels à Steam : un compteur par jour (UTC) et par usage, partagé par tous les collecteurs.
-- Aucune donnée de compte.

CREATE TABLE steam_calls (
  day date NOT NULL,
  kind text NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);
