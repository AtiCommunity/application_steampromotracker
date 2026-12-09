-- La raison de chaque recommandation de « Pour vous » : le jeu de référence le plus proche (joué, aimé ou souhaité).
-- Vides pour un jeu classé sans raison ; `reason_name` absent : jamais affichée.
ALTER TABLE account_scores
  ADD COLUMN reason_kind text CHECK (reason_kind IN ('played', 'liked', 'wishlist', 'taste')),
  ADD COLUMN reason_appid int,
  ADD COLUMN reason_name text;
