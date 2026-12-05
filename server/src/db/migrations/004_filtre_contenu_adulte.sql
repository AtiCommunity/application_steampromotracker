-- Filtre de contenu adulte : actif par défaut, y compris pour les comptes existants (des jeunes peuvent utiliser le site).
ALTER TABLE accounts ADD COLUMN hide_adult boolean NOT NULL DEFAULT true;
