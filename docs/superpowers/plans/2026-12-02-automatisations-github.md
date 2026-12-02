# Automatisations GitHub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vérifier chaque Pull Request vers `main` (MegaLinter, tests, e2e) et préparer les versions et leurs notes avec release-please.

**Architecture:** Deux workflows GitHub Actions : `ci.yml` (jobs `megalinter`, `tests`, `e2e`) et `release.yml` (release-please, Pull Request de release validée par l'utilisateur). Aucun secret : jeton automatique seulement.

**Tech Stack:** GitHub Actions, MegaLinter (saveur javascript), release-please, Node 26, PostgreSQL 18, Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-02-automatisations-github-design.md`

## Global Constraints

- Node 26, PostgreSQL 18 (comme `package.json`, `Dockerfile`, `compose.yaml`).
- La CI n'appelle jamais Steam ni de vrai service de notification ; aucun secret dans un fichier.
- Aucun contournement de la protection de `main` ; ni fusion, ni étiquette, ni suppression de branche sans demande de l'utilisateur.
- Actions épinglées par version majeure : `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-artifact@v7`, `oxsecurity/megalinter/flavors/javascript@v10`, `googleapis/release-please-action@v5`.
- Permissions minimales par job. Commits en Conventional Commits français.
- Noms de jobs exacts : `megalinter`, `tests`, `e2e` (vérifications obligatoires de la règle de protection).

## Review Focus

- Aucun test ne s'exécute sans base : le job `tests` doit échouer, pas passer à vide, si PostgreSQL ne répond pas (`test:all` exige `TEST_DATABASE_URL`).
- Un `fix:`/`feat:` sans `!` ne doit jamais produire une version majeure (vérifié à la lecture de la config release-please).
- Le `CHANGELOG.md` existant (entrée 1.0.0 écrite à la main) ne doit pas être réécrit.
- Un échec de MegaLinter doit faire échouer le job (pas de `DISABLE_ERRORS`).
- Les e2e ne doivent pas dépendre d'un Chromium installé localement (`E2E_CHROMIUM_PATH` absent).

---

### Task 1: Job `tests`

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: workflow `CI`, déclenché sur `pull_request` vers `main` et `workflow_dispatch`, avec le job `tests` ; les tâches 2 et 3 ajoutent des jobs au même fichier.

- [ ] **Step 1: Écrire `ci.yml` avec le job `tests`** : `permissions: contents: read` ; `concurrency` par référence avec annulation des exécutions précédentes ; service `postgres:18` (`POSTGRES_HOST_AUTH_METHOD: trust`, health check `pg_isready`, port 5432) ; étapes `checkout`, `setup-node` (`node-version: 26`, `cache: npm`), `npm ci`, `npm run typecheck`, `npm run test:all` avec `TEST_DATABASE_URL: postgres://postgres@localhost:5432/postgres`, `npm run build -w @soldes/web`.
- [ ] **Step 2: Vérifier la syntaxe** : `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/ci.yml'))"` ne doit rien afficher. Vérifier que `npm run test:all` (serveur puis web) est bien la commande documentée dans `CLAUDE.md`.
- [ ] **Step 3: Commit** `ci: tests, vérification des types et construction du web`.

### Task 2: Job `e2e`

**Files:**
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Ajouter le job `e2e`** : mêmes `checkout`/`setup-node`/`npm ci` ; `npx playwright install --with-deps chromium` dans `web` (version fixée par `@playwright/test` 1.65.1) ; `E2E_BROWSERS=chromium npm run e2e -w @soldes/web` ; en cas d'échec, envoi de `web/test-results` avec `upload-artifact` (`if: failure()`, rétention 7 jours). `E2E_CHROMIUM_PATH` n'est pas défini.
- [ ] **Step 2: Vérifier la syntaxe** comme à la tâche 1.
- [ ] **Step 3: Commit** `ci: essais de navigateur en Chromium`.

### Task 3: Job `megalinter`

**Files:**
- Modify: `.github/workflows/ci.yml`
- Create: `.mega-linter.yml`

- [ ] **Step 1: Ajouter le job `megalinter`** : `permissions: contents: read` ; `checkout` avec `fetch-depth: 0` ; `oxsecurity/megalinter/flavors/javascript@v10` ; variable `VALIDATE_ALL_CODEBASE: true` ; envoi de `megalinter-reports` avec `upload-artifact` (`if: always()`). Pas de `DISABLE_ERRORS`.
- [ ] **Step 2: Écrire `.mega-linter.yml`** : `APPLY_FIXES: none`, `SHOW_ELAPSED_TIME: true`, `FILEIO_REPORTER: false`, `EXCLUDE` (via `FILTER_REGEX_EXCLUDE`) pour `node_modules`, `dist`, `package-lock.json`, `docs/superpowers`. Aucun linter désactivé à ce stade.
- [ ] **Step 3: Pousser et lire le rapport** : ouvrir la Pull Request, lire le résultat du job `megalinter`, puis corriger chaque alerte du code existant ou ajuster `.mega-linter.yml` (désactiver un linter précis dans `DISABLE_LINTERS` ou ajouter un fichier de règles) avec la raison en commentaire, jusqu'à ce que le job soit vert. Chaque correction : un commit `chore(lint): …` ou `style: …`.

### Task 4: release-please

**Files:**
- Create: `.github/workflows/release.yml`, `release-please-config.json`, `.release-please-manifest.json`

**Interfaces:**
- Consumes: version actuelle `1.0.0` (racine, `server/package.json`, `web/package.json`).

- [ ] **Step 1: `.release-please-manifest.json`** : `{ ".": "1.0.0" }`.
- [ ] **Step 2: `release-please-config.json`** : paquet `.` en `release-type: node`, `package-name: soldes-steam`, `changelog-path: CHANGELOG.md`, `include-v-in-tag: true`, `extra-files` pour `server/package.json` et `web/package.json` (chemin JSON `$.version`), `changelog-sections` : `feat`, `fix`, `perf`, `refactor`, `docs` visibles, les autres masqués. `bump-minor-pre-major` et `bump-patch-for-minor-pre-major` absents (la version est déjà ≥ 1.0).
- [ ] **Step 3: `release.yml`** : déclenché sur `push` vers `main` ; `permissions: contents: write, pull-requests: write` ; une étape `googleapis/release-please-action@v5` avec `config-file` et `manifest-file`. Pas de jeton personnel.
- [ ] **Step 4: Vérifier** que les trois fichiers sont du JSON/YAML valide (`python3 -c "import json,yaml; …"`) et que les chemins existent.
- [ ] **Step 5: Commit** `ci: version et notes de version avec release-please`.

### Task 5: Documentation

**Files:**
- Create: `docs/ci.md`
- Modify: `CLAUDE.md` (commandes et règles : mention des vérifications CI), `README.md` (lien vers `docs/ci.md`)

- [ ] **Step 1: Écrire `docs/ci.md`** : ce que fait chaque job ; comment lancer les mêmes vérifications en local ; fonctionnement de la Pull Request de release (fusion par l'utilisateur seul, étiquette et Release créées à ce moment-là) ; `Release-As: X.Y.Z` en dernière ligne de la description d'une Pull Request fusionnée en squash ; les deux réglages à faire par l'utilisateur (« Allow GitHub Actions to create and approve pull requests », vérifications obligatoires `megalinter`, `tests`, `e2e`).
- [ ] **Step 2: Mettre à jour `CLAUDE.md` et `README.md`** avec un renvoi d'une ligne vers `docs/ci.md`.
- [ ] **Step 3: Commit** `docs: automatisations GitHub`.

### Task 6: Pull Request et suivi

- [ ] **Step 1: Ouvrir la Pull Request** `ci: ajouter les automatisations GitHub (MegaLinter, tests, versions)` vers `main`, avec l'attribution du projet ; assigner Atineon puis demander sa relecture.
- [ ] **Step 2: S'abonner à l'activité de la Pull Request** et corriger les échecs de CI sur la même branche, sans désactiver ni mettre en quarantaine un test.
