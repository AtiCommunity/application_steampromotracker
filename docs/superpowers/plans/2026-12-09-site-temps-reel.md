# Site vivant : plan d'exécution

> **Pour l'exécutant :** utiliser `superpowers:executing-plans` (exécution directe, choix du projet). Les étapes se cochent. Tests d'abord.

**But :** étiquettes de promo justes à l'heure près dans une page ouverte, bandeau « Nouvelles promos · Actualiser » après une collecte, remise à jour silencieuse au retour sur l'onglet, synchronisation ♥ / masqués / réglages entre appareils, bande « le prix a changé » dans la fiche ouverte.

**Architecture :** une horloge unique dans le site (réveillée aux seules échéances utiles) ; un `EventHub` en mémoire côté serveur, exposé par un flux SSE `GET /api/events` ; le site relit les listes sur clic ou au retour au premier plan.

**Pile :** Fastify (flux écrit sur `reply.raw`), React, `EventSource` natif, Vitest, Playwright.

**Conception :** `docs/superpowers/specs/2026-12-09-site-temps-reel-design.md` (fait foi ; Antoine a donné son « go »).

## Contraintes générales

- Collecte toujours toutes les 5 h : ne pas la modifier.
- Aucun script ni style en ligne ; `connect-src 'self'` couvre le flux ; `sw.js` n'intercepte pas `/api/`.
- Tout texte visible dans `web/src/i18n/` (fr et en, mêmes clés).
- Le flux ne porte aucune donnée personnelle (juste un signal) ; limite de débit par connexion et par IP.
- Rien ne bouge sous les yeux : jamais de relecture automatique pendant que l'onglet est visible et utilisé, sauf au retour au premier plan ou à la reconnexion.
- Détecter la capacité (`typeof EventSource`), jamais le navigateur.
- Les commandes qui appellent Steam ne sont jamais lancées. Tests serveur : `npm run test:all` (exige `TEST_DATABASE_URL`) ; web : `npm test`.

## Points de vigilance (Review Focus)

1. Appareil dont l'horloge est décalée de plusieurs minutes : « Terminée » ne doit pas apparaître trop tôt (décalage serveur appliqué).
2. Jeu qui passe « Terminée » pendant qu'on le regarde : il reste à sa place, grisé ; la fiche ouverte ne se ferme pas.
3. Flux coupé (réseau, redémarrage du serveur) : reconnexion automatique sans doublon de bandeau ; plusieurs signaux de suite donnent un seul bandeau.
4. Onglet en arrière-plan pendant des heures : à son retour, une seule relecture silencieuse, pas une rafale.
5. Session expirée pendant que le flux est ouvert, et visiteur sans compte : le visiteur reçoit les signaux de catalogue seulement ; aucune fuite de signal d'un autre compte (tâches 2 et 5).
6. Deux appareils qui modifient le même ♥ en même temps, et le flux d'origine qui ne doit pas recevoir son propre écho (tâches 5 et 6).

---

### Tâche 1 : `EventHub` (serveur)

**Fichiers :** créer `server/src/events/hub.ts` ; test `server/test/events-hub.test.ts`.

**Interfaces :**
- Produit : `type LiveEvent = { type: "collected" }` ; `class EventHub { subscribe(listener: (e: LiveEvent) => void, accountId: number | null): () => void; publish(event: LiveEvent, accountId?: number | null): void; get size(): number; closeAll(): void }`. `publish` sans `accountId` (ou `null`) atteint tous les abonnés ; avec un `accountId`, seulement les abonnés de ce compte. Un abonné visiteur (`accountId` `null`) ne reçoit que les publications globales.

- [ ] **Étape 1 : tests** : `un signal global atteint tous les abonnés`, `un signal de compte n'atteint que ce compte`, `un visiteur ne reçoit pas les signaux de compte`, `se désabonner arrête la livraison et fait baisser size`, `un abonné qui lève une erreur ne bloque pas les autres`, `closeAll vide la liste`.
- [ ] **Étape 2 :** lancer `npx vitest run server/test/events-hub.test.ts` (voir la commande de `package.json`) : échec attendu (module absent).
- [ ] **Étape 3 :** implémenter `EventHub` (un `Set` d'abonnés `{listener, accountId}`, `try/catch` autour de chaque livraison).
- [ ] **Étape 4 :** relancer : tout passe.
- [ ] **Étape 5 :** commit `feat(serveur): diffuseur d'événements en mémoire`.

### Tâche 2 : route `GET /api/events` et signaux de collecte (serveur)

**Fichiers :** créer `server/src/routes/events.ts` ; modifier `server/src/app.ts` (`Deps.events: EventHub`, enregistrement de la route), `server/src/collect/scheduler.ts` (`SchedulerOptions.onCollected?(accountId: number | null): void`, appelé après une collecte de compte sans exception, avec son id), `server/src/main.ts` (créer l'`EventHub`, le passer à `buildApp` ; `onCollected` → `events.publish({type:"collected"}, id)` ; dans `catalogs`, quand `run.id !== before?.id` → `events.publish({type:"collected"})` ; `events.closeAll()` dans `shutdown` avant `app.close()`) ; `server/test/helpers/app.ts` (un `EventHub` par défaut dans `testApp`) ; tests `server/test/events.db.test.ts`, `server/test/scheduler.db.test.ts` (ajout).

**Interfaces :**
- Consomme : `EventHub` (tâche 1) ; `readSession` (`security/sessions.ts`).
- Produit : flux `text/event-stream`. Premier message : `event: hello` + `data: {"serverTime":"<ISO>"}`. Ensuite `event: collected` + `data: {}`. Commentaire `: ping` toutes les 25 s. Session facultative : un cookie valide donne un abonné de compte, sinon un visiteur (jamais de 401). Limite de débit `config.rateLimit`-style comme `routes/public.ts` (une ouverture par adresse et par minute plafonnée à 20) ; au plus 5 flux simultanés par compte (le plus ancien est fermé au 6e).

- [ ] **Étape 1 : tests** (`app.inject` ne supporte pas les flux longs : démarrer `app.listen({port:0})` et lire avec `fetch`) : `le flux envoie hello avec serverTime puis un collected publié pour ce compte`, `un visiteur reçoit un collected global mais pas celui d'un compte`, `un signal d'un autre compte n'arrive pas`, `Content-Type text/event-stream et Cache-Control no-cache`, `la fermeture du client désabonne (hub.size revient à 0)`, `le 6e flux d'un compte ferme le plus ancien` ; dans le test du scheduler : `onCollected reçoit l'id après une collecte réussie et pas après un échec`.
- [ ] **Étape 2 :** lancer les deux fichiers : échecs attendus.
- [ ] **Étape 3 :** implémenter la route (`reply.hijack()`, en-têtes `Content-Type`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, `Connection: keep-alive`, minuterie de ping nettoyée à la fermeture) et brancher `Scheduler` / `main.ts`.
- [ ] **Étape 4 :** relancer les tests, puis `npm run typecheck` : tout passe.
- [ ] **Étape 5 :** commit `feat(serveur): flux d'événements et signal de fin de collecte`.

### Tâche 3 : horloge du site et badges à l'heure (web)

**Fichiers :** créer `web/src/data/useNow.tsx` ; modifier `web/src/components/StateBadge.tsx`, `GameTile.tsx`, `GameRow.tsx`, `GameDetails.tsx` (lire `now` du contexte), `web/src/App.tsx` (envelopper dans `NowProvider`), `web/src/styles/app.css` (jeu terminé grisé : classe `tile-ended`, mêmes variables que `.badge-ended`, respecte `prefers-reduced-motion`), `web/src/i18n/fr.ts` et `en.ts` (`game.endsIn` : « {n} min » / « {n} min »… clé avec paramètre selon le mécanisme existant de `t`) ; tests `web/test/clock.test.tsx`, `web/test/state-badge.test.tsx`.

**Interfaces :**
- Produit : `nextDeadline(games: readonly Pick<Game, "endsAt" | "endedAt">[], now: number): number | null` (la plus proche échéance future parmi : `fin − 72 h`, `fin − 24 h`, `fin − 1 h` puis chaque minute de la dernière heure, `fin`) ; `<NowProvider deps offset>` et `useNow(games?): number` (se réveille à `nextDeadline` via `setTimeout` borné à 2³¹−1 ms, retourne `Date.now() + offset`) ; `setServerOffset(ms: number)`.
- `isEnded(game, now): boolean` = `endedAt` posé **ou** `endsAt` ≤ now. `stateOf` : `ended` si `isEnded` (Terminée) ; `lastDay`, `endingSoon`, `new` inchangés. Compte à rebours : `countdownMinutes(game, now): number | null` (1 à 59 dans la dernière heure, sinon `null`) ; le badge « Dernier jour » affiche « {n} min » quand il y en a un.

- [ ] **Étape 1 : tests** (faux temps `vi.useFakeTimers`) : `nextDeadline` (cas : aucun jeu → null ; trois seuils ; dernière heure → minute suivante ; jeux déjà terminés ignorés) ; `stateOf` rend `ended` quand `endsAt` est passé sans `endedAt` ; `useNow` fait passer une carte de « Dernier jour » à « Terminée » à l'instant `endsAt` sans autre rendu ; décalage d'horloge : avec `offset = −600000` (appareil en avance de 10 min) le badge n'apparaît pas trop tôt ; la fiche ouverte reste ouverte (même `selected`).
- [ ] **Étape 2 :** `npm test -w @soldes/web -- --configLoader runner clock state-badge` : échecs attendus.
- [ ] **Étape 3 :** implémenter ; remplacer le `now = Date.now()` par défaut de `StateBadge` par le contexte ; poser `tile-ended` sur la carte et la ligne quand `isEnded`.
- [ ] **Étape 4 :** relancer ces tests puis `npm test` et `npm run typecheck` : tout passe.
- [ ] **Étape 5 :** commit `feat(web): étiquettes de promo à l'heure près, jeu terminé grisé`.

### Tâche 4 : signal, bandeau et remise à jour (web)

**Fichiers :** créer `web/src/data/useLive.ts`, `web/src/components/LiveBanner.tsx` ; modifier `web/src/views/Week.tsx` (brancher), `web/src/App.tsx` (passer `serverOffset`), `web/src/styles/app.css` (`.live-banner` : barre fixe sous la barre du haut, discrète, sans décaler le contenu, animation coupée avec `prefers-reduced-motion`), `web/src/i18n/fr.ts` / `en.ts` (`live.newDeals` « Nouvelles promos » / « New deals », `live.refresh` « Actualiser » / « Refresh », `live.dismiss` « Fermer » / « Dismiss ») ; tests `web/test/live.test.tsx`.

**Interfaces :**
- Consomme : `setServerOffset` (tâche 3) ; `useWeek().reload`, `useList().refetch`.
- Produit : `useLive({ enabled: boolean, onStale(): void, source?: (url: string) => EventSourceLike }): { stale: boolean; dismiss(): void; clear(): void }`. `enabled` faux hors connexion et page masquée. `hello` → `setServerOffset(Date.parse(serverTime) − Date.now())`. `collected` → `stale = true` (idempotent : plusieurs signaux = un bandeau). Repli : sans `EventSource`, `stale` reste faux et seule la relecture au retour sur l'onglet existante agit. `visibilitychange` vers visible ou `online` : si `stale` ou si le flux s'est coupé depuis, appeler `onStale()` une seule fois (relecture silencieuse), puis `clear()`. Fermer le bandeau (`dismiss`) le masque jusqu'au prochain signal.
- `<LiveBanner t stale onRefresh onDismiss>` : `role="status"`, bouton « Actualiser », bouton fermer ; ne prend pas le focus.

- [ ] **Étape 1 : tests** (faux `EventSource`) : `collected` affiche le bandeau ; trois `collected` n'en font qu'un ; clic sur Actualiser appelle `reloadWeek` et `refetch` une fois puis masque le bandeau ; le défilement (`scrollY`) et la page de liste sont conservés ; retour au premier plan avec `stale` déclenche une seule relecture ; retour au premier plan sans signal manqué ne relit pas ; `error` du flux : une reconnexion (le `EventSource` natif rouvre) et relecture silencieuse au retour ; `EventSource` absent : pas de bandeau, pas d'erreur ; `enabled=false` (hors connexion) n'ouvre rien ; fermeture du bandeau puis nouveau `collected` le réaffiche.
- [ ] **Étape 2 :** lancer `live` : échecs attendus.
- [ ] **Étape 3 :** implémenter `useLive`, `LiveBanner`, brancher dans `Week.tsx` (la relecture est `reloadWeek()` et `fetched.refetch()`, sans remettre l'état à zéro).
- [ ] **Étape 4 :** `npm test`, `npm run typecheck`, `npm run build -w @soldes/web` (politique de contenu) : tout passe.
- [ ] **Étape 5 :** commit `feat(web): bandeau « Nouvelles promos » et remise à jour au retour sur l'onglet`.

### Tâche 5 : synchronisation entre appareils (serveur)

**Fichiers :** modifier `server/src/events/hub.ts` (`LiveEvent` devient `{type:"collected"} | {type:"account"; scope:"marks"|"profile"|"interests"}` ; `subscribe(listener, accountId, originId?: string)` ; `publish(event, accountId?, exceptOrigin?: string)`), `server/src/routes/events.ts` (lire `?id=` : 8 à 64 caractères `[A-Za-z0-9_-]`, sinon ignoré), `routes/me.ts` (`PATCH`), `routes/marks.ts` (`PUT`, `DELETE`), la route des envies du moment (la trouver : `grep -rn "account_tag_choices" server/src`) ; le client envoie l'identifiant dans l'en-tête `X-Live-Id` (même valeur) pour que le serveur sache quel flux exclure ; tests `server/test/events-sync.db.test.ts`.

**Interfaces :** produit `request.headers["x-live-id"]` lu par chaque route d'écriture, qui appelle `deps.events.publish({type:"account", scope}, accountId, liveId)`. Un `account` n'atteint jamais un autre compte ni un visiteur.

- [ ] **Étape 1 : tests** : `un ♥ sur un flux n'est pas renvoyé à ce flux mais arrive aux autres flux du compte` ; `un PATCH /api/me publie scope profile` ; `une marque d'un compte n'arrive pas à un autre compte ni à un visiteur` ; `X-Live-Id invalide est ignoré (le signal part à tous les flux du compte)`.
- [ ] **Étape 2 :** lancer le fichier : échecs attendus.
- [ ] **Étape 3 :** implémenter ; ne publier qu'après la réussite de l'écriture.
- [ ] **Étape 4 :** relancer, `npm run typecheck` : tout passe.
- [ ] **Étape 5 :** commit `feat(serveur): signaler aux autres appareils les changements du compte`.

### Tâche 6 : synchronisation entre appareils (web)

**Fichiers :** modifier `web/src/data/useLive.ts` (identifiant `crypto.randomUUID()` en mémoire, jamais gardé ; ajouter `account` : `{ onAccount(scope): void }`), `web/src/api/client.ts` (en-tête `X-Live-Id` sur les écritures), `web/src/data/marks.tsx` (`applyRemote()` : vider `overrides` et relire `GET /api/marks` sans toucher au défilement), `web/src/views/Week.tsx` et `App.tsx` (relire `GET /api/me` pour `profile`/`interests`, via `onProfile`), `web/src/i18n/fr.ts` / `en.ts` (`live.otherDevice` « Modifié sur un autre appareil » / « Changed on another device ») ; tests `web/test/live-sync.test.tsx`.

- [ ] **Étape 1 : tests** : `scope marks met à jour ♥ et masqués sur place, sans bandeau de liste` ; `scope profile relit le profil et affiche le bandeau « Modifié sur un autre appareil »` ; `l'identifiant n'est écrit ni dans le stockage ni dans l'adresse de la page` ; `sans EventSource, aucune erreur`.
- [ ] **Étape 2 :** lancer `live-sync` : échecs attendus.
- [ ] **Étape 3 :** implémenter.
- [ ] **Étape 4 :** `npm test`, `npm run typecheck`, `npm run build -w @soldes/web` : tout passe.
- [ ] **Étape 5 :** commit `feat(web): ♥, masqués et réglages synchronisés entre appareils`.

### Tâche 7 : bande « le prix a changé » dans la fiche

**Fichiers :** modifier `server/src/routes/weeks.ts` (`GET /api/weeks/:weekStart/game/:appid` via `listCatalog` filtré sur l'`appid`, mêmes règles, 404 si absent), `server/src/routes/public.ts` (`GET /api/public/game/:appid`), `server/src/api.ts` (aucun nouveau type : réponse `Game`), `web/src/data/useOpenGame.ts` (créer), `web/src/components/GameDetails.tsx` (bande `role="status"`), `web/src/styles/app.css`, `i18n` (`game.priceChanged` « Le prix a changé : {price} ({discount}) » / « Price changed: … », `game.update` « Mettre à jour » / « Update », `game.noLongerListed` « Cette promo n'est plus listée » / « This deal is no longer listed ») ; tests `server/test/game-one.db.test.ts`, `web/test/open-game.test.tsx`.

**Interfaces :** `useOpenGame(game: Game | null, signal: number, deps): { fresh: Game | null; gone: boolean; apply(): Game | null }` (`signal` = compteur de signaux `collected` ; à chaque incrément, une requête ; `fresh` n'est posé que si prix, remise, `endsAt` ou `endedAt` diffèrent). Un clic sur « Mettre à jour » remplace le jeu affiché ; sans clic, rien ne change.

- [ ] **Étape 1 : tests** : serveur : `renvoie le jeu avec les règles de lecture du compte (adulte masqué compris)`, `404 quand le jeu n'est plus listé`, `visiteur : même chose sans compte` ; web : `un signal avec prix inchangé n'affiche rien`, `un prix différent affiche la bande avec le nouveau prix et la fiche reste ouverte et inchangée`, `Mettre à jour remplace le prix affiché`, `404 affiche « n'est plus listée »`, `un seul signal = une seule requête`.
- [ ] **Étape 2 :** lancer ces fichiers : échecs attendus.
- [ ] **Étape 3 :** implémenter.
- [ ] **Étape 4 :** relancer, `npm run typecheck`, `npm test`, build : tout passe.
- [ ] **Étape 5 :** commit `feat: bande « le prix a changé » dans la fiche ouverte`.

### Tâche 8 : essai de bout en bout, docs et PR

**Fichiers :** `web/e2e/fake-server.ts` (route `/api/events` pilotable), `web/e2e/app.spec.ts` (nouveau scénario), `deploy/Caddyfile` (`reverse_proxy server:3000` avec `flush_interval -1`), `docs/serveur.md` (flux, Caddy, essai sur le serveur de test, vérifications restantes), `CLAUDE.md` (ligne « État »), `docs/ci.md` si besoin, `server/test/deploy.test.ts` (le test du Caddyfile existant, vérifier `flush_interval`).

- [ ] **Étape 1 : test e2e** : `un signal affiche le bandeau sans faire bouger la liste, Actualiser relit sans saut de défilement`, `un jeu dont la fin passe devient Terminée sans rechargement` (horloge simulée Playwright `page.clock`), `un ♥ fait dans une page apparaît dans une seconde page du même compte` et `la fiche ouverte montre la bande quand le prix change`.
- [ ] **Étape 2 :** lancer `E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=… npm run e2e -w @soldes/web` : échec, puis réussite après la fake-server ; balayage `responsive.spec.ts` toujours vert (le bandeau ne cause aucun débordement de 320 à 1920 px).
- [ ] **Étape 3 :** mettre à jour le Caddyfile, `docs/serveur.md` et `CLAUDE.md` ; `npm run test:all`, `npm run typecheck`.
- [ ] **Étape 4 :** commit `docs: flux d'événements, Caddy et essais restants`, pousser, passer la PR #81 de brouillon à « prête » (règle du projet : brouillon pendant les retouches), vérifier les contrôles. Ni fusion ni étiquette.

## Vérifié et non vérifié

À écrire dans la PR : essayé avec Chromium seulement ; restent le flux derrière Caddy et Tailscale, Firefox, WebKit, vrais appareils, Docker.
