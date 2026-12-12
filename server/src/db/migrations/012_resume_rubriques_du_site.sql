-- Résumé quotidien : rubriques du site (nouveautés, grosses remises, mieux notés, derniers jours), désactivées par défaut.
ALTER TABLE accounts ADD COLUMN notify_site boolean NOT NULL DEFAULT false;
