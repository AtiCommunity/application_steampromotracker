# Écran de la semaine par catégories : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Présenter la semaine par catégories : un accueil qui les réunit et un onglet détaillé par catégorie.

**Architecture:** À chaque collecte, le serveur enregistre en plus de « Pour vous » les mieux notés et les grosses remises tirés du catalogue déjà lu, et marque l'appartenance de chaque jeu. L'API renvoie la semaine à plat avec ces marques ; l'application filtre et ordonne chaque catégorie avec les mêmes règles que le serveur, ce qui couvre aussi les semaines sans classement et les données déjà gardées sur l'appareil.

**Tech Stack:** celle du dépôt (TypeScript, Node 26, Fastify, PostgreSQL, React 19, Vite, Vitest, Playwright). Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-01-soldes-steam-categories-design.md`

**Branche :** `feat/categories-semaine`, partie de `feat/application-web`.

## Global Constraints

- Catégories : jeux seuls, remise ≥ seuil du compte, jeux possédés exclus, prix du pays du compte.
- Tailles par collecte : « Pour vous » 50 au plus (sélection inchangée) ; « Mieux notés » 30 ; « Grosses remises » 30, avec au moins 50 avis dont 70 % positifs.
- Accueil : Pour vous 1 + 5 ; Mieux notés et Grosses remises 5 (3 sous 700 px) ; Nouveautés 4 à partir de 700 px, défilement en dessous. Aucune promo terminée sur l'accueil.
- Aperçu à droite dans les onglets à partir de 1100 px.
- Texte exact : « Classé parmi les jeux enregistrés cette semaine-là. » ; onglets « Accueil, Pour vous, Mieux notés, Remises, Nouveautés ».
- Aucun appel Steam supplémentaire pour former les catégories. La migration conserve l'historique et n'invente aucun classement.
- Tout texte visible vient des dictionnaires fr et en. Pas de `dangerouslySetInnerHTML`. `CONTENT_POLICY` inchangée.
- La page ne défile jamais horizontalement. Aucune clé, aucun secret dans le code, les tests ou les journaux. Les tests n'appellent jamais Steam.
- TDD ; commits au format Conventional Commits avec les lignes d'attribution de la session.

## Review Focus

1. Semaine enregistrée sur l'appareil à l'ancien format, ouverte hors connexion : elle s'affiche, comme une semaine sans classement (tâche 4).
2. Semaine mêlant anciennes et nouvelles collectes : un jeu des anciennes reste dans « Pour vous », avec son ordre (tâche 3).
3. Retour à l'ancienne version, puis nouvelle mise à jour : l'ancien code écrit sans erreur, et la collecte suivante ne marque pas tout « Nouveau » (tâche 2).
4. Semaine dont toutes les promos sont terminées : l'accueil n'est pas vide et mène à « Pour vous » (tâche 7).
5. `?jeu=` d'un jeu masqué par la recherche ou absent de l'onglet : l'aperçu montre le premier jeu affiché, sans écran cassé (tâche 8).

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `server/src/selection/ranking-rules.ts` (nouveau) | Règles pures sans import, partagées avec l'application |
| `server/src/selection/rank.ts` | Choix des trois listes |
| `server/src/db/migrations/003_categories.sql` (nouveau) | Marques de catégorie |
| `server/src/collect/collect.ts`, `routes/weeks.ts`, `api.ts` | Enregistrer et renvoyer les catégories |
| `web/src/data/categories.ts` (nouveau) | Jeux et ordre de chaque catégorie |
| `web/src/router.ts`, `components/CategoryTabs.tsx` | Adresses et onglets |
| `web/src/components/{useGameLink.ts,GameRow.tsx,GameDetails.tsx}` (nouveaux) | Lien d'un jeu, ligne, contenu de fiche et d'aperçu |
| `web/src/views/week/{Home.tsx,CategoryView.tsx}` (nouveaux), `views/Week.tsx` | Écrans ; `Week.tsx` garde chargement, avis et fiche |

---

### Task 1: Règles de classement et choix des trois listes

**Files:** Create `server/src/selection/ranking-rules.ts` ; Modify `server/src/selection/rank.ts` ; Test `server/test/rank.test.ts`

**Interfaces — Produces:**

```ts
// ranking-rules.ts (aucun import)
export const CATEGORY_LIMIT = 30;
export interface Ranked { appid: number; discountPct: number; reviewPercent: number | null; reviewCount: number }
export function quality(reviewPercent: number | null, reviewCount: number): number; // borne de Wilson, déplacée de rank.ts
export const isRated: (g: Ranked) => boolean;          // quality > 0
export const isDiscountPick: (g: Ranked) => boolean;   // reviewCount >= 50 && reviewPercent >= 70
export function byRating(a: Ranked, b: Ranked): number;   // qualité ↓, remise ↓, appid ↑
export function byDiscount(a: Ranked, b: Ranked): number; // remise ↓, qualité ↓, appid ↑
// rank.ts
export function selectCategories(o: { catalog: readonly CatalogEntry[]; owned: readonly OwnedGame[]; minDiscount: number }):
  { topRated: CatalogEntry[]; topDiscount: CatalogEntry[] };
```

- [ ] **Step 1: Tests qui échouent** (avec `entry` de `helpers/catalog.ts`)

```ts
test("catégories : mêmes exclusions que « Pour vous »", () => {
  const catalog = [entry(1), entry(2, { isGame: false }), entry(3, { discountPct: 55 }), entry(4)];
  const { topRated, topDiscount } = selectCategories({ catalog, owned: [{ appid: 4, name: "", playtimeMinutes: 1 }], minDiscount: 60 });
  expect(ids(topRated)).toEqual([1]);
  expect(ids(topDiscount)).toEqual([1]);
});
test("mieux notés : le nombre d'avis compte, un jeu sans avis est absent, 30 au plus", () => {
  // 1 : 100 % sur 3 avis ; 2 : 95 % sur 20 000 ; 3 : sans avis ; 10..49 : 40 jeux à 80 % sur 100
  // attendu : topRated[0] = 2, 3 absent, longueur 30
});
test("grosses remises : au moins 50 avis dont 70 % positifs, puis remise décroissante", () => {
  // 1 : -95 %, 49 avis ; 2 : -90 %, 69 % ; 3 : -80 %, 50 avis à 70 % ; 4 : -85 %, 500 avis à 90 %
  // attendu : [4, 3]
});
```

- [ ] **Step 2:** `npm test -w @soldes/server -- rank` → FAIL (`selectCategories` absent)
- [ ] **Step 3:** Écrire les règles et `selectCategories` ; `selectGames` utilise `quality` déplacé, sans changer de résultat. Un filtre d'éligibilité commun sert aux deux.
- [ ] **Step 4:** même commande → PASS, anciens tests compris
- [ ] **Step 5:** `git commit -m "feat: règles des catégories mieux notés et grosses remises"`

### Task 2: Base et collecte

**Files:** Create `server/src/db/migrations/003_categories.sql` ; Modify `server/src/collect/collect.ts` ; Test `server/test/collect.db.test.ts`

**Interfaces — Consumes:** `selectCategories`. **Produces:** `collections.ranked boolean NOT NULL DEFAULT false` ; `collection_games.for_you boolean NOT NULL DEFAULT true`, `top_rated` et `top_discount boolean NOT NULL DEFAULT false`.

`rank` reste obligatoire : « Pour vous » occupe 1..N dans son ordre, puis les jeux entrés par les seuls classements (mieux notés, puis remises, sans doublon) prennent N+1 et suivants. Les valeurs par défaut gardent l'ancien code compatible.

- [ ] **Step 1: Tests qui échouent**
  - « un très bon jeu hors des 50 est gardé en mieux notés » : 60 jeux plus un jeu aux avis excellents mais aux étiquettes jamais jouées → ligne avec `for_you=false, top_rated=true`, `collections.ranked=true` ; « Pour vous » a toujours 50 lignes de rang 1 à 50.
  - « aucun possédé ni sous le seuil, dans aucune catégorie ».
  - « un seul appel de catalogue et les mêmes appels qu'avant » : comparer `api.calls.map(c => c.url)` pour une première collecte à la suite attendue (promos, bibliothèque, détails).
  - « après une collecte sans classement, les jeux des seuls classements ne sont pas nouveaux » : insérer à la main une collecte `ranked=false` avec l'ancienne liste de colonnes (celle de l'ancien code, ce qui vérifie qu'elle s'écrit encore), collecter → aucun `is_new` parmi `for_you=false` ; un jeu « Pour vous » absent de la précédente reste nouveau.
  - « entre deux collectes classées, un nouveau venu d'un classement est nouveau ».
  - « une offre d'un seul classement sortie du catalogue est vérifiée et marquée terminée ».
- [ ] **Step 2:** `npm run test:db -w @soldes/server -- collect` → FAIL (colonne `ranked` absente)
- [ ] **Step 3:** Migration (`ALTER TABLE … ADD COLUMN`) et collecte. `is_new` = collecte précédente existante ∧ appid absent de ses lignes ∧ (`for_you` ∨ précédente `ranked`). Les tests existants qui comptent les lignes filtrent sur `for_you`.
- [ ] **Step 4:** `npm run test:db -w @soldes/server` → PASS
- [ ] **Step 5: Retour en arrière essayé.** Dans une copie de travail de `feat/application-web` (`git worktree add /tmp/retour feat/application-web`), copier `003_categories.sql` dans ses migrations, lancer `npm ci && npm run test:db -w @soldes/server` → PASS (l'ancien code fonctionne sur la base migrée). Puis `git worktree remove --force /tmp/retour`. Noter le total au journal.
- [ ] **Step 6:** `git commit -m "feat: enregistrer les catégories à chaque collecte"`

### Task 3: API de la semaine

**Files:** Modify `server/src/api.ts`, `server/src/routes/weeks.ts`, `web/test/helpers/data.ts`, `web/e2e/data.ts` ; Test `server/test/weeks.db.test.ts`, `server/test/contract.db.test.ts`

**Interfaces — Produces:** `Game` gagne `forYou: boolean; topRated: boolean; topDiscount: boolean` ; `WeekResponse` gagne `ranked: boolean`. `isNew` vaut pour la semaine. Ordre : jeux « Pour vous » d'abord, selon leur dernière entrée dans « Pour vous » (collecte la plus récente, puis rang) ; les autres ensuite (dernier relevé, puis rang). Les fabriques de test valent par défaut `forYou: true`, les deux autres `false`, `ranked: true`.

- [ ] **Step 1: Tests qui échouent**
  - « les marques s'acquièrent sur la semaine, le relevé reste le dernier » : jeu 1 `top_rated` et `is_new` le lundi, seulement `for_you` le mardi à un autre prix → `topRated, forYou, isNew` vrais, prix de mardi.
  - « semaine mêlée : les jeux des anciennes collectes gardent leur place dans « Pour vous » » : collecte ancienne [1,2,3] puis collecte classée avec 2 (for_you) et 9 (seulement top_discount) → ordre `[2,1,3,9]`, `ranked: true`.
  - « un jeu repassé par un seul classement garde sa place « Pour vous » ».
  - « semaine sans classement : `ranked: false` ».
  - Contrat : les clés attendues incluent les quatre nouveautés. L'ancien test d'ordre reste valable.
- [ ] **Step 2:** `npm run test:db -w @soldes/server -- weeks contract` → FAIL
- [ ] **Step 3:** Requête avec agrégats par `appid` (`bool_or`, et la plus petite clé (âge, rang) des lignes `for_you`). Compte de l'historique inchangé (jeux distincts).
- [ ] **Step 4:** `npm run test:all -w @soldes/server && npm run typecheck && npm test -w @soldes/web` → PASS
- [ ] **Step 5:** `git commit -m "feat: l'API de la semaine indique les catégories"`

### Task 4: Les catégories côté application

**Files:** Create `web/src/data/categories.ts`, `web/test/categories.test.ts` ; Modify `Dockerfile` (étapes `web-build` et `e2e` : copier aussi `server/src/selection/ranking-rules.ts`), `server/test/deploy.test.ts`

**Interfaces — Consumes:** `ranking-rules.ts`, `WeekResponse`. **Produces:**

```ts
export const CATEGORIES = ["forYou", "topRated", "discounts", "news"] as const;
export type Category = (typeof CATEGORIES)[number];
export function categoryGames(week: WeekResponse, category: Category): Game[];
export const rankedFromKept: (week: WeekResponse) => boolean; // pas de classement enregistré
```

Règles : `forYou` = ordre reçu des jeux `forYou` ; `news` = jeux `isNew`, ordre reçu ; `topRated` / `discounts` = jeux marqués (semaine classée, sans plafond) ou jeux admissibles parmi tous (sinon, 30 au plus), triés par `byRating` / `byDiscount`, terminées à la fin. Champs absents (ancien format) : `forYou` vrai, autres marques fausses, `ranked` faux.

- [ ] **Step 1: Tests qui échouent** : un test par règle ci-dessus ; « semaine à l'ancien format : « Pour vous » complet, classements formés des jeux gardés » (objets construits sans les quatre champs) ; « la liste reçue n'est pas modifiée ». Test de déploiement : les deux étapes du `Dockerfile` copient `ranking-rules.ts`.
- [ ] **Step 2:** `npm test -w @soldes/web -- categories` et `npm test -w @soldes/server -- deploy` → FAIL
- [ ] **Step 3:** Implémenter
- [ ] **Step 4:** mêmes commandes puis `npm run build -w @soldes/web` → PASS, « aucune violation »
- [ ] **Step 5:** `git commit -m "feat: former les catégories dans l'application"`

### Task 5: Adresses et onglets

**Files:** Modify `web/src/router.ts`, `web/src/views/Week.tsx`, `web/src/components/GameTile.tsx`, `web/src/views/History.tsx`, `web/src/components/Shell.tsx`, `i18n/{fr,en}.ts`, `styles/app.css` ; Create `web/src/components/CategoryTabs.tsx` ; Test `web/test/router.test.ts`, `web/test/week.test.tsx`, tests qui désignent `navigation`

**Interfaces — Produces:** la route `week` gagne `category: Category | null` (null : accueil), portée par `?categorie=` avec `pour-vous`, `mieux-notes`, `remises`, `nouveautes` ; `jeu` se combine avec elle. `<CategoryTabs weekStart current t />` : `<nav aria-label="Catégories">` de cinq liens, `aria-current="page"` sur l'actif. Jusqu'à la tâche 7, l'accueil montre la grille actuelle.

- [ ] **Step 1: Tests qui échouent**
  - routeur : aller-retour pour les cinq vues, avec et sans semaine et jeu ; valeur inconnue → accueil.
  - écran : cinq onglets, l'actif annoncé ; un clic change l'adresse et le retour arrière revient ; sur `/semaines/2026-11-23?categorie=remises` les liens gardent la semaine ; ouvrir puis fermer une fiche garde l'onglet ; un `?jeu=` inconnu est retiré sans quitter l'onglet ; changer d'onglet ne redemande pas la semaine.
  - Les tests existants désignent la navigation principale par son nom (`{ name: "Navigation principale" }`).
- [ ] **Step 2:** `npm test -w @soldes/web` → FAIL
- [ ] **Step 3:** Implémenter ; onglets défilant dans leur propre boîte (`overflow-x: auto`).
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat: onglets et adresses des catégories"`

### Task 6: Onglet d'une catégorie

**Files:** Create `web/src/components/useGameLink.ts`, `web/src/components/GameRow.tsx`, `web/src/views/week/CategoryView.tsx`, `web/test/category.test.tsx` ; Modify `GameTile.tsx`, `Toolbar.tsx`, `Week.tsx`, `i18n/{fr,en}.ts`, `styles/app.css`

**Interfaces — Produces:**

```ts
useGameLink(appid: number, onOpen: (appid: number) => void): { href: string; "data-appid": number; onClick(e): void }
// onClick donne le focus au lien avant onOpen (Safari ne le fait pas au clic)
GameRow({ game, variant, position?, locale, t, selected?, onOpen })  // variant: "plain" | "rating" | "discount" ; classe a.tile-row
CategoryView({ week, category, ...props })
```

La ligne montre visuel, nom (`h3`), état (Nouveau ou Terminée), prix et remise ; `rating` ajoute position, pourcentage et nombre d'avis ; `discount` met la remise en grand avec les deux prix. Le tri `recommended` s'intitule « Ordre de la catégorie ». `Toolbar` gagne `showOnlyNew`. Recherche et filtres repartent à zéro quand la catégorie change.

- [ ] **Step 1: Tests qui échouent** : chaque onglet montre ses jeux dans l'ordre ; position et nombre d'avis en « Mieux notés » ; recherche limitée à la catégorie ; pas de « Nouveaux seulement » dans Nouveautés ; filtres remis à zéro au changement d'onglet et gardés à l'ouverture d'une fiche ; onglet vide : « Aucune nouveauté cette semaine. » pour Nouveautés, « Aucun jeu ne remplit les critères de cette catégorie cette semaine. » pour les deux classements ; la mention « Classé parmi les jeux enregistrés cette semaine-là. » seulement si `rankedFromKept` et seulement pour les deux classements ; tri par prix absent avec deux devises. Les tests de grille existants passent à `/?categorie=pour-vous`.
- [ ] **Step 2:** `npm test -w @soldes/web` → FAIL
- [ ] **Step 3:** Implémenter
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat: liste détaillée d'une catégorie"`

### Task 7: Accueil

**Files:** Create `web/src/views/week/Home.tsx`, `web/test/home.test.tsx` ; Modify `Week.tsx`, `i18n/{fr,en}.ts`, `styles/app.css`

**Interfaces — Consumes:** `categoryGames`, `GameRow`, `GameTile`, `routeUrl`.

Quatre sections `<section aria-labelledby>` avec « Tout voir » (nom accessible : « Tout voir : {catégorie} »). Pour vous : le premier jeu en grand (`GameTile`, classe `feature`) et cinq lignes. Mieux notés et remises : cinq lignes. Nouveautés : dix cartes au plus dans la page, dont quatre visibles à partir de 700 px. Les règles « 3 sous 700 px », « 4 sur PC » et « pourcentage seul » sont en CSS. Terminées écartées ; section vide masquée.

- [ ] **Step 1: Tests qui échouent** : les quatre titres dans l'ordre ; 1 + 5, 5, 5 jeux ; aucune terminée ; « Tout voir » ouvre le bon onglet ; section vide absente ; aucune recherche ni filtre ; semaine toute terminée → « Toutes les promos de cette semaine sont terminées. » et un lien vers « Pour vous » ; mention des classements formés des jeux gardés dans les deux sections concernées ; ouvrir un jeu garde l'accueil.
- [ ] **Step 2:** `npm test -w @soldes/web` → FAIL
- [ ] **Step 3:** Implémenter ; adapter les tests qui lisaient la grille à `/`.
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat: accueil de la semaine par catégories"`

### Task 8: Aperçu sur grand écran et retour du focus

**Files:** Create `web/src/components/GameDetails.tsx` ; Modify `GameSheet.tsx`, `CategoryView.tsx`, `Week.tsx`, `styles/app.css` ; Test `web/test/category.test.tsx`, `web/test/sheet.test.tsx`

**Interfaces — Produces:** `GameDetails({ game, locale, t, headingId })` : visuel et corps actuels de la fiche. Dans un onglet, si `(min-width: 1100px)` : `<aside className="preview" aria-label="Aperçu du jeu">` et pas de fiche. L'aperçu montre `?jeu=` s'il est affiché, sinon le premier jeu affiché. Choisir une ligne remplace l'entrée d'historique (`go(…, { replace: true })`). La fiche retient à son ouverture le lien qui a le focus et le lui rend s'il existe encore et désigne le même jeu ; sinon le premier lien du jeu affiché.

- [ ] **Step 1: Tests qui échouent** (`matchMedia` simulé comme dans `sheet.test.tsx`) : premier jeu montré sans toucher à l'adresse ; un clic change l'aperçu sans ajouter d'entrée (`history.length` inchangé) ; `?jeu=` masqué par la recherche → premier jeu affiché, rien de cassé ; `?jeu=` d'un jeu d'une autre catégorie → idem ; liste vide → pas d'aperçu ; sous 1100 px et sur l'accueil → la fiche ; un jeu présent deux fois sur l'accueil : fermer rend le focus au lien utilisé.
- [ ] **Step 2:** `npm test -w @soldes/web` → FAIL
- [ ] **Step 3:** Implémenter
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat: aperçu du jeu à côté de la liste"`

### Task 9: Mise en forme et essais dans les navigateurs

**Files:** Modify `web/src/styles/app.css`, `web/e2e/{data.ts,app.spec.ts,offline.spec.ts,notifications.spec.ts}`, `web/test/contrast.test.ts` si une nouvelle paire de couleurs apparaît

Références visuelles : maquettes A (accueil) et B (onglet) citées par la spec, avec les jetons de `tokens.css`. Les données d'essai donnent des jeux aux quatre catégories, une semaine classée et une sans classement.

- [ ] **Step 1: Essais qui échouent**, aux trois tailles : accueil sans défilement horizontal ni violation ; à 390 px, trois lignes visibles en « Mieux notés » ; à 640 px, cinq ; à 1440 px, quatre cartes de Nouveautés visibles ; parcours onglets → fiche → retour ; aperçu présent à 1440 px, absent ailleurs, sans recouvrir la liste ni dépasser la fenêtre ; au clavier : atteindre un onglet, puis un jeu, ouvrir, fermer ; l'écart du bouton « Fermer » (≥ 12 px) reste vérifié ; hors connexion : un onglet s'ouvre.
- [ ] **Step 2:** `E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=/usr/bin/google-chrome npm run e2e -w @soldes/web` → FAIL
- [ ] **Step 3:** Mise en forme
- [ ] **Step 4:** → PASS ; puis captures de l'accueil et d'un onglet à 1440 et 390 px, relues une à une
- [ ] **Step 5:** `git commit -m "feat: mise en forme et essais des catégories"`

### Task 10: Guide et état du projet

**Files:** Modify `docs/serveur.md`, `CLAUDE.md` ; Test `server/test/deploy.test.ts`

Section « Passer aux catégories » : relever d'abord la ligne de la collecte ; **sauvegarder la base** (commande existante avec ses parenthèses) ; `git switch feat/categories-semaine` ; tests ; `up -d --build` ; vérifier ; les catégories complètes arrivent à la collecte suivante ; comparer sa durée à 30 s. Retour : `git switch feat/application-web && git pull --ff-only && docker compose up -d --build`, sans restaurer la base (essayé à la tâche 2 avec les tests, pas sur le VPS). Prévenir qu'après un retour, la grille de l'ancienne version montre aussi les jeux entrés par les classements, pour les semaines collectées entre-temps. Ajouter les essais des catégories à la liste de la section 6.

- [ ] **Step 1:** Test qui échoue : le guide contient la section, la sauvegarde y précède `up -d --build`, et la commande de retour y figure.
- [ ] **Step 2:** `npm test -w @soldes/server -- deploy` → FAIL
- [ ] **Step 3:** Rédiger
- [ ] **Step 4:** Vérification complète : `npm run test:all && npm run typecheck && npm run build -w @soldes/web`, essais Chrome, `docker compose config --quiet`, `npm audit` → tout PASS, puis la même chose sur un clone neuf.
- [ ] **Step 5:** `git commit -m "docs: guide de passage aux catégories"` puis pousser la branche.
