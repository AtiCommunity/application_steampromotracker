-- Captures et trailers de Steam, lus à la première ouverture d'une fiche puis gardés (media vide : Steam n'en a pas).
CREATE TABLE game_media (
  appid int PRIMARY KEY,
  media jsonb NOT NULL,
  fetched_at timestamptz NOT NULL
);
