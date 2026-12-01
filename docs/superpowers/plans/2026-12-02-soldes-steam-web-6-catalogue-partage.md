# Catalogue partagé, goûts, « À offrir », « Tout », inscription libre — plan 6

> **Pour les exécutants :** sous-compétence requise : `superpowers:executing-plans` (exécution directe choisie par l'utilisateur). Les étapes se cochent avec `- [ ]`.

**Objectif :** retirer les codes d'invitation, faire collecter le catalogue des promos par le serveur seul, classer chaque compte à partir de ce catalogue, ajouter « À offrir » et « Tout », refaire « Pour vous » par les goûts.

**Architecture :** deux étapes séparées. (1) Le serveur collecte, une fois par journée de collecte (5 h de Paris) et par pays de compte actif, le catalogue des promos ≥ 50 % avec sa seule clé Steam, et le range par pays et par semaine, un jeu par ligne. (2) Chaque compte est classé à partir de ce catalogue stocké et de sa bibliothèque ; ses sélections sont de petites listes de jeux. « Tout » et « À offrir » sont lus dans le catalogue, côté serveur.

**Pile :** Node 26, TypeScript, Fastify, PostgreSQL 16, React 19, Vitest, Playwright.

**Conception :** `docs/superpowers/specs/2026-12-02-soldes-steam-catalogue-partage-design.md` (fait foi ; ce plan en est l'argument).

## Livraison : trois branches successives

Chacune est testée en entier avant la suivante, et part de la précédente.

- **A — `feat/retrait-invitations`** : tâches 1 à 4. Coupée de `feat/catalogue-partage` (qui ne contient que des documents). Une fois A validée : `git checkout feat/catalogue-partage && git merge --ff-only feat/retrait-invitations`.
- **B — `feat/catalogue-partage`** : tâches 5 à 13.
- **C — `feat/pour-vous-gouts`** : tâches 14 à 17, coupée de B terminée.

À la fin : ouvrir une nouvelle Pull Request « 1.0 » vers `main` (API REST de GitHub, `gh pr` est absent). **Aucune fusion, aucune étiquette, aucune suppression de branche sans demande de l'utilisateur.**

## Contraintes globales

- Aucune clé d'API, mot de passe ou identifiant d'accès dans un fichier versionné, une fixture, un journal, un message d'erreur ou la conversation. Les essais n'appellent jamais Steam ni un vrai service de notifications ; ils utilisent la fausse API existante (`server/test/helpers/steam.ts`).
- Seul `server/src/steam/` définit des appels à l'API de données Steam ; OpenID reste dans `server/src/auth/`. SteamDB n'est jamais utilisé.
- Toute requête portant sur un compte est filtrée par l'identifiant du compte connecté.
- Tout texte visible passe par les dictionnaires `web/src/i18n/fr.ts` et `en.ts` (mêmes clés dans les deux ; le test `i18n.test.ts` le vérifie).
- La politique de contenu (CSP) ne change pas. `deploy/Caddyfile` et le service worker ne changent pas.
- La base de la 1.0 n'est pas publiée : **pas de fichier de migration**. `server/src/db/migrations/` ne garde que `001_init.sql`, réécrit à chaque besoin. Un serveur démarré sur une base d'une version précédente doit refuser de démarrer avec un message clair (tâche 2).
- Commits : Conventional Commits en français, terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` et `Claude-Session: https://claude.ai/code/session_013Kh1ngFZa4VvRDcAW8fhUz`.
- Après chaque tâche : `sh .superpowers/run.sh` (suites serveur et web + vérification des types) doit rendre le code 0. Si les essais de base sont ignorés (PostgreSQL arrêté), le relancer d'abord (voir CLAUDE.md).
- Commande d'un seul fichier : `npm run test:all -w @soldes/server -- test/<fichier>` ou `npm test -w @soldes/web -- test/<fichier>`.
- Mettre à jour à chaque branche : `README.md`, `CHANGELOG.md`, `docs/serveur.md` (section « Passer à la version 1.0 » : base recréée), `CLAUDE.md` (section « État »).

## À vérifier en relisant (Review Focus)

1. **Très gros catalogue** : l'enregistrement d'un catalogue de 30 000 jeux ne dépasse pas la limite de paramètres de PostgreSQL et reste une écriture atomique (tâche 5).
2. **Bibliothèque vide ou privée** : « Pour vous » suit les avis, la page le dit ; « À offrir » est vide sans erreur ; aucun 500 (tâches 7, 8 et 14).
3. **Recherche de « Tout »** : `%`, `_`, `\`, apostrophe, accents, chaîne très longue donnent des résultats justes et jamais une erreur serveur ; un décalage négatif ou non entier donne 400 (tâche 9).
4. **Isolation entre comptes** : « Tout » n'exclut que les jeux du compte qui demande ; deux comptes d'un même pays voient le même catalogue et des sélections différentes ; un compte ne lit jamais les sélections ni la bibliothèque d'un autre (tâches 8 et 9).
5. **Panne de Steam pendant la collecte du catalogue** : aucune donnée partielle n'est écrite, les comptes concernés sont notés en échec avec leur raison, Steam n'est pas rappelé en boucle (une heure d'attente), et la première connexion d'un compte dont le pays n'a pas encore de catalogue le déclenche (tâches 6 et 7).

---

# Branche A — `feat/retrait-invitations`

### Tâche 1 : la première connexion Steam crée le compte

**Fichiers :**
- Modifier : `server/src/accounts/accounts.ts`, `server/src/routes/auth.ts`, `server/src/api.ts`
- Tests : `server/test/accounts.db.test.ts`, `server/test/auth.db.test.ts`, `server/test/contract.db.test.ts`

**Interfaces :**
- Produit : `createAccount(pool: pg.Pool, input: { steamid: string; personaName: string | null }, now: Date): Promise<number>` — renvoie l'identifiant ; si le `steamid` existe déjà (deux connexions simultanées), renvoie celui du compte existant sans erreur. Remplace `registerWithInvite` et `Registration`.
- `ApiErrorCode` perd `"signup_expired"` et `"invalid_code"`.

- [ ] **Étape 1 : écrire les essais qui échouent.** Dans `auth.db.test.ts` : « un SteamID inconnu crée le compte, ouvre la session et redirige vers `/` » (réponse 302 vers `/`, cookie de session posé, une ligne dans `accounts`, la collecte du compte demandée via `collectSoon`) ; « le nom du compte est enregistré quand Steam le donne, et le compte est créé sans nom quand la lecture du nom échoue » ; « un compte désactivé reste refusé (`/?erreur=compte`) et n'est pas recréé » ; « `POST /api/signup` n'existe plus (404) » ; « aucune ligne n'est écrite dans une table `signups` (la table n'existe plus) ». Dans `accounts.db.test.ts` : « `createAccount` renvoie le même identifiant pour un `steamid` déjà connu » et « deux appels simultanés créent un seul compte ».
- [ ] **Étape 2 : voir échouer** : `npm run test:all -w @soldes/server -- test/auth.db.test.ts test/accounts.db.test.ts`. Attendu : échecs pour fonction ou comportement absent, pas pour faute de frappe.
- [ ] **Étape 3 : implémenter `createAccount`** par `INSERT … ON CONFLICT (steamid) DO UPDATE SET steamid = EXCLUDED.steamid RETURNING id`. Dans le rappel de `/api/auth/steam/callback`, pour un SteamID inconnu : lire le nom (clé du serveur, échec toléré comme aujourd'hui, journal sans valeur secrète), `createAccount`, `openSession`, `deps.collectSoon(id)`, redirection `/`. Supprimer la route `/api/signup`, le cookie `__Host-signup`, ses nettoyages dans `/api/logout`, et l'écriture dans `signups`.
- [ ] **Étape 4 : voir passer** la même commande, puis `sh .superpowers/run.sh`.
- [ ] **Étape 5 : commit** `feat: la première connexion Steam crée le compte`.

### Tâche 2 : retrait des invitations côté administration et base

**Fichiers :**
- Supprimer : `server/src/accounts/invites.ts`, `server/src/db/migrations/002_settings.sql`, `server/src/db/migrations/003_categories.sql`
- Modifier : `server/src/admin.ts`, `server/src/accounts/accounts.ts` (`deleteAccount` ne touche plus `signups`), `server/src/db/migrations/001_init.sql`, `server/src/db/migrate.ts`
- Tests : `server/test/admin.db.test.ts`, `server/test/startup.test.ts` (ou nouveau `server/test/migrate.db.test.ts`)

**Interfaces :**
- `001_init.sql` : sans `invites` ni `signups` ; reprend `settings` (002) et les colonnes `collections.ranked`, `collection_games.for_you/top_rated/top_discount` (003) comme si elles avaient toujours existé (valeurs par défaut conservées).
- `migrate(pool)` lève `Error("Base d'une version précédente : voir docs/serveur.md, « Passer à la version 1.0 »")` quand `schema_migrations` contient un nom absent de `migrations/`.

- [ ] **Étape 1 : essais** : « `invite:create`, `invite:list` et `invite:revoke` affichent l'aide et rendent le code 2 » ; « l'aide ne cite plus les invitations » ; « une base qui a déjà appliqué `002_settings.sql` fait échouer `migrate` avec le message ci-dessus et ne modifie rien » ; « une base neuve est créée avec un seul fichier et toutes les tables attendues (liste exacte) ».
- [ ] **Étape 2 : voir échouer**, **étape 3 : implémenter** (retirer les commandes `invite:*`, `inviteState`, les imports ; réécrire `001_init.sql` ; supprimer 002 et 003 ; ajouter la garde dans `migrate`), **étape 4 : voir passer** et `sh .superpowers/run.sh`.
- [ ] **Étape 5 : commit** `refactor: retire les invitations de l'administration et replie les migrations`.

### Tâche 3 : retrait côté application

**Fichiers :**
- Modifier : `web/src/views/SignedOut.tsx`, `web/src/session/session.ts`, `web/src/App.tsx`, `web/src/i18n/fr.ts`, `web/src/i18n/en.ts`, `web/e2e/fake-server.ts`
- Tests : `web/test/session.test.ts`, `web/test/app.test.tsx`, `web/e2e/app.spec.ts`

**Interfaces :**
- `SessionState` : `{ kind: "signedOut"; notice: SignedOutNotice | null }` (le champ `signup` disparaît). `SignedOut` n'a plus de propriété `onSignedUp` ni de formulaire.
- Clés retirées des deux dictionnaires : `signup.*` et `error.signup_expired`, `error.invalid_code`.

- [ ] **Étape 1 : essais** : « l'écran de déconnexion ne montre que le bouton de connexion Steam, même avec `?inscription=1` » ; « l'adresse `?erreur=connexion` affiche toujours le message d'erreur » ; adapter l'e2e de connexion (plus de saisie de code).
- [ ] **Étapes 2 à 4** : voir échouer, implémenter, voir passer (`npm test -w @soldes/web`, puis `sh .superpowers/run.sh`).
- [ ] **Étape 5 : commit** `refactor: retire le formulaire de code d'invitation`.

### Tâche 4 : documents de la branche A

**Fichiers :** `README.md`, `CHANGELOG.md`, `docs/serveur.md`, `CLAUDE.md`.

- [ ] Retirer toute mention de code d'invitation ; dire que la connexion Steam crée le compte, qu'il n'y a **aucun plafond** d'inscriptions, et que chaque compte consomme la clé du serveur à chaque collecte (à suivre avec `account:list`). Dans « Passer à la version 1.0 » : la base est recréée, les comptes, notifications et clés personnelles sont à refaire, et le guide l'explique **avant** la commande (sauvegarde facultative, puis suppression du volume de la base). Dans `CLAUDE.md` : la PR #1 est fermée sans fusion ; nouvelles branches ; ce plan.
- [ ] `sh .superpowers/run.sh` doit rendre 0 ; pousser `feat/retrait-invitations` ; commit `docs: inscription libre et base recréée`.

---

# Branche B — `feat/catalogue-partage`

### Tâche 5 : structure de la base et magasin du catalogue

**Fichiers :**
- Modifier : `server/src/db/migrations/001_init.sql`, `server/src/steam/models.ts` (si besoin), `server/src/api.ts`
- Créer : `server/src/catalog/store.ts`
- Test : `server/test/catalog-store.db.test.ts`

**Interfaces :**
- Tables ajoutées à `001_init.sql` : `catalog_runs(id, country, week_start, collected_at)` ; `game_infos(appid PK, tag_ids int[], review_percent, review_count, image_url, is_game, read_at)` ; `catalog_games(country, week_start, appid, name, search_name, discount_pct, best_discount_pct, final_cents, original_cents, formatted_price, ends_at, first_run_id, last_run_id, first_seen_at, ended_at, PK (country, week_start, appid))` avec index `(country, week_start, discount_pct)` et `(country, week_start, search_name text_pattern_ops)`.
- Tables modifiées : `collections(id, account_id, collected_at, week_start, country, library_read_at, library_stale)` (plus de `min_discount` ni de `ranked`) ; `collection_games(collection_id, appid, rank, for_you, top_rated, top_discount, PK (collection_id, appid))` — des sélections, sans prix ni nom.
- `export interface CatalogRun { id: number; country: Country; weekStart: string; collectedAt: Date }`
- `lastRun(pool: pg.Pool, country: Country): Promise<CatalogRun | null>`
- `saveCatalogRun(pool: pg.Pool, input: { country: Country; now: Date; entries: readonly CatalogEntry[]; endedAppids: readonly number[] }): Promise<CatalogRun>` — une transaction : crée la ligne `catalog_runs` (`week_start` = lundi de la date de Paris de `now`, `weekStart(parisDate(now))`) ; ne garde que les entrées dont `info.isGame` ; enregistre `game_infos` et `catalog_games` **par lots avec `unnest`** (une requête par table, pas par jeu) ; un jeu déjà vu cette semaine garde `first_run_id`/`first_seen_at`, reçoit la nouvelle `last_run_id`, le prix du dernier relevé, `best_discount_pct = greatest(ancien, nouveau)` et `ended_at = NULL` ; `endedAppids` reçoivent `ended_at = now`. `search_name` = `plain(nom)`, où `plain(text: string): string` (minuscules, `normalize("NFD")` sans les diacritiques) vient de **`server/src/selection/search-text.ts`**, fichier sans aucun import, partagé avec l'application comme `ranking-rules.ts` : la règle n'existe qu'une fois. `web/src/data/view-games.ts` importe cette fonction et supprime sa copie locale.
- `loadOnSale(pool: pg.Pool, country: Country, weekStart: string): Promise<CatalogEntry[]>` — jeux dont `last_run_id` est le dernier relevé de la semaine et `ended_at IS NULL`, avec leurs infos.
- `missingInfos(pool: pg.Pool, appids: readonly number[]): Promise<number[]>`, `saveInfos(pool: pg.Pool, infos: Iterable<GameInfo>, now: Date): Promise<void>`, `loadInfos(pool: pg.Pool, appids: readonly number[]): Promise<Map<number, GameInfo>>`.
- `COLLECT_MIN_DISCOUNT` (50) et `COUNTRIES` passent dans `server/src/catalog/constants.ts` si cela évite un cycle d'import ; sinon restent où ils sont.

- [ ] **Étape 1 : essais** : « enregistre 30 000 jeux d'un coup (`entry()` de `helpers/catalog.ts`) et les relit » ; « un second relevé de la même semaine garde la date de première apparition, met à jour le prix et garde la meilleure remise » ; « un jeu qui n'est plus au catalogue et dont la fin est confirmée a `ended_at` ; il n'est plus dans `loadOnSale` » ; « un jeu qui n'est pas un jeu (`isGame` faux) n'est pas enregistré » ; « deux pays ont deux catalogues séparés » ; « une erreur au milieu de l'écriture n'écrit rien (transaction) » ; « `search_name` d'« Épée d'Éden » vaut `epee d'eden` » ; « `plain` est la seule définition : `view-games.ts` l'importe (essai existant de `view-games.test.ts` inchangé) ».
- [ ] **Étapes 2 à 4** : voir échouer, implémenter, voir passer. Les anciens essais qui dépendent de `collection_games` détaillé échouent jusqu'aux tâches 7 et 8 : les marquer `it.skip` avec le numéro de tâche, puis les rétablir dans la tâche concernée.
- [ ] **Étape 5 : commit** `feat: base du catalogue partagé`.

### Tâche 6 : collecte du catalogue par le serveur seul

**Fichiers :**
- Créer : `server/src/collect/catalog-collector.ts`
- Modifier : `server/src/collect/scheduler.ts`, `server/src/main.ts`, `server/src/collect/catalog-cache.ts` (supprimé une fois remplacé)
- Tests : `server/test/catalog-collector.db.test.ts`, `server/test/scheduler.db.test.ts`

**Interfaces :**
- Consomme : `fetchCatalog`, `fetchOfferStatuses` (`server/src/steam/`), `saveCatalogRun`, `lastRun` (tâche 5), `lastDue(now)`.
- `export interface CatalogDeps { pool: pg.Pool; http: JsonGetter; serverKey: string; now(): Date }`
- `export class CatalogCollector { constructor(deps: CatalogDeps); ensure(country: Country): Promise<CatalogRun> }` — renvoie le dernier relevé s'il date d'après `lastDue(now)` ; sinon collecte (catalogue ≥ 50 %, puis état des offres des jeux de la semaine absents du catalogue : ceux dont Steam dit « ended » reçoivent `ended_at`), enregistre, renvoie le relevé. **Un seul vol à la fois par pays** (deux appels simultanés partagent la même collecte). Après un échec, **rejette la même erreur pendant une heure sans rappeler Steam** (mémoire du processus).
- `export async function activeCountries(pool: pg.Pool): Promise<Country[]>` — pays distincts des comptes non désactivés.
- `SchedulerOptions` gagne `catalogs(): Promise<void>`, appelé au début de chaque `tick()`, erreurs journalisées sans arrêter le tick. `main.ts` fournit `async () => { for (const c of await activeCountries(pool)) await collector.ensure(c).catch(log) }`.

- [ ] **Étape 1 : essais** : « `ensure` collecte une fois, puis renvoie le même relevé sans appeler Steam tant que la journée de collecte n'a pas changé » ; « deux `ensure` simultanés ne font qu'une collecte » ; « après la prochaine heure de 5 h de Paris, une nouvelle collecte a lieu » ; « Steam en panne : rien n'est écrit dans `catalog_games`, la promesse rejette, un second appel dans l'heure rejette sans appeler Steam, un appel après une heure réessaie » ; « un catalogue vide est une erreur de format, pas un relevé » ; « l'état des offres est lu seulement pour les jeux de la semaine absents du catalogue » ; « le planificateur appelle `catalogs()` à chaque tick avant de classer, et une erreur de `catalogs()` n'empêche pas les comptes dus d'être classés ».
- [ ] **Étapes 2 à 4** : voir échouer, implémenter, voir passer.
- [ ] **Étape 5 : commit** `feat: le serveur collecte seul le catalogue des promos`.

### Tâche 7 : classement d'un compte à partir du catalogue

**Fichiers :**
- Créer : `server/src/collect/classify.ts` (remplace `collect.ts`, supprimé) ; `server/test/classify.db.test.ts` (remplace `collect.db.test.ts`, rétablit les essais mis en `skip`)
- Modifier : `server/src/main.ts`, `server/src/collect/scheduler.ts` (nom de la fonction passée)

**Interfaces :**
- `export interface ClassifyDeps { pool: pg.Pool; http: JsonGetter; serverKey: string; encryptionKey: Buffer; catalog: CatalogCollector; now(): Date }`
- `export async function classifyAccount(deps: ClassifyDeps, accountId: number): Promise<CollectResult>` (`CollectResult` et `FailureReason` gardent leur forme actuelle).
- Déroulé : `deps.catalog.ensure(country)` ; `loadOnSale(pool, country, run.weekStart)` (vide : `SteamFormatError("aucune promo reçue")`) ; bibliothèque par `readLibrary` (inchangé : clé personnelle seulement si la bibliothèque est privée) ; étiquettes des jeux possédés : `loadInfos` d'abord, puis `fetchGameInfo` (clé du serveur) pour `missingInfos`, puis `saveInfos` ; `selectGames` et `selectCategories` (inchangés dans cette branche, `minDiscount: COLLECT_MIN_DISCOUNT`) ; une transaction : verrou sur le compte actif (sinon `skipped`), ligne `collections` (semaine du relevé), lignes `collection_games` dans l'ordre (`rank` = position), bibliothèque enregistrée si elle n'est pas ancienne.
- Un échec n'écrit que `collection_failures` (raison comme aujourd'hui) ; la panne du catalogue (`SteamError`) donne `steam_unavailable`.

- [ ] **Étape 1 : essais** (reprendre ceux de `collect.db.test.ts` qui restent vrais) : « deux comptes du même pays : un seul relevé du catalogue, deux classements différents » ; « une bibliothèque privée est lue avec la clé personnelle, jamais le catalogue » ; « la première connexion d'un compte dont le pays n'a pas de catalogue déclenche la collecte du catalogue puis le classement » ; « la panne de Steam au catalogue note l'échec du compte avec `steam_unavailable` et n'écrit aucun classement » ; « la bibliothèque d'un compte illisible (et sans copie ancienne) échoue pour ce compte seul, l'autre est classé » ; « les étiquettes d'un jeu possédé absent du catalogue sont lues une fois, puis servies depuis `game_infos` (second classement : zéro appel) » ; « un compte désactivé pendant la collecte donne `skipped` » ; « une bibliothèque vide est classée sans erreur ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: classement d'un compte à partir du catalogue partagé`.

### Tâche 8 : lecture des semaines, « Nouveau » et « À offrir »

**Fichiers :**
- Modifier : `server/src/routes/weeks.ts`, `server/src/api.ts`
- Tests : `server/test/weeks.db.test.ts`, `server/test/contract.db.test.ts`

**Interfaces :**
- `WeekResponse` gagne `gifts: Game[]` (« À offrir » : jeux du catalogue de la semaine, dans le pays du compte, que sa dernière bibliothèque contient, remise ≥ remise minimale du compte, du plus remisé au moins remisé puis par nom) ; `ranked` reste, toujours `true` (sa suppression est hors de ce plan).
- `Game` : mêmes champs qu'aujourd'hui, lus dans `catalog_games` + `game_infos` ; `isNew` = le jeu est apparu au dernier relevé de la semaine (`first_run_id` = dernier `catalog_runs.id` de ce pays et de cette semaine) **et** la semaine a eu un relevé auparavant ; `collectedAt` = date du `last_run_id` ; `endedAt` = `ended_at` ; `country` = pays du relevé.
- `GET /api/weeks` : semaines du compte (celles de ses `collections`), nombre de jeux de ses sélections de la semaine dont la remise actuelle ≥ remise minimale. `GET /api/weeks/:weekStart` : ses sélections (`bool_or` des marques sur la semaine, « Pour vous » dans l'ordre de `rank`), plus `gifts`.

- [ ] **Étape 1 : essais** : « les sélections d'un compte ne contiennent jamais celles d'un autre » ; « `isNew` est vrai seulement pour un jeu apparu au dernier relevé d'une semaine qui en a eu un avant » ; « `gifts` contient les jeux possédés en promo, filtrés par la remise minimale, et seulement pour le compte qui les possède » ; « un compte sans bibliothèque enregistrée a `gifts: []` » ; « un pays différent : le compte ne voit que le catalogue de son pays » ; « la forme de la réponse correspond au contrat (`contract.db.test.ts`) ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: lecture des semaines depuis le catalogue partagé, avec « À offrir »`.

### Tâche 9 : « Tout », lu côté serveur

**Fichiers :**
- Modifier : `server/src/routes/weeks.ts`, `server/src/api.ts`
- Test : `server/test/all.db.test.ts`

**Interfaces :**
- `GET /api/weeks/:weekStart/all?search=<texte>&sort=discount|price|reviews|name&offset=<entier ≥ 0>` → `AllResponse { total: number; games: Game[] }` (`export interface AllResponse` dans `api.ts`), 50 jeux au plus par réponse, `sort` par défaut `discount`.
- Contenu : le catalogue de la semaine dans le pays du compte, **sans les jeux de la dernière bibliothèque de ce compte**, remise ≥ remise minimale du compte. `search` est passé par la même fonction `plain` avant de comparer à `search_name` ; les jeux sont rendus par un `LIKE … ESCAPE '\'` dont `%`, `_` et `\` sont échappés ; `search` plus long que 100 signes : 400. `offset` négatif, non entier ou > 10 000 000 : 400. Tri total (départage final par `appid`) : discount décroissant, price croissant, reviews (pourcentage puis nombre d'avis, sans avis en dernier), name croissant. Même schéma d'erreur que les autres routes (`invalid_request`).

- [ ] **Étape 1 : essais** : « renvoie 50 jeux et `total` exact, puis la page suivante avec `offset=50`, sans doublon ni trou » ; « les jeux possédés par le compte sont absents, mais présents pour un autre compte » ; « la remise minimale du compte filtre et `total` en tient compte » ; « la recherche ignore la casse et les accents » ; « `search=100%` et `search=a_b` ne jouent pas les jokers ; `search='` et `search=\` ne donnent pas 500 » ; « `search` de 101 signes, `offset=-1`, `offset=1.5`, `sort=prix` donnent 400 » ; « chaque tri est ordonné (un essai par valeur) » ; « sans session : 401 `not_signed_in` » ; « semaine inconnue : liste vide, `total: 0` ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: « Tout » lu côté serveur avec recherche, tri et pagination`.

### Tâche 10 : limite de lectures

**Fichiers :** `server/src/routes/weeks.ts`, `server/src/app.ts` (si la clé de limite y est définie) ; test `server/test/weeks.db.test.ts`.

**Interfaces :** les trois routes `GET /api/weeks`, `GET /api/weeks/:weekStart` et `GET /api/weeks/:weekStart/all` portent `config.rateLimit = { max: 60, timeWindow: "1 minute", keyGenerator }` où `keyGenerator(request)` renvoie le cookie de session s'il existe (limite **par session**), sinon l'adresse de la requête. Au-delà : 429 `too_many_requests` (gestionnaire d'erreurs existant). Les routes de connexion et de clés gardent leurs limites.

- [ ] **Étape 1 : essais** : « la 61e lecture d'une minute pour une même session rend 429 » ; « une autre session n'est pas touchée par cette limite » ; « la limite n'est pas appliquée à `/api/health` ni aux fichiers de l'application » ; « le message d'erreur du 429 est celui de `error.too_many_requests` dans les deux dictionnaires (clé existante, sinon l'ajouter) ».
- [ ] **Étapes 2 à 4**. Si le greffon de limite ne voit pas le cookie à ce moment du cycle de la requête, le dire dans le registre `Ruling:` et choisir la clé par adresse seule : la limite reste par visiteur.
- [ ] **Étape 5 : commit** `feat: limite de lectures par session`.

### Tâche 11 : « À offrir » dans l'application

**Fichiers :**
- Modifier : `web/src/data/categories.ts`, `web/src/router.ts`, `web/src/components/CategoryTabs.tsx` (si nécessaire), `web/src/views/week/CategoryView.tsx`, `web/src/i18n/fr.ts`, `web/src/i18n/en.ts`, `web/test/helpers/data.ts`
- Tests : `web/test/categories.test.ts`, `web/test/router.test.ts`, `web/test/category.test.tsx`

**Interfaces :**
- `CATEGORIES` devient `["forYou", "topRated", "discounts", "news", "gifts", "all"] as const` ; `type ListCategory = Exclude<Category, "all">` ; `categoryGames(week: WeekResponse, category: ListCategory): Game[]` (`"gifts"` → `week.gifts`, sans repli : une copie gardée sur l'appareil sans ce champ donne `[]`).
- Adresses : `?categorie=a-offrir` (gifts) et `?categorie=tout` (all). Clés : `category.gifts` « À offrir » / « Gifts », `category.all` « Tout » / « All », `category.noGifts` « Aucun de vos jeux n'est en promo cette semaine. » (+ anglais).
- « À offrir » utilise `CategoryView` (recherche, tri, filtre de remise, aperçu) avec la variante de ligne `plain`.

- [ ] **Étape 1 : essais** : « `categoryGames(week, "gifts")` rend `week.gifts` » ; « une semaine sans champ `gifts` donne une liste vide » ; « les adresses `a-offrir` et `tout` sont comprises et reconstruites » ; « l'onglet « À offrir » s'affiche et sa liste vide montre `category.noGifts` » ; « le test des dictionnaires passe (mêmes clés fr/en) ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: catégorie « À offrir »`.

### Tâche 12 : « Tout » dans l'application

**Fichiers :**
- Créer : `web/src/data/useAll.ts`, `web/src/views/week/AllView.tsx`
- Modifier : `web/src/views/Week.tsx`, `web/src/i18n/fr.ts`, `web/src/i18n/en.ts`, `web/src/styles/app.css`
- Tests : `web/test/all.test.tsx`

**Interfaces :**
- `useAll(weekStart: string | null, query: { search: string; sort: "discount" | "price" | "reviews" | "name" }, props: ViewProps, appliedDiscount: number): { games: Game[]; total: number | null; loading: boolean; error: ClientError | null; hasMore: boolean; more(): void }` — appelle `GET /api/weeks/${weekStart}/all?…&offset=` ; repart de zéro quand la semaine, la recherche (attente de 300 ms), le tri ou la remise appliquée changent ; ignore une réponse arrivée après un changement ; `more()` ajoute les 50 jeux suivants ; sur `not_signed_in`, appelle `props.onExpired()`. **Aucune écriture** dans `deps.store` : « Tout » n'est jamais gardé sur l'appareil.
- `AllView` : barre de recherche, tri (remise, prix, avis, nom), filtre de remise (`DiscountFilter` existant), compteur `all.count` « {total} jeux », liste de lignes `GameRow`, bouton **« Afficher plus »** (`all.more` ; « Show more ») **sans nombre**, absent quand `hasMore` est faux. Hors connexion (`offline`) : message `all.offline` « Cette liste demande une connexion. » ; liste vide : `all.empty`. Erreurs : `error.<code>` (dont `too_many_requests`). Les autres catégories restent consultables hors connexion.
- Dans `Week.tsx`, `category === "all"` monte `AllView` à la place de `CategoryView`.

- [ ] **Étape 1 : essais** : « la première page montre 50 jeux et le total » ; « « Afficher plus » ajoute la page suivante ; il disparaît quand tout est affiché » ; « le bouton ne contient aucun nombre » ; « une recherche repart de la première page après l'attente » ; « changer la remise appliquée recharge » ; « hors connexion : message et aucun appel » ; « une réponse tardive d'une ancienne recherche est ignorée » ; « une session expirée pendant « Afficher plus » appelle `onExpired` » ; « 429 : le message de limite s'affiche et la liste déjà affichée reste » ; « rien n'est écrit dans le stockage de l'appareil ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: catégorie « Tout » avec « Afficher plus »`.

### Tâche 13 : essais de navigateur, documents et passage complet de la branche B

**Fichiers :** `web/e2e/fake-server.ts`, `web/e2e/data.ts`, `web/e2e/app.spec.ts`, `README.md`, `CHANGELOG.md`, `docs/serveur.md`, `CLAUDE.md`.

- [ ] La fausse API des essais de navigateur gagne `GET /api/weeks/:weekStart/all` (50 jeux par page, recherche, tri) et `gifts` dans la semaine. Essais : « « À offrir » montre les jeux possédés en promo », « « Tout » : recherche, « Afficher plus », hors connexion le message ».
- [ ] Documents : catalogue collecté par le serveur seul (la clé du serveur) ; la clé personnelle ne sert qu'à lire une bibliothèque privée ; deux étapes ; conservation illimitée pour l'instant ; nouvelles catégories ; base recréée (structure refaite) ; limite de lectures ; surveiller le volume de la base (`docker compose exec db …` en lecture seule, commande exacte à écrire dans le guide) ; rappel : ne pas lancer de commande qui appelle Steam sans l'utilisateur.
- [ ] `sh .superpowers/run.sh`, `npm run e2e -w @soldes/web` (essais de navigateur), `npm run build -w @soldes/web` (avec la vérification de la CSP) et la reconstruction de l'image de test (`/tmp/image.sh` dans l'atelier) rendent 0. Pousser, commit `docs: catalogue partagé, « À offrir » et « Tout »`.

---

# Branche C — `feat/pour-vous-gouts`

### Tâche 14 : « Pour vous » par les goûts

**Fichiers :**
- Modifier : `server/src/selection/rank.ts`, `server/src/collect/classify.ts`, `server/src/db/migrations/001_init.sql`
- Tests : `server/test/rank.test.ts`, `server/test/classify.db.test.ts`

**Interfaces :**
- `selectGames(options: { catalog: readonly CatalogEntry[]; owned: readonly OwnedGame[]; ownedInfos: readonly GameInfo[]; minDiscount: number; limit?: number }): { games: CatalogEntry[]; byTaste: boolean }` (change le type de retour ; adapter les appelants et les essais).
- Poids d'une étiquette = Σ sur les jeux possédés portant l'étiquette de `ln(1 + minutes jouées)` × rareté, rareté = `max(0, ln(N / (1 + df)))` avec `N` = nombre de jeux du catalogue reçu et `df` = nombre de ces jeux portant l'étiquette. Les poids sont normalisés de 0 à 1 par le plus grand poids **parmi les étiquettes présentes dans le catalogue** (`df ≥ 1`). Affinité d'un jeu = moyenne des poids de ses étiquettes (0 s'il n'en a aucune). Score = `0,9 × affinité + 0,1 × qualité` (`quality()` de `ranking-rules.ts`) ; départage par remise, puis `appid`. `byTaste` = le plus grand poids est > 0 ; sinon la liste est classée par qualité seule.
- `collections.taste boolean NOT NULL` dans `001_init.sql` ; `classifyAccount` l'écrit ; `WeekResponse` gagne `taste: boolean` (celui de la dernière collection de la semaine ; `true` si la semaine n'a aucune collection).

- [ ] **Étape 1 : essais** (`rank.test.ts`) : « deux bibliothèques jouées dans des genres différents donnent deux listes différentes » ; « une étiquette présente dans presque tout le catalogue pèse bien moins qu'une étiquette rare » ; « une étiquette absente du catalogue ne fausse pas la normalisation (les poids des jeux proposés vont jusqu'à 1) » ; « à affinité égale, la qualité décide ; l'affinité décide avant la qualité (0,9 / 0,1) » ; « un jeu possédé n'est jamais proposé » ; « sans jeu possédé, ou avec tous les temps à 0, `byTaste` est faux et l'ordre suit la qualité » ; « une bibliothèque dont les jeux n'ont aucune étiquette donne `byTaste` faux » ; « aucune remise sous le minimum ». `classify.db.test.ts` : « `collections.taste` vaut faux pour une bibliothèque vide et vrai sinon » ; `weeks.db.test.ts` : « `taste` est dans la réponse ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: « Pour vous » classé à 90 % par les goûts`.

### Tâche 15 : l'application dit quand « Pour vous » suit les avis

**Fichiers :** `web/src/views/week/CategoryView.tsx`, `web/src/i18n/fr.ts`, `web/src/i18n/en.ts`, `web/test/helpers/data.ts`, `web/test/category.test.tsx`.

**Interfaces :** clé `category.noTaste` : « Pas assez de temps de jeu pour deviner vos goûts : cette liste suit les avis. » / « Not enough playtime to guess your tastes: this list follows reviews. » Affichée dans la catégorie « Pour vous » (pas sur l'accueil) quand `week.taste === false`. Une copie gardée avant ce champ (`taste` absent) n'affiche rien.

- [ ] **Étape 1 : essais** : « `taste: false` montre le message dans « Pour vous » seulement » ; « `taste: true` ou absent : aucun message ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: message quand « Pour vous » ne repose pas sur les goûts`.

### Tâche 16 : commande de diagnostic

**Fichiers :** `server/src/admin.ts`, `server/test/admin.db.test.ts`, `docs/serveur.md`.

**Interfaces :** `diagnose:foryou` (sans argument ; avec argument : aide et code 2), lue dans la base seule — **aucun appel à Steam** — affiche, sans nom ni SteamID, par compte actif : `compte {id} : {possédés} jeux possédés, {joués} avec du temps de jeu, « Pour vous » : {n} jeux, goûts : oui|non` ; puis par paire de comptes : `comptes {a} et {b} : {k} jeux communs sur {min(n_a, n_b)}`. Les listes sont celles de la dernière collection de chaque compte (`for_you`). Un compte sans collection : `compte {id} : aucune liste`.

- [ ] **Étape 1 : essais** : « affiche les nombres attendus pour deux comptes aux bibliothèques et listes connues » ; « la sortie ne contient ni nom ni SteamID (chercher les valeurs de la base d'essai) » ; « aucun appel réseau (le client Steam des essais n'est pas appelé) » ; « un compte sans collection est signalé » ; « avec un seul compte, aucune ligne de paire » ; « l'aide cite la commande ».
- [ ] **Étapes 2 à 4**, **étape 5 : commit** `feat: commande diagnose:foryou`. Dans `docs/serveur.md`, expliquer comment l'utilisateur la lance avec deux comptes réels pour vérifier les nombres (0,9 / 0,1, rareté).

### Tâche 17 : documents, passage complet, relecture et Pull Request

- [ ] `README.md`, `CHANGELOG.md` (version 1.0.0 : inscription libre ; catalogue partagé ; « Pour vous » par les goûts ; « À offrir » ; « Tout » ; limite de lectures ; base recréée), `docs/serveur.md` (passage à la 1.0 de bout en bout), `CLAUDE.md` (« État » : trois branches terminées, ce qui reste à essayer sur le VPS, rappels).
- [ ] `sh .superpowers/run.sh`, `npm run e2e -w @soldes/web`, construction avec la CSP, reconstruction de l'image de test : tout à 0.
- [ ] Relecture de toute la branche C par un relecteur frais sur le modèle le plus capable (`superpowers:executing-plans`, « Final Review »), avec la section « À vérifier en relisant » ; un seul passage de corrections, chaque correction d'abord par un essai qui échoue.
- [ ] Pousser la branche C ; ouvrir la Pull Request « 1.0 » vers `main` par l'API REST (corps : résumé, limites, essais restant à faire sur le VPS et de vrais appareils ; pied de page demandé). **Ne pas fusionner, ne pas étiqueter.** Annoncer à l'utilisateur ce qu'il doit essayer et dans quel ordre.
