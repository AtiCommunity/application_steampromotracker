# Automatisations GitHub

## Vérifications de chaque Pull Request vers `main` : CI commune

Le dépôt n'a plus de CI propre (`ci.yml` supprimé). Les vérifications viennent de `AtiCommunity/shared-workflows` (`commune.yml`, imposée par le ruleset d'organisation) :

| Vérification | Contenu |
|---|---|
| tests (Node + PostgreSQL) | `typecheck`, `test:all` avec PostgreSQL 18 de test, `build` (politique de contenu comprise) |
| e2e (Chromium) | `npm run e2e` (`E2E_BROWSERS=chromium`, `--trace off`) |
| MegaLinter | `.mega-linter.yml` du dépôt ; bloquant, sans correction automatique |
| en plus | gitleaks, zizmor + actionlint, revue des dépendances, Trivy ; CodeQL reste en « default setup » GitHub |

Les scripts racine `build` et `e2e` existent pour la commune. La CI n'appelle jamais Steam ni de vrai service de notification. **Si la commune n'est pas active, plus aucun test ne tourne sur les PR.**

En local : `npm run typecheck`, `npm test` (sans base), `npm run test:all` (avec `TEST_DATABASE_URL`).

## Migration vers la CI commune (en cours)

Objectif : la CI de l'organisation (`AtiCommunity/shared-workflows`, `commune.yml`) reprend exactement ces vérifications (PostgreSQL de test via le script `test:all`, e2e Chromium, MegaLinter avec le `.mega-linter.yml` du dépôt) et ajoute gitleaks, revue des dépendances et Trivy. Les scripts racine `build` et `e2e` existent pour elle. Tant que le ruleset d'organisation n'est pas actif et n'a pas tourné sur une PR du dépôt, `ci.yml` reste ; il sera ensuite supprimé.

## Versions et notes (`.github/workflows/release.yml`, release-please)

`release.yml` appelle le workflow réutilisable `release-please.yml` de `shared-workflows`, épinglé par empreinte de commit (commit de `main`). La configuration reste ici (`release-please-config.json`).

À chaque fusion dans `main`, release-please met à jour une Pull Request « release » : prochaine version, notes ajoutées à `CHANGELOG.md`, versions de `package.json` (racine, `server`, `web`). **L'étiquette `vX.Y.Z` et la Release GitHub n'existent qu'une fois cette Pull Request fusionnée, par vous.**

La version se déduit des commits (Conventional Commits) : `fix:` donne un correctif, `feat:` une version mineure, `feat!:` ou un pied `BREAKING CHANGE:` une version majeure. Les types `test`, `chore`, `ci` et `style` n'apparaissent pas dans les notes.

Pour imposer une version : écrire `Release-As: X.Y.Z` en dernière ligne de la description d'une Pull Request fusionnée en « squash » (le pied passe dans le message du commit sur `main`).

## Réglages à faire dans GitHub (par le propriétaire du dépôt)

- Settings > Actions > General > « Allow GitHub Actions to create and approve pull requests » : nécessaire à release-please.
- Règle de protection de `main` (quand le dépôt le permet) : exiger les vérifications `tests`, `e2e` et `megalinter`.

## Mettre à jour les actions

Les actions sont épinglées par empreinte de commit, avec la version en commentaire (zizmor l'exige). Pour en changer, remplacer l'empreinte par celle de l'étiquette voulue (`git ls-remote https://github.com/<dépôt>.git refs/tags/<version>`) et le commentaire.

## Titre et étiquette des releases

Le nom d'une release est son étiquette seule (`v1.2.0`), sans le préfixe `soldes-steam` (`include-component-in-tag: false`). Une première release, créée avant ce réglage, avait le titre « soldes-steam: v1.1.0 » et l'étiquette `soldes-steam-v1.1.0` ; elle a été remplacée par `v1.0.0`.

## Version 1.0.0 publiée

La 1.0.0 est publiée (étiquette `v1.0.0`, manifeste à `1.0.0`). `release-as` et `last-release-sha` ont été retirés de `release-please-config.json` : tant que `release-as` y restait, release-please proposait 1.0.0 à chaque fois au lieu d'incrémenter. Désormais la version suit les commits depuis `v1.0.0` : `fix:` donne un correctif (1.0.x), `feat:` une version mineure (1.x.0), `feat!:` ou `BREAKING CHANGE` une version majeure. Les notes rédigées à la main sont gardées dans `CHANGELOG.md`, section « Notes de la 1.0.0 ».
