# Filtre de contenu adulte (NSFW)

Demandé par Antoine le 2026-12-05. Conception courte (petit changement) : à valider avant tout code.

## Intention

Des jeunes peuvent être amenés à utiliser le site. Les jeux à caractère sexuel ne doivent pas leur apparaître : le filtre est **activé par défaut** et se désactive dans les Paramètres.

## Règles

- Réglage « Masquer les jeux à contenu adulte » dans les Paramètres, **par compte** (suit la personne d'un appareil à l'autre), **activé par défaut** pour tous les comptes, y compris existants.
- Activé : un jeu portant au moins une étiquette Steam de l'ensemble `ADULT_TAG_IDS` n'apparaît **nulle part** : accueil, « Tout », catégories, recherche, totaux (`total`/`hidden`), étiquettes populaires, compte des semaines, alertes et résumé quotidien. Masqué, pas flouté.
- Un jeu masqué par ce filtre reste suivi s'il l'était (la marque n'est pas effacée) ; il réapparaît si le filtre est désactivé.
- Textes FR/EN dans `web/src/i18n/`, avec une phrase honnête : le filtre repose sur les étiquettes des joueurs et peut laisser passer quelques jeux.
- Tests sans appeler Steam.

## Données

- On collecte déjà `tag_ids` (jusqu'à 20 par jeu, `game_infos`). Aucune nouvelle collecte, le filtre vaut tout de suite pour les jeux en base.
- `ADULT_TAG_IDS` (constante, `server/src/selection/adult.ts`) : « Sexual Content », « Nudity », « NSFW », « Hentai ». « Mature » est exclue (englobe la simple violence). Les identifiants sont ceux que je connais de Steam (12095, 6650, 24904, 9130) ; **à confirmer** contre la table `tags` du serveur d'Antoine.
- Migration `004_filtre_contenu_adulte.sql` : `accounts.hide_adult boolean NOT NULL DEFAULT true`.

## Non-buts

Pas de floutage, pas de classement d'âge, pas de descripteurs de contenu officiels, pas de code parental.

## Anti-but

Un réglage désactivé par défaut, ou propre à un appareil.

## Approches

- **A. Étiquettes déjà collectées, filtre à la lecture (choisie)** : immédiat, sans collecte ni appel Steam ; fiabilité limitée par les étiquettes des joueurs.
- B. Descripteurs de contenu officiels de Steam : plus fiables, mais forme de la réponse non vérifiée et relevé à lancer par Antoine. Pourra renforcer A plus tard.
- C. Colonne `is_adult` calculée à la collecte : requêtes plus simples, mais exige de recalculer les jeux déjà en base.

## Au réalisateur

Un fragment SQL partagé `adultClause` appliqué dans `routes/weeks.ts` (listes, totaux, semaines, étiquettes), `collect/alerts.ts` (`queueAlerts`) et `push/digest.ts` (`STILL_VALID`) ; `PATCH /api/me` accepte `hideAdult` ; type dans `api.ts` ; interrupteur dans `views/settings/Preferences.tsx`. Mettre à jour `docs/serveur.md`, README et CHANGELOG si besoin.
