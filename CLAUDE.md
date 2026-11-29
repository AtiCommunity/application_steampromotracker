# Soldes Steam

Application Android, Windows et Linux (Omarchy), avec un serveur sur VPS, qui présente les soldes Steam de la semaine et leur historique.

## À lire avant de travailler

- Conception validée : `docs/superpowers/specs/2026-11-29-soldes-steam-design.md`. Elle fait foi.
- Plan en cours : `docs/superpowers/plans/2026-11-29-soldes-steam-1-essai-steam.md`.

## État

- La conception est validée. Aucune ligne de code n'est écrite.
- Le plan 1 (essai Steam) attend la relecture de l'utilisateur et le choix du mode d'exécution : `superpowers:executing-plans` (recommandé) ou `superpowers:subagent-driven-development`. Demander les deux avant de coder.
- Les cases du plan servent de suivi : les cocher au fur et à mesure.
- Les plans 2 à 5 (serveur, applications, notifications, finition et déploiement) ne sont pas écrits. Les rédiger avec `superpowers:writing-plans`, un à la fois, après la réussite de l'étape précédente.
- La tâche 2 du plan 1 est un point d'arrêt : si les données nécessaires manquent, prévenir l'utilisateur avant de continuer.

## Règles

- Communiquer en français.
- Ne jamais écrire une clé d'API, un mot de passe ou un identifiant d'accès dans un fichier versionné, une fixture, un journal ou la conversation. Les clés passent par des variables d'environnement, définies par l'utilisateur.
- SteamDB n'est jamais utilisé.
- Seul le paquet `soldes.steam` appelle l'API de données Steam.
- La génération de texte par IA dans l'application a été retirée du projet.
- Développement piloté par les tests.
