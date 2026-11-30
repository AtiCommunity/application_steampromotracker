# Soldes Steam – Plan 2 : serveur

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un serveur déployable avec Docker Compose : connexion Steam sur invitation, comptes, collecte quotidienne, historique par semaine et notification de test.

**Architecture:** Un seul processus Node (Fastify) sert l'API, une page d'essai et le planificateur ; PostgreSQL conserve les données ; Caddy fournit le HTTPS et est seul exposé. La logique de sélection est en fonctions pures ; seul `server/src/steam/` définit les appels à l'API de données Steam. Le catalogue des promos est lu une fois par jour et par pays, gardé en mémoire, puis classé pour chaque compte.

**Tech Stack:** Node.js 26, TypeScript 7.0.2 (vérification seule), Vitest 5.1.2, fastify 5.12.8, @fastify/cookie 11.1.5, @fastify/rate-limit 11.3.0, @fastify/static 11.0.0, pg 8.23.1 (@types/pg 8.23.1), web-push 4.0.0 (@types/web-push 3.6.4), images Docker `node:26-slim`, `postgres:18`, `caddy:2`.

**Spec:** `docs/superpowers/specs/2026-11-30-soldes-steam-web-design.md`

## Global Constraints

- « Aucune clé dans le code, les fichiers versionnés, les fixtures, les messages d'erreur ou les journaux. » Jamais de clé, de mot de passe ou d'identifiant d'accès dans la conversation. Les valeurs secrètes passent par des variables d'environnement définies par l'utilisateur.
- Sur le VPS, rien ne s'installe en dehors de Docker et Docker Compose, tests compris.
- Seul `server/src/steam/` définit les appels à l'API de données Steam. La connexion OpenID est dans `server/src/auth/`. SteamDB n'est jamais utilisé.
- Seuil de remise : entier de 50 à 100, 50 par défaut. 50 jeux au plus par actualisation. Jeux seuls, sans extensions ni logiciels.
- Pays et devise proposés : ceux vérifiés pendant l'essai, `FR` (euro, textes `french`, par défaut) et `US` (dollar, `english`). Langue de l'application : `fr` (défaut) ou `en`.
- Collecte à 5 h, heure de Paris. Semaines du lundi au dimanche, dans ce fuseau.
- Chaque requête est limitée aux données du compte connecté.
- Développement piloté par les tests. Aucun test n'appelle Steam ni un service de notification réel.
- Messages de commit au format Conventional Commits, branche `feat/serveur`.

## Choix de ce plan (proposés, à valider à la relecture)

- **Toutes les promos sont lues** (plafond de sécurité de 100 000 ; au-delà, la collecte échoue au lieu de tronquer).
- Les réponses de la liste des promos portent déjà étiquettes, avis, type et image (vérifié sur les 150 articles capturés) : pas d'appel de détails pour le catalogue.
- Secrets du serveur dans un fichier `.env` sur le VPS (droits 600, ignoré par Git), car ils doivent survivre aux redémarrages.
- Session de 90 jours, prolongée à chaque usage. Une session expirée n'ouvre plus rien, mais sa ligne reste : les alertes de ce navigateur ne cessent qu'à la déconnexion, à la désactivation ou à la suppression du compte, ou quand le service de notification déclare l'abonnement mort. Connexion et inscription limitées à 10 requêtes par minute et par adresse.
- Classement : `0,6 × affinité + 0,4 × qualité` (détail en tâche 7).
- La vérification « terminée » porte sur les jeux relevés depuis 28 jours.
- La page d'essai est provisoire : le plan 3 la remplace par l'application React.

## Hors de ce plan

Application React, avec l'information que l'administrateur du serveur peut techniquement déchiffrer les clés personnelles (plan 3) ; réglages et envoi planifié des notifications (plan 4) ; sauvegardes, durée de conservation et finition (plan 5). **Avant d'ouvrir à d'autres :** tester les bibliothèques publique et privée d'un autre compte, et publier une politique de confidentialité. Les conditions de l'API (https://steamcommunity.com/dev/apiterms) la demandent, avec l'indication des données Steam conservées et du pays de stockage ; elles fixent aussi la limite à 100 000 appels par jour.

## Hypothèses non vérifiées (chacune doit échouer sans dégât)

| Hypothèse | Si elle est fausse |
| --- | --- |
| Un jeu sans promo a un `best_purchase_option` sans remise | Il reste « inconnu » : jamais marqué « terminée » à tort |
| Forme de `GetPlayerSummaries` : `response.players[0].personaname` | Le nom reste vide ; la connexion réussit |
| Bibliothèque privée d'autrui : `{"response": {}}` | Erreur de format, jamais une bibliothèque vide |
| Adresse de base des images | Images cassées ; une constante à corriger |
| Samsung Internet utilise un service de la liste autorisée | Abonnement refusé avec un message clair |

## Review Focus

1. Le VPS est éteint à 5 h, ou le serveur redémarre plusieurs fois : une seule collecte rattrapée par compte, sans doublon (tâche 9).
2. Steam tombe ou répond de travers au milieu de la pagination : collecte en échec, ancienne liste intacte, rien marqué « terminée » (tâches 1 et 8).
3. Deux inscriptions simultanées avec le même code : un seul compte créé (tâche 4).
4. Retour arrière ou rechargement de l'adresse de retour Steam : refus propre avec invitation à recommencer, sans erreur 500 ni seconde session (tâche 5).
5. `.env` absent, incomplet ou clé de chiffrement mal copiée : le serveur refuse de démarrer en nommant la variable, sans afficher sa valeur (tâche 2).

## Fichiers

```
server/src/steam/        existant ; catalog dans deals.ts, + offers.ts, profile.ts
server/src/config.ts     variables d'environnement
server/src/main.ts       démarrage
server/src/app.ts        assemblage Fastify, journaux, garde d'origine
server/src/db/           pool.ts, migrate.ts, migrations/001_init.sql
server/src/security/     secrets.ts, sessions.ts
server/src/accounts/     invites.ts, accounts.ts
server/src/auth/         openid.ts
server/src/routes/       auth.ts, me.ts, weeks.ts, push.ts
server/src/selection/    week.ts, rank.ts
server/src/collect/      catalog-cache.ts, collect.ts, scheduler.ts
server/src/push/         endpoints.ts, send.ts
server/src/admin.ts      commandes d'administration
server/public/           page d'essai provisoire
server/test/             *.test.ts sans base ; *.db.test.ts avec PostgreSQL
deploy/Caddyfile
.env.example
docs/serveur.md
```

**Tests avec base.** `npm test` ne lance que les tests sans base (l'image `steam` reste utilisable). `npm run test:db` lance les `*.db.test.ts` et exige `TEST_DATABASE_URL` ; sans elle, il échoue avec un message, il n'ignore rien. `npm run test:all` lance les deux. Sur le VPS : `docker compose run --rm tests`. Dans l'environnement de Claude, un PostgreSQL 16 local sert (l'image `postgres:18` ne peut pas y être téléchargée) : le SQL reste standard, et seul le lancement sur le VPS vérifie la version 18.

L'aide `server/test/helpers/db.ts` fournit `testDb(): Promise<{ pool: pg.Pool; close(): Promise<void> }>` : schéma neuf au nom aléatoire, migré, supprimé à la fermeture.

---

### Task 1: Compléter le module Steam

**Files:**
- Modify: `server/src/steam/deals.ts`, `details.ts`, `models.ts`, `requests.ts`
- Create: `server/src/steam/offers.ts`, `server/src/steam/profile.ts`
- Test: `server/test/deals.test.ts`, `offers.test.ts`, `profile.test.ts`

**Interfaces:**
- Consumes: `JsonGetter`, `parseDeal`, `parseGameInfo`, `Deal`, `GameInfo`.
- Produces: `interface CatalogEntry { readonly deal: Deal; readonly info: GameInfo }` ; `fetchCatalog(http, key, options): Promise<CatalogEntry[]>` avec les options de `fetchDeals`, `maxItems` à 100 000 par défaut ; `fetchDeals` inchangé en signature, devient `fetchCatalog(...).map(e => e.deal)` ; `type OfferStatus = "discounted" | "ended" | "unknown"` ; `offerStatus(item: unknown): OfferStatus` ; `fetchOfferStatuses(http, key, appids, {country, language, batchSize = 100}): Promise<Map<number, OfferStatus>>` ; `fetchPersonaName(http, key, steamid): Promise<string | null>` ; `PLAYERS_URL`, `playersParams(key, steamid)` (`ISteamUser/GetPlayerSummaries/v2`).

- [ ] **Step 1: Écrire les tests**
  - « le catalogue porte la promo et les détails » : sur `real/deals_FR.json` (client simulé, total ramené à 50), `catalog.length === 50`, chaque `info.appid === deal.appid`, `info.tagIds.length > 0`, `info.isGame === true`, `info.imageUrl !== null`.
  - « un article sans détails lisibles est écarté et compté » : `onDiscard("unreadable")`.
  - « une page vide avant la fin est une erreur » : total 1000, première page 500, puis aucune `store_items` → rejet `SteamFormatError` « liste de promos tronquée ». Même résultat avec `store_items: []`.
  - « un total qui baisse un peu pendant la lecture est admis » : total 1000, 990 reçus puis page vide → résolu (tolérance : au moins 98 % du dernier total).
  - « au-delà du plafond de sécurité, erreur » : `maxItems: 100`, total 101 → rejet `SteamFormatError`.
  - `offerStatus` : remise 60 → `"discounted"` ; remise 20 → `"discounted"` ; `best_purchase_option` avec prix et sans `discount_pct` → `"ended"` ; sans `best_purchase_option` → `"unknown"` ; `success: 15` → `"unknown"` ; lot en meilleure offre avec jeu seul non remisé → `"ended"` ; lot sans offre du jeu seul lisible → `"unknown"`.
  - `fetchPersonaName` : `players: [{personaname: "Nom"}]` → `"Nom"` ; liste vide ou autre forme → `null` ; `SteamUnavailable` → `null` ; `SteamKeyRejected` → relancée.
- [ ] **Step 2:** `npm test` → FAIL (`fetchCatalog is not a function`, modules absents).
- [ ] **Step 3:** Implémenter. La tolérance remplace l'arrêt silencieux sur page vide.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS. Les tests existants de pagination qui simulaient une fin anticipée sont adaptés, avec une ligne « Ruling » au registre.
- [ ] **Step 5:** Commit `feat: catalogue complet des promos, etat des offres et nom de profil`.

---

### Task 2: Socle du serveur et base de données

**Files:**
- Create: `server/src/config.ts`, `app.ts`, `db/pool.ts`, `db/migrate.ts`, `db/migrations/001_init.sql`, `push/send.ts` (types `PushSender` et `PushTarget` seuls), `server/test/helpers/db.ts`
- Modify: `server/package.json`, `server/tsconfig.json`, `Dockerfile`, `compose.yaml`
- Test: `server/test/config.test.ts`, `app.db.test.ts`

**Interfaces:**
- Produces:
  - `interface Config { baseUrl: URL; databaseUrl: string; steamServerKey: string; encryptionKey: Buffer; vapid: { publicKey: string; privateKey: string; subject: string }; port: number }` ; `loadConfig(env): Config` ; `class ConfigError extends Error`. Variables : `BASE_URL`, `DATABASE_URL`, `STEAM_SERVER_KEY`, `ENCRYPTION_KEY` (32 octets en base64), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PORT` (3000). `vapid.subject` = origine de `BASE_URL`. `http:` admis pour `localhost` et `127.0.0.1` seulement.
  - `createPool(url): pg.Pool` ; `migrate(pool): Promise<void>` (table `schema_migrations`, chaque fichier SQL une fois, en transaction, sous verrou consultatif).
  - `interface Deps { config: Config; pool: pg.Pool; http: JsonGetter; fetch: FetchLike; push: PushSender; collectSoon(accountId: number): void; now(): Date; logStream?: { write(line: string): void } }` ; `buildApp(deps): Promise<FastifyInstance>`. `PushSender` est déclaré dans `push/send.ts` : `send(sub: PushTarget, payload: string): Promise<"sent" | "gone" | "failed">` avec `interface PushTarget { endpoint: string; p256dh: string; auth: string }`.

**Schéma `001_init.sql`** (identifiants `bigint generated always as identity`, dates `timestamptz`, suppressions en cascade depuis `accounts`) :

| Table | Colonnes |
| --- | --- |
| `accounts` | id, steamid text unique, persona_name text null, created_at, disabled_at null, country text défaut `FR`, min_discount int défaut 50 (contrainte 50–100), locale text défaut `fr`, personal_key bytea null, personal_key_invalid bool défaut false |
| `invites` | id, code_hash bytea unique, created_at, expires_at, revoked_at null, used_at null, used_by → accounts (mis à null) |
| `sessions` | token_hash bytea clé, account_id →, created_at, expires_at |
| `signups` | token_hash bytea clé, steamid text, persona_name null, expires_at |
| `openid_nonces` | nonce text clé, seen_at |
| `libraries` | account_id → clé, games jsonb, read_at |
| `collections` | id, account_id →, collected_at, week_start date, country, min_discount, library_read_at, library_stale bool |
| `collection_games` | collection_id → (cascade), appid int, rank int, name, discount_pct int, final_cents int, original_cents int, formatted_price text, ends_at null, image_url null, review_percent int null, review_count int, is_new bool, ended_at null ; clé (collection_id, appid) |
| `collection_failures` | id, account_id →, failed_at, reason text |
| `push_subscriptions` | id, account_id →, session_hash → sessions (cascade), endpoint text unique, p256dh, auth, created_at |

- [ ] **Step 1: Écrire les tests**
  - « configuration complète acceptée » : valeurs factices ; `config.port === 3000`, `encryptionKey.length === 32`.
  - `test.each` sur chaque variable obligatoire absente : `ConfigError` dont le message contient le nom de la variable.
  - « clé de chiffrement mal copiée » : `ENCRYPTION_KEY: "SECRETcourt"` → message contenant `ENCRYPTION_KEY` et ne contenant pas `SECRETcourt`.
  - « http refusé hors localhost » : `BASE_URL: "http://exemple.test"` → `ConfigError` ; `http://localhost:3000` accepté.
  - « migrer deux fois ne change rien » ; « le seuil 49 est refusé par la base ».
  - « santé » : `GET /api/health` → 200 `{ok:true}` ; pool fermé → 503.
  - « les journaux n'ont jamais la chaîne de requête » : `GET /api/health?secret=SECRET` avec `logStream` → le journal contient `/api/health` et pas `SECRET`.
  - « erreur interne sans détail » : route de test qui lève `Error("SECRET")` → 500 `{error:"internal"}`, corps sans `SECRET`.
- [ ] **Step 2:** Démarrer le PostgreSQL local, `npm run test:all` → FAIL (modules absents).
- [ ] **Step 3:** Implémenter. Journal Fastify : sérialiseur de requête réduit à méthode et chemin ; les erreurs journalisées gardent nom et pile, pas les corps ni les en-têtes. `trustProxy: 1`. Scripts : `test` (exclut `*.db.test.ts`), `test:db`, `test:all`. Compose : services `db-test` (`postgres:18`, `tmpfs` sur `/var/lib/postgresql`, `healthcheck` `pg_isready`, profil `tests`, mot de passe factice propre à cette base jetable) et `tests` (profil `tests`, `npm run test:all && npm run typecheck`).
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS ; `docker compose config --quiet` → code 0.
- [ ] **Step 5:** Commit `feat: socle du serveur et base de donnees`.

---

### Task 3: Secrets, sessions et garde d'origine

**Files:**
- Create: `server/src/security/secrets.ts`, `sessions.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/secrets.test.ts`, `sessions.db.test.ts`

**Interfaces:**
- Produces: `encryptSecret(plain: string, key: Buffer, context: string): Buffer` (AES-256-GCM, IV aléatoire de 12 octets, `context` en données associées, format IV‖étiquette‖texte chiffré) ; `decryptSecret(blob, key, context): string` ; `randomToken(): string` (32 octets, base64url) ; `hashToken(token): Buffer` (SHA-256) ; `SESSION_COOKIE = "__Host-session"` ; `createSession(pool, accountId, now): Promise<string>` ; `readSession(pool, token, now): Promise<{accountId: number; tokenHash: Buffer} | null>` ; `destroySession(pool, token)` ; dans `app.ts`, le préhandler `requireAccount` qui pose `request.account = {id, tokenHash}`.

- [ ] **Step 1: Écrire les tests**
  - aller-retour chiffré ; deux chiffrements du même texte diffèrent ; autre `context`, autre clé ou octet modifié → erreur dont le message ne contient pas le texte.
  - « le jeton n'est pas stocké en clair » : aucune ligne `sessions` ne contient le jeton.
  - session valide ; inutilisée 90 jours → `null`, ligne conservée ; utilisée au 80ᵉ jour → encore valide au 160ᵉ ; compte désactivé → `null` ; détruite → `null`.
  - « sans session, 401 » ; « POST d'une autre origine, 403 » : `Origin: https://autre.test` ou en-tête absent → 403 sur toute méthode autre que GET et HEAD ; `Origin` égale à celle de `BASE_URL` → admise.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter avec `node:crypto`. Cookie : `httpOnly`, `secure`, `sameSite: "lax"`, `path: "/"`, 90 jours, renvoyé quand la session est prolongée (au plus une fois par jour).
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: chiffrement des secrets, sessions et garde d'origine`.

---

### Task 4: Invitations, comptes et administration

**Files:**
- Create: `server/src/accounts/invites.ts`, `accounts.ts`, `server/src/admin.ts`
- Test: `server/test/accounts.db.test.ts`, `admin.db.test.ts`

**Interfaces:**
- Consumes: `hashToken`.
- Produces: `createInvite(pool, {days}, now): Promise<{id: number; code: string}>` (code de 16 caractères base32 aléatoires, seul son condensat est stocké) ; `listInvites(pool)` ; `revokeInvite(pool, id, now): Promise<boolean>` ; `registerWithInvite(pool, {steamid, personaName, code}, now): Promise<{ok: true; accountId: number} | {ok: false; reason: "invalid_code"}>` ; `findAccount(pool, steamid): Promise<{id: number; disabled: boolean} | null>` ; `listAccounts`, `disableAccount(pool, id, now)`, `enableAccount(pool, id)`, `deleteAccount(pool, id)` ; `runAdmin({argv, pool, log, now}): Promise<number>`.
- Commandes : `invite:create [--days 7]`, `invite:list`, `invite:revoke <id>`, `account:list`, `account:disable <id>`, `account:enable <id>`, `secrets` (sans base : écrit les lignes `ENCRYPTION_KEY=`, `VAPID_PUBLIC_KEY=`, `VAPID_PRIVATE_KEY=`, `POSTGRES_PASSWORD=`, destinées à être redirigées vers `.env`).

- [ ] **Step 1: Écrire les tests**
  - code valide → compte créé, code consommé ; réutilisé, révoqué, expiré ou inconnu → `invalid_code`, aucun compte.
  - « saisie avec minuscules, espaces ou tirets » acceptée.
  - « deux inscriptions simultanées, même code » : `Promise.all` de deux SteamID → exactement un `ok: true`, un seul compte.
  - « SteamID déjà inscrit : le code n'est pas consommé ».
  - révoquer un code déjà utilisé ne désactive pas le compte.
  - désactiver supprime les sessions (et par cascade les abonnements) et garde les collections ; réactiver rétablit la connexion ; `deleteAccount` ne laisse aucune ligne du compte dans aucune table.
  - admin : `invite:create` affiche le code une fois ; `invite:list` ne l'affiche jamais ; commande ou identifiant invalide → code 2 et usage ; `secrets` produit une `ENCRYPTION_KEY` de 32 octets acceptée par `loadConfig`.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter. Consommation atomique : une transaction, `UPDATE invites … WHERE code_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > $2 RETURNING id`, puis insertion du compte ; annulation si l'un échoue.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: invitations, comptes et commandes d'administration`.

---

### Task 5: Connexion avec Steam

**Files:**
- Create: `server/src/auth/openid.ts`, `server/src/routes/auth.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/openid.test.ts`, `auth.db.test.ts`

**Interfaces:**
- Consumes: sessions, `findAccount`, `registerWithInvite`, `fetchPersonaName`.
- Produces: `STEAM_OPENID = "https://steamcommunity.com/openid/login"` ; `loginUrl(baseUrl: URL, state: string): string` ; `verifyCallback({query, baseUrl, state, fetch, useNonce, now}): Promise<{ok: true; steamid: string} | {ok: false; reason: "refused"}>` avec `useNonce(nonce: string): Promise<boolean>` (faux si déjà vu).
- Routes : `GET /api/auth/steam/start` (cookie `__Host-state`, 10 min, redirection vers Steam) ; `GET /api/auth/steam/callback` (compte connu → session et `/` ; inconnu → cookie `__Host-signup`, 10 min, `/?inscription=1` ; désactivé → `/?erreur=compte` ; refus → `/?erreur=connexion`) ; `POST /api/signup` `{code}` (200 et session, ou 400 `{error:"invalid_code"}` ou `{error:"signup_expired"}`) ; `POST /api/logout`.

- [ ] **Step 1: Écrire les tests** (faux point de vérification Steam)
  - `loginUrl` : `openid.ns`, `openid.mode=checkid_setup`, `identifier_select` pour `identity` et `claimed_id`, `return_to = <base>/api/auth/steam/callback?state=…`, `realm = <base>`.
  - réponse valide → SteamID.
  - `test.each` de refus : `mode` ≠ `id_res` ; `op_endpoint` autre ; `return_to` autre hôte, chemin ou état ; état différent du cookie ou cookie absent ; `claimed_id` hors du motif `^https://steamcommunity\.com/openid/id/\d{17}$` ; `identity` ≠ `claimed_id` ; champ signé manquant parmi `op_endpoint, claimed_id, identity, return_to, response_nonce` ; nonce daté de plus de 5 min ; paramètre répété ; réponse de Steam `is_valid:false` ; Steam injoignable.
  - la vérification envoie en POST les paramètres reçus avec `openid.mode=check_authentication`, uniquement vers `STEAM_OPENID`, sans suivre de redirection.
  - « rechargement de l'adresse de retour » : second appel identique → redirection `/?erreur=connexion`, statut 302, une seule ligne `sessions`.
  - compte inconnu : aucune ligne `accounts` avant le code ; bon code → compte, session et un appel à `collectSoon` ; `POST /api/signup` sans cookie → `signup_expired` ; mauvais code → le même cookie permet de réessayer.
  - compte désactivé → pas de session.
  - déconnexion : la session ne vaut plus rien.
  - « 11ᵉ requête en une minute → 429 » sur `start`, `callback` et `signup`.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter. Le nonce est enregistré par insertion unique, après la réponse positive de Steam.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: connexion Steam et inscription sur invitation`.

---

### Task 6: Paramètres du compte

**Files:**
- Create: `server/src/routes/me.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/me.db.test.ts`

**Interfaces:**
- Consumes: `requireAccount`, `encryptSecret`, `deleteAccount`.
- Produces: `GET /api/me` → `{steamid, personaName, country, minDiscount, locale, hasPersonalKey, personalKeyInvalid}` ; `PATCH /api/me` `{country?, minDiscount?, locale?}` ; `PUT /api/me/steam-key` `{key}` (32 caractères hexadécimaux, espaces retirés ; chiffrée avec le contexte `steam-key:<accountId>` ; remet `personal_key_invalid` à faux) ; `DELETE /api/me/steam-key` ; `DELETE /api/me`.

- [ ] **Step 1: Écrire les tests**
  - valeurs par défaut `FR`, 50, `fr` ; `test.each` de refus 400 : pays `GB`, seuil 49, 101, 55.5 ou `"60"`, langue `de`, champ inconnu.
  - changer le seuil ou le pays ne modifie aucune collection existante.
  - « la clé n'est jamais renvoyée ni stockée en clair » : après `PUT`, ni `GET /api/me`, ni la ligne en base, ni le journal ne contiennent la clé ; une clé mal formée → 400 sans la recopier.
  - « deux comptes » : chacun ne lit et ne modifie que le sien.
  - `DELETE /api/me` → compte effacé, cookie retiré.
  - ajouter une clé quand le compte n'a aucune collecte appelle `collectSoon` une fois ; avec une collecte existante, jamais.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter avec les schémas JSON de Fastify, `additionalProperties: false` et sans conversion de type ; les erreurs de validation ne recopient pas les valeurs.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: parametres du compte et cle personnelle`.

---

### Task 7: Semaines et classement

**Files:**
- Create: `server/src/selection/week.ts`, `rank.ts`
- Test: `server/test/week.test.ts`, `rank.test.ts`

**Interfaces:**
- Consumes: `CatalogEntry`, `OwnedGame`, `GameInfo`.
- Produces: `parisDate(now: Date): string` (`AAAA-MM-JJ`) ; `weekStart(day: string): string` (le lundi) ; `lastDue(now: Date): Date` (dernier 5 h de Paris passé) ; `selectGames({catalog, owned, ownedInfos, minDiscount, limit = 50}): CatalogEntry[]`.

**Classement.** Poids d'une étiquette : somme de `ln(1 + minutes)` sur les jeux possédés qui la portent, divisée par le plus grand poids. Affinité d'un candidat : moyenne des poids de ses étiquettes, 0 sans étiquette. Qualité : borne basse de Wilson (z = 1,96) de `reviewPercent / 100` sur `reviewCount` avis, 0 sans avis. Score : `0.6 × affinité + 0.4 × qualité` ; à égalité, remise la plus forte, puis plus petit `appid`.

- [ ] **Step 1: Écrire les tests**
  - semaines : `weekStart("2026-11-30") === "2026-11-30"`, `weekStart("2026-12-06") === "2026-11-30"`, `weekStart("2027-01-01") === "2026-12-28"`.
  - `parisDate(new Date("2026-11-30T23:30:00Z")) === "2026-12-01"`.
  - `lastDue` : `2026-12-01T03:59:00Z` → `2026-11-30T04:00:00Z` ; `2026-12-01T04:00:00Z` → lui-même ; en été `2026-07-01T10:00:00Z` → `2026-07-01T03:00:00Z` ; jours de changement d'heure `2027-03-28T10:00:00Z` → `…03:00:00Z` et `2026-10-25T10:00:00Z` → `…04:00:00Z`.
  - exclus : jeux possédés, `isGame` faux, remise sous le seuil ; 60 candidats → 50.
  - à qualité égale, le jeu qui partage les étiquettes des jeux les plus joués passe devant ; à affinité égale, 95 % sur 5000 avis passe devant 100 % sur 3 avis ; un jeu mal noté reste proposé.
  - bibliothèque vide ou jamais jouée → classement par qualité, sans `NaN`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implémenter ; les dates par `Intl.DateTimeFormat` avec `timeZone: "Europe/Paris"`, sans dépendance.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: semaines de Paris et classement des jeux`.

---

### Task 8: Collecte d'un compte

**Files:**
- Create: `server/src/collect/catalog-cache.ts`, `collect.ts`
- Test: `server/test/catalog-cache.test.ts`, `collect.db.test.ts`

**Interfaces:**
- Consumes: `fetchCatalog`, `resolveLibrary`, `fetchGameInfo`, `fetchOfferStatuses`, `selectGames`, `parisDate`, `weekStart`, `lastDue`, `decryptSecret`.
- Produces: `class CatalogCache { constructor(http, serverKey, now); get(country: "FR" | "US"): Promise<CatalogEntry[]> }` (réutilisé tant que `lastDue` ne change pas ; un échec n'est pas gardé ; deux demandes simultanées partagent un seul appel ; seuil 50) ; `type FailureReason = "steam_unavailable" | "steam_key_rejected" | "steam_format" | "library_inaccessible" | "internal"` ; `collectForAccount(deps: {pool; http; serverKey; encryptionKey; catalog: CatalogCache; now(): Date}, accountId): Promise<{status: "ok"; collectionId: number} | {status: "failed"; reason: FailureReason} | {status: "skipped"}>`.

Déroulement : compte absent ou désactivé → `skipped` ; catalogue du pays ; bibliothèque (`resolveLibrary`, clé personnelle déchiffrée, `personal_key_invalid` mis à jour) ; si `games` est `null`, dernière lecture de `libraries` avec `library_stale`, sinon `library_inaccessible` ; détails des jeux possédés ; sélection ; `is_new` = absent de la collecte réussie précédente (faux à la première) ; états des offres pour les jeux relevés depuis 28 jours, non terminés et absents du catalogue du jour ; écriture de la collecte, de la bibliothèque et des `ended_at` **en une seule transaction**. Un catalogue vide est un échec `steam_format`.

- [ ] **Step 1: Écrire les tests** (Steam simulé)
  - première collecte : au plus 50 jeux, aucun possédé, aucun sous le seuil, aucun `is_new`.
  - deuxième : seuls les jeux absents de la précédente sont `is_new`.
  - « sorti des 50 mais toujours remisé » : pas de `ended_at` ; `"unknown"` : pas de `ended_at` ; `"ended"` : `ended_at` posé sur les lignes de ce compte seulement.
  - `test.each` « Steam échoue au catalogue, à la 2ᵉ page, à la bibliothèque, aux détails ou à la vérification » : `failed` avec la bonne raison, une ligne `collection_failures`, collections, `libraries` et `ended_at` inchangés.
  - bibliothèque devenue inaccessible → collecte réussie, `library_stale`, `library_read_at` ancien ; jamais lue → `library_inaccessible`, aucune collection.
  - bibliothèque vide lisible (`[]`) → collecte réussie, non périmée.
  - clé personnelle refusée → drapeau posé, clé du serveur utilisée ; la collecte des promos n'utilise jamais la clé personnelle.
  - « compte supprimé pendant la collecte » → `skipped` ou échec propre, sans exception.
  - la raison stockée ne contient ni clé ni SteamID.
  - cache : deux comptes du même pays → une seule lecture du catalogue ; après 5 h le lendemain → nouvelle lecture ; après un échec → nouvel essai.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter. Les appels à Steam se font avant d'ouvrir la transaction.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: collecte quotidienne d'un compte`.

---

### Task 9: Planificateur et démarrage

**Files:**
- Create: `server/src/collect/scheduler.ts`, `server/src/main.ts`
- Test: `server/test/scheduler.db.test.ts`

**Interfaces:**
- Consumes: `collectForAccount`, `lastDue`.
- Produces: `dueAccounts(pool, now): Promise<number[]>` ; `class Scheduler { constructor({pool, collect(accountId): Promise<unknown>, now, log}); tick(): Promise<void>; collectSoon(accountId: number): void; start(intervalMs = 60_000): void; stop(): Promise<void> }`.

Un compte est dû s'il est actif, sans collecte réussie depuis `lastDue(now)`, et sans échec depuis moins d'une heure. Les collectes passent une par une. L'inscription (tâche 5) et l'ajout d'une clé (tâche 6) appellent `collectSoon`.

- [ ] **Step 1: Écrire les tests**
  - nouveau compte → dû aussitôt ; collecte réussie après 5 h → plus dû jusqu'au lendemain 5 h.
  - « serveur éteint trois jours » → un seul rattrapage par compte, les jours manqués ne sont pas reconstitués.
  - « redémarrage après la collecte du jour » → rien.
  - après un échec : pas avant une heure, puis oui.
  - compte désactivé → jamais.
  - deux `tick` simultanés, ou `tick` et `collectSoon` → un compte n'est jamais collecté deux fois en même temps.
  - une exception dans une collecte n'arrête ni les suivantes ni le planificateur ; son message journalisé est le nom de l'erreur seulement.
  - `stop` attend la collecte en cours.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter. `main.ts` : `loadConfig` (sur `ConfigError`, message et code 2), `new SteamHttp()`, migration, planificateur, `buildApp`, écoute sur `0.0.0.0:port`, arrêt propre sur `SIGTERM`.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS ; `node src/main.ts` sans variables → code 2 et message nommant la première variable manquante.
- [ ] **Step 5:** Commit `feat: planificateur et demarrage du serveur`.

---

### Task 10: Historique

**Files:**
- Create: `server/src/routes/weeks.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/weeks.db.test.ts`

**Interfaces:**
- Produces: `GET /api/weeks` → `{weeks: [{weekStart, count}], lastSuccessAt, lastFailure: {at, reason} | null, libraryWarning: {readAt} | null}`, semaines récentes d'abord ; `lastFailure` seulement s'il est postérieur au dernier succès. `GET /api/weeks/:weekStart` → `{weekStart, games: [{appid, name, discountPct, finalCents, originalCents, formattedPrice, country, imageUrl, reviewPercent, reviewCount, isNew, endedAt, endsAt, collectedAt, storeUrl}]}`, `storeUrl = https://store.steampowered.com/app/<appid>/`.

- [ ] **Step 1: Écrire les tests**
  - « un jeu une seule fois par semaine, avec son dernier relevé ».
  - ordre : jeux de la dernière collecte de la semaine selon leur rang, puis les autres du plus récent au plus ancien.
  - un changement de pays garde la devise d'origine des anciennes lignes.
  - compte sans collecte → listes vides, sans erreur ; échec après succès → ancienne liste, `lastSuccessAt` et `lastFailure`.
  - « un compte ne voit jamais les données d'un autre », sur les deux routes.
  - date mal formée ou qui n'est pas un lundi → 400 ; semaine sans données → liste vide.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter (`DISTINCT ON (appid)`).
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: historique par semaine`.

---

### Task 11: Notification de test et page d'essai

**Files:**
- Create: `server/src/push/endpoints.ts`, `server/src/routes/push.ts`, `server/public/index.html`, `app.js`, `sw.js`, `manifest.webmanifest`
- Modify: `server/src/push/send.ts`, `server/src/app.ts`, `main.ts`
- Test: `server/test/endpoints.test.ts`, `send.test.ts`, `push.db.test.ts`

**Interfaces:**
- Produces: `isAllowedPushEndpoint(url: string): boolean` : `https:`, sans identifiants, port par défaut, hôte égal à `fcm.googleapis.com` ou `updates.push.services.mozilla.com`, ou terminé par `.push.apple.com` ou `.notify.windows.com`. `webPushSender(vapid, send?): PushSender` (`send` = `sendNotification` de `web-push`, injectable ; délai de 10 s, TTL 86 400 ; 404 et 410 → `"gone"`).
- Routes : `GET /api/push/public-key` ; `PUT /api/push/subscription` `{endpoint, keys: {p256dh, auth}}` ; `DELETE /api/push/subscription` `{endpoint}` ; `POST /api/push/test` `{endpoint}` → `{result}` ; `"gone"` supprime l'abonnement ; 5 essais par minute.

- [ ] **Step 1: Écrire les tests**
  - liste autorisée : un exemple admis par service ; refusés : `http:`, `localhost`, adresse IP, `fcm.googleapis.com.autre.test`, `autrepush.apple.com`, `utilisateur@fcm.googleapis.com`, port 8443.
  - envoi : succès, 410, 404, 500 et exception → `sent`, `gone`, `gone`, `failed`, `failed`.
  - abonnement hors liste → 400, rien en base ; réabonnement du même `endpoint` par un autre compte → il change de compte ; tester l'abonnement d'un autre compte → 404.
  - « la déconnexion met fin aux alertes » : après `logout`, plus de ligne d'abonnement.
  - la page `/` répond 200 avec une politique `Content-Security-Policy: default-src 'self'`.
- [ ] **Step 2:** `npm run test:all` → FAIL.
- [ ] **Step 3:** Implémenter. Page d'essai en français, sans bibliothèque ni script en ligne : se connecter avec Steam, saisir le code, voir le compte et la liste de la semaine, activer les notifications sur appui d'un bouton, envoyer un test, se déconnecter. Elle détecte les capacités (`serviceWorker`, `PushManager`, `Notification`) et explique ce qui manque ; le texte reçu de Steam est inséré par `textContent`.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS. Puis, dans Chromium avec Playwright si disponible, ouvrir la page d'essai en local : aucune erreur dans la console, bouton de connexion visible ; sinon, le dire.
- [ ] **Step 5:** Commit `feat: notification de test et page d'essai`.

---

### Task 12: Déploiement avec Docker Compose

**Files:**
- Create: `deploy/Caddyfile`, `.env.example`, `docs/serveur.md`
- Modify: `Dockerfile`, `compose.yaml`, `.dockerignore`, `CLAUDE.md`
- Test: `server/test/deploy.test.ts`

**Interfaces:**
- Consumes: `main.ts`, `admin.ts`.
- Produces: `docker compose up -d --build` démarre `db`, `server` et `caddy`.

- Dockerfile : cible `server` (dépendances de production seules, utilisateur `node`, `node src/main.ts`) et cible `test` (l'actuelle).
- `db` : `postgres:18`, volume `pgdata:/var/lib/postgresql`, `healthcheck`, aucun port publié. `server` : attend la base saine, aucun port publié, `restart: unless-stopped`, `cap_drop: [ALL]`, `no-new-privileges`. `caddy` : ports 80 et 443, volumes persistants, `{$SITE_ADDRESS}` puis `reverse_proxy server:3000`.
- Variables lues depuis `.env` ; `.env.example` n'a que des noms et des valeurs vides (`SITE_ADDRESS`, `BASE_URL`, `STEAM_SERVER_KEY`, et les quatre produites par `secrets`).

- [ ] **Step 1: Écrire les tests** : « seul caddy publie des ports » ; « `.env.example` ne contient aucune valeur secrète » ; « `.env` est ignoré par Git et par Docker » ; « chaque variable obligatoire de `loadConfig` figure dans `.env.example` ou dans `compose.yaml` ».
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implémenter et écrire `docs/serveur.md` en français : nom de domaine et enregistrement DNS ; vérifier que les ports 80 et 443 sont libres ; créer `.env` (`umask 077`, puis `docker compose run --rm --no-deps -T server node src/admin.ts secrets >> .env`, puis compléter les autres lignes avec un éditeur) ; sauvegarder `ENCRYPTION_KEY` (la perdre rend les clés personnelles illisibles) ; tests, démarrage, journaux, code d'invitation, mise à jour, arrêt.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → PASS ; `docker compose config --quiet` → code 0.
- [ ] **Step 5:** Commit `feat: deploiement avec Docker Compose et Caddy`.
- [ ] **Step 6 (lancé par l'utilisateur, après la revue finale):** sur le VPS, `docker compose run --rm tests`, puis `docker compose up -d --build`. Vérifier : HTTPS valide ; connexion Steam ; inscription avec code ; première collecte et sa durée ; images affichées ; notification de test sur Android, Windows et Omarchy, y compris page fermée (navigateur en marche sur PC) ; après `docker compose restart`, données présentes et pas de seconde collecte. Noter les résultats dans `docs/serveur.md` et `CLAUDE.md`, puis commit `docs: essais du serveur en HTTPS`.
