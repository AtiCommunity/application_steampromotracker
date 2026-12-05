# Accueil visiteur Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un visiteur sans compte arrive directement sur un aperçu de l'accueil (Grosses remises, Mieux notés, Nouveautés), avec un bandeau fermable qui pousse à se connecter avec Steam.

**Architecture:** Une route publique en lecture seule `GET /api/public/home` réutilise la requête de liste existante, rendue indépendante du compte (compte « virtuel » : un pays, rien de possédé ni de masqué). Côté web, l'état « signedOut » affiche une vue visiteur (coque + accueil réduit) au lieu de la page de connexion.

**Tech Stack:** TypeScript, Fastify, PostgreSQL (tests `*.db.test.ts`, vitest), React, Playwright (e2e Chromium).

**Spec:** `docs/superpowers/specs/2026-12-05-accueil-visiteur-design.md`

## Global Constraints

- Tout texte visible vient de `web/src/i18n/` (français et anglais). Mention « non affilié à Valve » toujours visible.
- Politique de contenu : aucun style ni script en ligne, pas de `data:`.
- Seul `server/src/steam/` appelle l'API Steam ; les tests n'appellent jamais Steam.
- Les types de l'API viennent de `server/src/api.ts` (sans import).
- Filtre contenu adulte toujours actif pour le visiteur (`adultClause()`), remise minimale 50 %.
- Aucune route de compte ne devient publique ; la réponse publique ne contient aucune donnée de compte.
- `store.wipe()` efface toutes les clés `soldes:*` à chaque démarrage de visiteur : les réglages du visiteur vivent sous un autre préfixe.
- Commits : Conventional Commits en français, avec les lignes d'attribution demandées.

## Review Focus

- Pays sans catalogue (JP, etc.) : la route et l'écran retombent sur FR puis US, sans erreur.
- Aucune base de catalogue du tout : réponse vide valide, l'écran dit « pas encore de promos » sans planter.
- Les réglages du visiteur survivent au `wipe()` de démarrage (clé hors du préfixe `soldes:`).
- Le jeu adulte ne sort jamais pour un visiteur ; pas de `followed` vrai, pas de jeux possédés/masqués.
- Les avis de connexion (`steam_failed`, `account_disabled`, `expired`, `logout_pending`, `account_deleted`) restent affichés sur la vue visiteur.
- `/historique`, `/parametres`, `?categorie=` : le visiteur retombe sur l'accueil.
- Hors connexion : message `error.offline`, pas d'écran blanc.
- Mémoire de 5 min : deux pays ou deux langues ne se mélangent pas.

---

### Task 1: Liste de catalogue indépendante du compte

**Files:**
- Modify: `server/src/routes/weeks.ts` (`listGames`, `named`, `GAME_COLUMNS`/requête)
- Test: `server/test/weeks.db.test.ts`, `server/test/all.db.test.ts` (existants, doivent rester verts)

**Interfaces:**
- Produces: `export type Viewer = { kind: "account"; id: number } | { kind: "visitor"; country: Country; locale: Locale }` et `export async function listCatalog(pool: pg.Pool, viewer: Viewer, day: string, minDiscount: number, category: ListCategory, options: ListOptions): Promise<{ total: number | null; games: Game[] }>` (la logique actuelle de `listGames`, sortie de la fermeture de `weekRoutes`). `ListOptions` = le type actuel des options de `listGames`.
- Pour un visiteur : la source `a` est `(SELECT NULL::int AS id, $1::text AS country) a` (donc possédé, masqué et suivi sont faux), sans condition `a.id = $1` ; les étiquettes sont nommées dans `viewer.locale`.

- [ ] **Step 1:** Lancer `npm run test:all -w @soldes/server -- weeks all` (avec `TEST_DATABASE_URL`) : noter qu'il passe avant refactor.
- [ ] **Step 2:** Extraire `listGames`/`named` en `listCatalog` avec `Viewer` ; `weekRoutes` l'appelle avec `{ kind: "account", id }`.
- [ ] **Step 3:** Écrire le test `un visiteur lit le catalogue de son pays sans possédé ni masqué ni suivi` dans `server/test/weeks.db.test.ts` : seed d'un catalogue FR, `listCatalog(pool, {kind:"visitor",country:"FR",locale:"fr"}, WEEK, 50, "discounts", {})` renvoie les jeux, tous `followed: false`, aucun jeu adulte (tags 12095/6650/24904/9130).
- [ ] **Step 4:** Relancer les tests (existants + nouveau) : tous verts.
- [ ] **Step 5:** Commit `refactor(serveur): rendre la liste du catalogue indépendante du compte`.

### Task 2: Route publique `GET /api/public/home`

**Files:**
- Create: `server/src/routes/public.ts`
- Modify: `server/src/api.ts` (type `PublicHomeResponse`), `server/src/app.ts` (enregistrement)
- Test: `server/test/public.db.test.ts`

**Interfaces:**
- Consumes: `listCatalog`, `Viewer` (Task 1), `COUNTRIES` (`catalog/constants.ts`).
- Produces: `export function publicRoutes(app: FastifyInstance, deps: Deps): void` ; `PublicHomeResponse = { weekStart: string | null; country: Country; locale: Locale; countries: Country[]; leads: Record<"topRated" | "discounts" | "news", Game[]> }`.

- [ ] **Step 1:** Tests dans `server/test/public.db.test.ts` (sans cookie) :
  - `renvoie Grosses remises, Mieux notés et Nouveautés de la dernière semaine du pays` (leads limités à 30/30/20).
  - `ne renvoie aucun jeu adulte et applique 50 % de remise minimale`.
  - `un pays sans catalogue retombe sur FR, puis US` ; `countries` ne liste que les pays qui ont un catalogue.
  - `sans aucun catalogue : weekStart null et leads vides`.
  - `refuse un pays ou une langue inconnus` (400 `invalid_request`).
  - `deux pays et deux langues ne se mélangent pas` (appels successifs dans la fenêtre de mémoire).
  - `la réponse n'a ni Set-Cookie ni donnée de compte` et en-tête `cache-control: public, max-age=300`.
  - `limite à 60 lectures par minute et par adresse`.
- [ ] **Step 2:** Lancer : échec attendu (route absente, 404).
- [ ] **Step 3:** Implémenter `publicRoutes` : validation `country ∈ COUNTRIES` (défaut FR) et `locale ∈ fr|en` (défaut fr) ; semaine = `max(week_start)` de `catalog_runs` du pays retenu ; repli FR puis US puis premier pays disponible ; mémoire en Map par `country:locale:week` valable 5 min (horloge `deps.now()`) ; limiteur `@fastify/rate-limit` par IP.
- [ ] **Step 4:** Relancer : tout vert. `npm run typecheck` : propre.
- [ ] **Step 5:** Commit `feat(serveur): route publique d'aperçu de l'accueil`.

### Task 3: Réglages du visiteur sur l'appareil

**Files:**
- Create: `web/src/device/visitor.ts`
- Test: `web/test/visitor.test.ts`

**Interfaces:**
- Produces: `createVisitorPrefs(storage: Storage | null, now: () => Date)` avec `read(navigatorLanguage: string): { country: Country; locale: Locale }` (défaut : navigateur français → FR/fr, sinon US/en), `save(prefs): void`, `bannerClosed(): boolean`, `closeBanner(): void`, `openBanner(): void`. Clés `visiteur:reglages` et `visiteur:bandeau` (horodatage) ; le bandeau est de nouveau ouvert 7 jours après sa fermeture. Aucune fonction ne lève.

- [ ] **Step 1:** Tests : défauts selon `fr-FR` / `en-GB` / `de-DE` ; enregistrement relu ; bandeau fermé puis rouvert après 7 jours ; stockage nul ou qui lève ; `createStore(storage).wipe()` ne touche pas aux clés `visiteur:*`.
- [ ] **Step 2:** Lancer (`npx vitest run --configLoader runner`) : échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** Relancer : vert.
- [ ] **Step 5:** Commit `feat(web): garder pays, langue et bandeau du visiteur sur l'appareil`.

### Task 4: Vue visiteur

**Files:**
- Create: `web/src/views/Visitor.tsx`, `web/src/components/VisitorBanner.tsx`, `web/src/data/usePublicHome.ts`
- Modify: `web/src/App.tsx` (état `signedOut` → `Visitor`), `web/src/components/Shell.tsx` (mode visiteur : « Semaine » seul, sélecteur pays/langue, bouton « Se connecter avec Steam »), `web/src/views/week/Home.tsx` (props `visitor`), `web/src/views/SignedOut.tsx` (supprimé ou réduit au bouton partagé), `web/src/i18n/*.ts`, `web/src/styles/app.css`
- Test: `web/test/visitor-view.test.tsx`

**Interfaces:**
- Consumes: `PublicHomeResponse` (Task 2), `createVisitorPrefs` (Task 3), `flushPendingLogout` (session).
- Produces: `Visitor({ deps, t, state, prefs })` ; `usePublicHome(deps, country, locale)` → `{ data: PublicHomeResponse | null; error: ClientError | null }` ; `Home` accepte `visitor?: { loginHref: string }` : n'affiche que `topRated`, `discounts`, `news`, remplace « Tout voir » par un lien vers `/api/auth/steam/start` (libellé `home.seeAllLogin`), aucun cœur ni menu « ⋯ ».

- [ ] **Step 1:** Tests (testing-library) : la vue affiche trois rubriques et le bandeau ; la croix ferme le bandeau et montre « Ce que la connexion Steam apporte » ; `/historique`, `/parametres` et `?categorie=` renvoient à l'accueil ; « Tout » porte un cadenas et rouvre le bandeau ; changer le pays recharge l'aperçu et garde le choix ; les avis `steam_failed` et `logout_pending` sont montrés ; hors connexion → `error.offline` ; aucune carte n'a de bouton « Suivre ».
- [ ] **Step 2:** Lancer : échec.
- [ ] **Step 3:** Implémenter la vue selon les maquettes (artefact « accueil visiteur », captures `captures/accueil-visiteur/`) : bandeau = message d'aperçu + les quatre avantages (Pour vous ; Ma liste de souhaits Steam en promo ; À offrir = « Les jeux que vous possédez déjà et qui sont en promo : offrez-les à vos amis. » ; Suivis et alertes) + bouton vert ; bouton vert aussi dans l'en-tête. Textes en français et anglais.
- [ ] **Step 4:** Relancer : vert. `npm run typecheck`, `npm run build -w @soldes/web` : propres.
- [ ] **Step 5:** Commit `feat(web): accueil visiteur avec bandeau de connexion`.

### Task 5: Fiche d'un jeu pour le visiteur

**Files:**
- Modify: `web/src/components/GameDetails.tsx` (pas d'historique de prix sans compte)
- Test: `web/test/visitor-view.test.tsx`

**Interfaces:**
- Consumes: `Visitor` (Task 4). `GameDetails` reçoit `visitor?: boolean` : ne lit pas `/api/games/:appid/history`.

- [ ] **Step 1:** Test : ouvrir un jeu depuis l'aperçu ne fait aucun appel à `/api/games/…/history` et montre le prix, les avis, les étiquettes et le lien vers la boutique.
- [ ] **Step 2:** Lancer : échec. **Step 3:** Implémenter. **Step 4:** Lancer : vert.
- [ ] **Step 5:** Commit `feat(web): fiche de jeu sans historique pour le visiteur`.

### Task 6: e2e, documentation, captures

**Files:**
- Modify: `web/e2e/fake-server.ts` (route `/api/public/home`), `web/e2e/app.spec.ts` (le parcours « déconnecté » attend l'aperçu et non plus la page de connexion), `docs/serveur.md` (pays sans catalogue, route publique), `CLAUDE.md` (État)
- Test: `web/e2e/visitor.spec.ts`

- [ ] **Step 1:** `visitor.spec.ts` (Chromium, 1440/640/390 px) : l'accueil s'ouvre sans connexion ; trois rubriques ; fermer le bandeau et le rouvrir ; le bouton vert mène à `/api/auth/steam/start` ; pas de défilement horizontal ; aucune violation de la politique de contenu.
- [ ] **Step 2:** Lancer `npm run e2e -w @soldes/web` (`E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium`) : vert. Corriger l'ancien parcours déconnecté.
- [ ] **Step 3:** Mettre à jour la documentation ; capturer l'aperçu réel (PC et mobile) pour la PR.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npm run build -w @soldes/web` : verts (les tests avec base : `npm run test:all` si `TEST_DATABASE_URL` est défini, sinon le dire dans la PR).
- [ ] **Step 5:** Commit `test(web): parcours visiteur de bout en bout` ; passer la PR de brouillon à prête **sans la fusionner**.
