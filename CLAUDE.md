# Soldes Steam

Application web installable (PC et mobile), avec un serveur sur VPS, qui présente les soldes Steam de la semaine et leur historique.

## À lire avant de travailler

- Conception validée : `docs/superpowers/specs/2026-11-30-soldes-steam-web-design.md`. Elle fait foi.
- Plan en cours : `docs/superpowers/plans/2026-11-30-soldes-steam-web-2-serveur.md`, branche `feat/serveur`, en attente de relecture par l'utilisateur.
- Plan 1 (essai Steam) : `docs/superpowers/plans/2026-11-30-soldes-steam-web-1-essai-steam.md`, encore ouvert (voir État).

## État

- Plan 1, branche `feat/essai-steam-ts` : tâches 1 et 2 terminées (cinq captures, compte de l'utilisateur ; décision : continuer). Tâches 3 à 5 terminées. Tâche 6 : rapport lancé avec succès sur le VPS (FR 50 et 70 %, US) ; restent la comparaison avec la boutique, les devises GB, CH et CA, et le plafond de promos (2000, atteint).
- À vérifier avant d'ouvrir à d'autres : bibliothèque publique et privée d'un autre compte.
- Exécution choisie : directe (`superpowers:executing-plans`).
- Les commandes qui appellent Steam sont lancées par l'utilisateur, avec ses clés.
- Les plans 3 à 5 (application web, notifications, finition et déploiement) ne sont pas écrits. Les rédiger avec `superpowers:writing-plans`, un à la fois, après la réussite de l'étape précédente.
- L'ancien code Python (abandonné pour le tout TypeScript) reste dans l'historique : commit `f292c1c`.

## Git

- Dépôt : `git@github.com:AtiCommunity/application_steampromotracker.git` (anciennement `application_SteamPromotion`)
- Ne pas développer sur `main`. Une branche par sujet : `feat/…`, `fix/…`, `docs/…`, `chore/…`, `test/…`, `refactor/…`, en minuscules avec des tirets.
- Messages de commit au format Conventional Commits (`feat:`, `fix:`, `docs:`…).

## Règles

- Communiquer en français.
- Ne jamais écrire une clé d'API, un mot de passe ou un identifiant d'accès dans un fichier versionné, une fixture, un journal ou la conversation. Les clés passent par des variables d'environnement, définies par l'utilisateur.
- SteamDB n'est jamais utilisé.
- Seul `server/src/steam/` définit les appels à l'API de données Steam.
- La génération de texte par IA dans l'application a été retirée du projet.
- Compatibilité : versions à jour des navigateurs courants ; détecter les capacités, pas le nom du navigateur.
- Développement piloté par les tests.
- Sur le VPS, rien ne s'installe en dehors de Docker et Docker Compose : tout s'exécute en conteneur, y compris l'essai Steam (`docker compose run --rm steam`). Le Docker Compose du serveur (Node, PostgreSQL, Caddy) ouvre le plan 2.
