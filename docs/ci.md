# Automatisations GitHub

## Vérifications de chaque Pull Request vers `main` (`.github/workflows/ci.yml`)

| Vérification | Contenu |
|---|---|
| `tests` | `npm run typecheck`, `npm run test:all` (avec PostgreSQL 18 en conteneur de service), `npm run build -w @soldes/web` (politique de contenu comprise) |
| `e2e` | essais de navigateur en Chromium seulement : `E2E_BROWSERS=chromium npm run e2e -w @soldes/web` |
| `megalinter` | MegaLinter, saveur javascript, configuré par `.mega-linter.yml` ; bloquant, sans correction automatique |

La CI n'appelle jamais Steam ni de vrai service de notification, et n'utilise aucun secret (jeton automatique de GitHub seulement). Les rapports de MegaLinter et les traces des e2e en échec sont gardés 7 jours en artefacts.

En local : `npm run typecheck`, `npm test` (sans base), `npm run test:all` (avec `TEST_DATABASE_URL`).

## Migration vers la CI commune (en cours)

Objectif : la CI de l'organisation (`AtiCommunity/shared-workflows`, `commune.yml`) reprend exactement ces vérifications (PostgreSQL de test via le script `test:all`, e2e Chromium, MegaLinter avec le `.mega-linter.yml` du dépôt) et ajoute gitleaks, revue des dépendances et Trivy. Les scripts racine `build` et `e2e` existent pour elle. Tant que le ruleset d'organisation n'est pas actif et n'a pas tourné sur une PR du dépôt, `ci.yml` reste ; il sera ensuite supprimé.

## Versions et notes (`.github/workflows/release.yml`, release-please)

`release.yml` appelle le workflow réutilisable `release-please.yml` de `shared-workflows`, épinglé par empreinte de commit (à mettre à jour après fusion de ce dépôt). La configuration reste ici (`release-please-config.json`).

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
