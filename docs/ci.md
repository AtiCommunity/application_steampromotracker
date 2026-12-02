# Automatisations GitHub

## Vérifications de chaque Pull Request vers `main` (`.github/workflows/ci.yml`)

| Vérification | Contenu |
|---|---|
| `tests` | `npm run typecheck`, `npm run test:all` (avec PostgreSQL 18 en conteneur de service), `npm run build -w @soldes/web` (politique de contenu comprise) |
| `e2e` | essais de navigateur en Chromium seulement : `E2E_BROWSERS=chromium npm run e2e -w @soldes/web` |
| `megalinter` | MegaLinter, saveur javascript, configuré par `.mega-linter.yml` ; bloquant, sans correction automatique |

La CI n'appelle jamais Steam ni de vrai service de notification, et n'utilise aucun secret (jeton automatique de GitHub seulement). Les rapports de MegaLinter et les traces des e2e en échec sont gardés 7 jours en artefacts.

En local : `npm run typecheck`, `npm test` (sans base), `npm run test:all` (avec `TEST_DATABASE_URL`).

## Versions et notes (`.github/workflows/release.yml`, release-please)

À chaque fusion dans `main`, release-please met à jour une Pull Request « release » : prochaine version, notes ajoutées à `CHANGELOG.md`, versions de `package.json` (racine, `server`, `web`). **L'étiquette `vX.Y.Z` et la Release GitHub n'existent qu'une fois cette Pull Request fusionnée, par vous.**

La version se déduit des commits (Conventional Commits) : `fix:` donne un correctif, `feat:` une version mineure, `feat!:` ou un pied `BREAKING CHANGE:` une version majeure. Les types `test`, `chore`, `ci` et `style` n'apparaissent pas dans les notes.

Pour imposer une version : écrire `Release-As: X.Y.Z` en dernière ligne de la description d'une Pull Request fusionnée en « squash » (le pied passe dans le message du commit sur `main`).

## Réglages à faire dans GitHub (par le propriétaire du dépôt)

- Settings > Actions > General > « Allow GitHub Actions to create and approve pull requests » : nécessaire à release-please.
- Règle de protection de `main` (quand le dépôt le permet) : exiger les vérifications `tests`, `e2e` et `megalinter`.

## Mettre à jour les actions

Les actions sont épinglées par empreinte de commit, avec la version en commentaire (zizmor l'exige). Pour en changer, remplacer l'empreinte par celle de l'étiquette voulue (`git ls-remote https://github.com/<dépôt>.git refs/tags/<version>`) et le commentaire.

## Titre et étiquette des releases

Le nom d'une release est son étiquette seule (`v1.2.0`), sans le préfixe `soldes-steam` (`include-component-in-tag: false`). Une première release, créée avant ce réglage, avait le titre « soldes-steam: v1.1.0 » et l'étiquette `soldes-steam-v1.1.0` ; elle a été remplacée par `v1.0.0`. `last-release-sha` donne à release-please un point de départ tant que l'étiquette `v1.0.0` n'existe pas.

## Lancer la version 1.0.0

La 1.0.0 n'a jamais été publiée. Le manifeste (`.release-please-manifest.json`) dit `0.0.0` et la configuration impose `"release-as": "1.0.0"` : release-please ouvre donc une Pull Request « release 1.0.0 » après la fusion dans `main` d'un commit `fix:` ou `feat:`. En la fusionnant, vous créez l'étiquette `v1.0.0` et la release « v1.0.0 ». Ensuite, **retirer `release-as`** de `release-please-config.json` (Pull Request `chore:`), sinon la version resterait imposée. Les notes rédigées à la main sont gardées dans `CHANGELOG.md`, section « Notes de la 1.0.0 ».
