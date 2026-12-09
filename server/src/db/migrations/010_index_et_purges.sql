-- L'historique d'un jeu lit une ligne par semaine pour (appid, pays) : la clé primaire commence par le pays et la semaine,
-- elle ne sert pas à ce chemin.
CREATE INDEX ON catalog_games (appid, country, week_start DESC);
-- Les nettoyages horaires (db/purge.ts) cherchent par date.
CREATE INDEX ON sessions (expires_at);
CREATE INDEX ON openid_nonces (seen_at);
