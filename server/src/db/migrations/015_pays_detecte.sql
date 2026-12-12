-- Pays déduit à la création du compte (profil Steam, sinon IP) : sert à prévenir quand le magasin choisi à la main diffère.
-- Vide pour les comptes existants (aucun avertissement pour eux).
ALTER TABLE accounts ADD COLUMN detected_country text;
