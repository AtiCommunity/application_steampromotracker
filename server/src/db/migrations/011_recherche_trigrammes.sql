-- La recherche par nom (LIKE '%mot%') parcourait toute la semaine d'un pays : un index de trigrammes la rend rapide.
-- L'extension est posée dans « public » (et son opérateur cité avec son schéma) pour ne dépendre d'aucun search_path.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE INDEX catalog_games_search_name_trgm ON catalog_games USING gin (search_name public.gin_trgm_ops);
