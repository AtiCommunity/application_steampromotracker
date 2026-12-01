-- Catégories de la semaine. Les valeurs par défaut décrivent les collectes déjà faites (tout
-- relevait de « Pour vous ») et laissent la version précédente écrire sans connaître ces colonnes.
ALTER TABLE collections ADD COLUMN ranked boolean NOT NULL DEFAULT false;

ALTER TABLE collection_games
  ADD COLUMN for_you boolean NOT NULL DEFAULT true,
  ADD COLUMN top_rated boolean NOT NULL DEFAULT false,
  ADD COLUMN top_discount boolean NOT NULL DEFAULT false;
