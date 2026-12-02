# Automatisations GitHub : vérifications et versions

## But

Chaque Pull Request est vérifiée sans intervention (lint, tests, construction), et les versions avec leurs notes sont préparées automatiquement à partir des commits, sans publier quoi que ce soit sans l'accord d'Antoine.

## Objectifs

- MegaLinter **bloquant** sur les Pull Requests vers `main`.
- Tests bloquants : `typecheck`, `npm test`, tests avec base (`test:all`, PostgreSQL 18 en conteneur de service), construction du web (`npm run build -w @soldes/web`, qui vérifie la politique de contenu).
- Tests de navigateur (e2e) en Chromium, dans un job séparé, bloquants eux aussi.
- Versions et notes : release-please, avec Pull Request de release que l'utilisateur fusionne lui-même ; l'étiquette `vX.Y.Z` et la Release GitHub ne sont créées qu'à cette fusion.

## Hors objectifs

- Aucun déploiement sur le VPS.
- Aucun correctif automatique poussé par la CI (ses commits ne relanceraient pas les vérifications).
- Pas d'Action Claude dans GitHub : la correction des échecs passe par l'abonnement de Claude à l'activité de la Pull Request.

## Contraintes

- La CI n'appelle jamais Steam ni de vrai service de notification ; aucun secret dans un fichier. Aucun secret n'est requis : les actions utilisent le jeton automatique de GitHub.
- Aucun contournement de la protection de `main` (règle de l'utilisateur, active si le dépôt devient public).
- Node 26 (comme `package.json` et le `Dockerfile`), PostgreSQL 18 (comme `compose.yaml`).
- Une branche par sujet, titres de Pull Request et commits en Conventional Commits français.

## Approches considérées

1. **release-please (retenue)** : une Pull Request de release maintenue à jour, version déduite des commits (`fix:` correctif, `feat:` mineure, `!` ou `BREAKING CHANGE:` majeure). Elle respecte « rien d'étiqueté sans accord ».
2. semantic-release : publication entièrement automatique à chaque fusion, sans étape de validation. Écartée : contraire à la règle de ne rien étiqueter sans demande.
3. Version et notes à la main : écartée, c'est ce qu'on veut supprimer.

Choix de la version : par défaut déduite des commits ; pour l'imposer, écrire `Release-As: X.Y.Z` en dernière ligne de la description d'une Pull Request fusionnée en squash (documenté dans le dépôt). Pas de workflow manuel pour l'instant.

## Décisions de l'équipe de construction (choix de Claude, modifiables)

- Workflows dans `.github/workflows/` : `ci.yml` (jobs `megalinter`, `tests`, `e2e`), `release.yml` (release-please). Déclenchés sur les Pull Requests vers `main` ; `release.yml` aussi sur les poussées dans `main`.
- MegaLinter : saveur `javascript` (ou la plus proche), configuré par `.mega-linter.yml`, limité aux fichiers pertinents ; pas de correctif automatique ; rapport en artefact. La première exécution dira quelles alertes existent ; le code existant est corrigé ou les règles ajustées dans la même Pull Request pour que la CI soit verte avant de la rendre obligatoire.
- release-please en mode « node » sur le dépôt entier : versions de `package.json` racine, `server` et `web` synchronisées (`1.0.0`), `CHANGELOG.md` conservé avec son entrée 1.0.0 écrite à la main. Les types de commit visibles dans les notes : `feat`, `fix`, `perf`, `refactor`, `docs`.
- Permissions minimales par job ; actions épinglées par version.
- Les noms de jobs (`megalinter`, `tests`, `e2e`) serviront de vérifications obligatoires dans la règle de protection que l'utilisateur gère lui-même.

## À vérifier à l'exécution

- Les actions GitHub supportent Node 26 (`actions/setup-node`).
- Réglage du dépôt à activer par l'utilisateur : « Allow GitHub Actions to create and approve pull requests », nécessaire à release-please.
- Durée et stabilité des e2e sur les machines GitHub.
