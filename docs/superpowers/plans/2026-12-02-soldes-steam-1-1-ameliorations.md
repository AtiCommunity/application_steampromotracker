# Cinq améliorations, livrées dans la 1.0 — plan 7

> **Pour les exécutants :** sous-compétence requise : `superpowers:subagent-driven-development` (recommandé) ou `superpowers:executing-plans`. Les étapes se cochent avec `- [ ]`.

**Objectif :** ajouter à la 1.0 (décision de l'utilisateur, 2026-12-02 : tout va dans la 1.0 pour l'instant) (1) des alertes automatiques, (2) une catégorie « Mes envies » (liste de souhaits Steam), (3) le suivi et le masquage de jeux, (4) l'historique de prix d'un jeu, (5) des filtres par étiquette et par prix maximum.

**Architecture :** tout reste dans les couches existantes. Les filtres (5) sont de nouveaux paramètres de `GET /api/weeks/:semaine/games`. Suivre et masquer (3) sont une table `game_marks` lue par les listes. L'historique (4) se lit dans `catalog_games`, qui garde déjà un prix par semaine. La liste de souhaits (2) est lue par `server/src/steam/` pendant le classement du compte, comme la bibliothèque. Les alertes (1) naissent à la fin du classement d'un compte (table `alerts`) et partent en **un seul résumé par jour**, à l'heure choisie, par le `Scheduler` et `PushSender` existants.

**Pile :** inchangée (Node 26, TypeScript, Fastify, PostgreSQL 16, React 19, Vitest, Playwright).

**Conception :** pas de document séparé : la demande est « un plan qui reprend les 5 idées » (message du 2026-12-02), l'utilisateur n'a pas été interrogé sur les détails. Les décisions prises à sa place sont les lignes `Ruling` ci-dessous ; à relire.

## Livraison

- **Décision de l'utilisateur (2026-12-02 13 h 14) : toutes les modifications vont dans la 1.0 pour l'instant.** Le travail continue sur `feat/pour-vous-gouts`, dans la Pull Request #2 « 1.0 » (ni fusion, ni étiquette, ni suppression de branche sans sa demande). Pas de branche `feat/1-1-ameliorations`, pas de Pull Request « 1.1 ».
- Ordre : A (tâches 1-2) → B (3-4) → C (5-6) → D (7-8) → E (9-11) → 12. E dépend de B et D.

## Contraintes globales

- Aucune clé d'API, mot de passe ou identifiant d'accès dans un fichier versionné, une fixture, un journal, un message d'erreur ou la conversation. Les essais n'appellent jamais Steam ni un vrai service de notification. Les commandes qui appellent Steam sont lancées par l'utilisateur.
- Seul `server/src/steam/` définit des appels à l'API de données Steam. Toute requête portant sur un compte est filtrée par l'identifiant du compte connecté.
- Tout texte visible passe par `web/src/i18n/fr.ts` et `en.ts` (mêmes clés ; `i18n.test.ts` le vérifie). Le texte des notifications est construit par le serveur dans la langue du compte (`push/message.ts`).
- CSP, `deploy/Caddyfile` et service worker inchangés. Aucun rafraîchissement automatique de page.
- **Migration** : la 1.0 n'est pas publiée, donc **pas de fichier de migration** : les tables et colonnes nouvelles (`game_marks`, `wishlists`, `alerts`, colonnes de `accounts` et `collections`) sont ajoutées à `server/src/db/migrations/001_init.sql`. Une base de production d'un schéma antérieur se recrée (`docs/serveur.md`, « Passer à la version 1.0 »). Si l'utilisateur demande une migration pour garder les comptes, elle s'écrit à part.
- Commits : Conventional Commits en français, terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` et `Claude-Session: https://claude.ai/code/session_013Kh1ngFZa4VvRDcAW8fhUz`.
- Après chaque tâche : `sh .superpowers/run.sh` rend 0 (PostgreSQL de test lancé par `sh /tmp/pg.sh` d'abord). À la fin de chaque branche lettrée : `/tmp/e2e.sh` (51 tests plus les nouveaux) et `/tmp/image.sh`.
- Documents à tenir à jour à la tâche 12 : `README.md`, `CHANGELOG.md`, `CLAUDE.md` (section « État »), `docs/serveur.md` (section « Passer à la version 1.0 » : base recréée ; liste de contrôle).

## À vérifier en relisant (Review Focus)

1. **Liste de souhaits privée, vide ou format inconnu** : aucun échec de collecte ni 500 ; « Mes envies » est vide et dit pourquoi (tâche 7-8).
2. **Alertes en double** : deux classements le même jour, ou un redémarrage du serveur au milieu d'un envoi, n'envoient jamais deux fois le même jeu pour la même semaine (tâches 9-10).
3. **Aucun appareil abonné, ou abonnement expiré (`gone`)** : pas d'erreur, l'abonnement mort est supprimé, les alertes non envoyées de plus de 7 jours sont jetées (tâche 10).
4. **Jeu masqué** : absent de toutes les catégories, de la recherche, de l'alphabet et des alertes ; un autre compte le voit toujours (tâches 3-4, 9).
5. **Filtres** : étiquette inconnue, plus de 3 étiquettes, prix négatif ou non entier, prix à zéro (jeux gratuits) donnent 400 ou un résultat juste, jamais une erreur serveur (tâche 1).

---

# Branche `feat/pour-vous-gouts` (Pull Request #2)

## A. Filtres par étiquette et par prix maximum

### Tâche 1 : le serveur filtre par étiquettes et par prix

**Fichiers :** modifier `server/src/routes/weeks.ts`, `server/src/api.ts` ; tests `server/test/weeks.db.test.ts`.

**Interfaces :**
- Produit : `GET /api/weeks/:semaine/games` accepte `tags` (1 à 3 identifiants séparés par des virgules, **toutes** requises) et `maxPrice` (entier ≥ 1, en centimes du pays). Nouvelle route `GET /api/weeks/:semaine/tags` → `TagsResponse { tags: { id: number; name: string; count: number }[] }` : les 40 étiquettes les plus présentes parmi les jeux en promo de la semaine, noms dans la langue du compte, `count` calculé après la remise minimale du compte.

- [ ] **Étape 1 : écrire les tests** (rouges) : `tags=a` renvoie 400 ; `tags` avec 4 identifiants → 400 ; `maxPrice=0`, `-5`, `1.5`, `abc` → 400 ; `tags=<id>` ne garde que les jeux portant l'étiquette, `tags=<id1>,<id2>` ceux qui portent les deux ; `maxPrice=500` garde `final_cents <= 500` ; le `total` suit le filtre ; la route `/tags` rend les étiquettes triées par `count` décroissant puis par nom, au plus 40, et respecte la remise minimale.
- [ ] **Étape 2 : lancer** `npm run test:all -w @soldes/server -- test/weeks.db.test.ts` ; attendu : les nouveaux tests échouent.
- [ ] **Étape 3 : implémenter** `tagsClause(ids: number[]): string` (`i.tag_ids @> ARRAY[...]::int[]`, identifiants entiers validés, jamais concaténés bruts) et `priceClause`, branchés dans `listGames` et dans la route `/games` ; la route `/tags` (`unnest(i.tag_ids)` groupé, jointure `loadTagNames`).
- [ ] **Étape 4 : relancer** : tout vert. **Étape 5 : commit** `feat: filtres par étiquettes et par prix maximum côté serveur`.

### Tâche 2 : la barre de filtres propose étiquettes et prix maximum

**Fichiers :** créer `web/src/components/TagFilter.tsx`, `web/src/components/PriceFilter.tsx` ; modifier `web/src/data/useList.ts` (`ListQuery` gagne `tags: number[]` et `maxPrice: number | null`, envoyés seulement s'ils sont posés ; **non** enregistrés hors connexion, comme `letter`), `web/src/views/week/ListView.tsx`, `web/src/data/useWeekTags.ts` (nouveau), `web/src/i18n/fr.ts` et `en.ts` ; tests `web/test/list.test.tsx`, `web/test/tagfilter.test.tsx`, e2e `app.spec.ts`.

**Interfaces :**
- `TagFilter({ tags, selected, disabled, t, onChange(ids: number[]) })` : bouton « Étiquettes (n) » ouvrant une liste de cases à cocher (40 entrées, `aria-pressed`), 3 au plus (les autres cases se désactivent).
- `PriceFilter({ value, currency, disabled, t, onChange(cents: number | null) })` : champ numérique en unité monétaire entière, converti en centimes ; vide = pas de filtre.

- [ ] **Étape 1 : tests rouges** : cocher une étiquette ajoute `tags=<id>` à la requête et repart de la page 1 ; une 4e case est désactivée ; saisir `10` envoie `maxPrice=1000` ; effacer retire le paramètre ; changer d'onglet remet les deux à zéro ; hors connexion les deux sont désactivés.
- [ ] **Étape 2-4 : implémenter** les deux composants, le crochet, les clés i18n ; passer les tests ; ajouter le scénario e2e (cocher « Action » réduit « Jeux : N » ; prix maximum 5 réduit encore ; « Tous » les retire). Vérifier aucun défilement horizontal à 390 px.
- [ ] **Étape 5 : commit** `feat: filtres par étiquette et prix maximum dans la barre de la liste`.

## B. Suivre et masquer des jeux

### Tâche 3 : le serveur enregistre un suivi ou un masquage, et les listes en tiennent compte

**Fichiers :** modifier `server/src/db/migrations/001_init.sql`, `server/src/routes/marks.ts` ; modifier `server/src/app.ts` (enregistrer la route), `server/src/routes/weeks.ts`, `server/src/api.ts` ; tests `server/test/marks.db.test.ts`, `weeks.db.test.ts`.

**Interfaces :**
- Table `game_marks (account_id bigint REFERENCES accounts ON DELETE CASCADE, appid int, mark text CHECK (mark IN ('follow','hide')), name text NOT NULL, created_at timestamptz NOT NULL, PRIMARY KEY (account_id, appid))`.
- `PUT /api/games/:appid/mark` corps `{ mark: "follow" | "hide" }` → 204, remplace une marque existante ; 404 si l'`appid` est inconnu du catalogue du pays du compte ; `DELETE /api/games/:appid/mark` → 204 (idempotent) ; `GET /api/marks` → `MarksResponse { follow: Mark[]; hide: Mark[] }` avec `Mark { appid: number; name: string }`. Limite : 500 marques par compte (409 au-delà).
- `Game` gagne `followed: boolean`. `ListCategory` gagne `"followed"` : jeux suivis **en promo** de la semaine, ordre `cg.discount_pct DESC, cg.search_name, cg.appid` ; `LEADS` inchangé (pas d'accueil).
- **Ruling (portée)** : « masquer » retire le jeu de toutes les listes et alertes ; « Pour vous » n'apprend **pas** des suivis ni des masquages (hors périmètre : ce serait changer le classement des goûts). Coût si faux : l'utilisateur attendait un apprentissage ; à reprendre en 1.2.

- [ ] **Étape 1 : tests rouges** : PUT puis `/games` marque `followed: true` ; un jeu masqué disparaît de chaque catégorie, de la recherche, du `total` et de l'alphabet, **pour ce compte seulement** ; PUT inconnu → 404 ; corps invalide → 400 ; 501e marque → 409 ; DELETE répété → 204 ; un compte ne lit jamais les marques d'un autre ; supprimer le compte supprime ses marques ; `followed` ne rend que les suivis en promo.
- [ ] **Étape 2-4 : implémenter** les tables dans `001_init.sql`, la route, `NOT EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = a.id AND m.appid = cg.appid AND m.mark = 'hide')` dans le filtre commun, la colonne `followed`, la règle `followed` dans `RULES`/`CATEGORIES`.
- [ ] **Étape 5 : commit** `feat: suivre ou masquer un jeu, catégorie « Suivis » (serveur)`.

### Tâche 4 : suivre ou masquer depuis l'écran

**Fichiers :** modifier `web/src/components/GameRow.tsx`, `GameDetails.tsx`, `web/src/components/CategoryTabs.tsx`, `web/src/data/categories.ts`, `web/src/views/settings/` (nouveau `Marks.tsx`, section « Jeux masqués » avec « Réafficher »), `web/src/api/` si besoin, i18n ; tests `web/test/marks.test.tsx`, e2e.

**Interfaces :** `useMark(appid)` → `{ mark(kind: "follow" | "hide"): Promise<void>; unmark(): Promise<void>; busy: boolean }` ; un bouton « Suivre » (cœur, `aria-pressed`) et un bouton « Masquer » sur la ligne et dans la fiche. Hors connexion : les deux sont désactivés avec `error.offline`.

- [ ] **Étape 1 : tests rouges** : suivre met `aria-pressed=true` sans recharger la page ; masquer retire la ligne immédiatement et affiche une ligne d'annulation (« Jeu masqué. Annuler ») pendant 8 s ; l'onglet « Suivis » liste les suivis ; la section des réglages réaffiche un jeu ; 401 → retour à la connexion.
- [ ] **Étape 2-4 : implémenter**, passer les tests, e2e (suivre → onglet « Suivis » → le jeu y est ; masquer → il disparaît de « Tout »).
- [ ] **Étape 5 : commit** `feat: boutons suivre et masquer, onglet « Suivis », jeux masqués dans les réglages`.

## C. Historique de prix

### Tâche 5 : le serveur rend l'historique d'un jeu

**Fichiers :** créer `server/src/routes/history.ts` ; modifier `server/src/app.ts`, `server/src/api.ts` ; test `server/test/history.db.test.ts`.

**Interfaces :** `GET /api/games/:appid/history` → `PriceHistory { points: { weekStart: string; discountPct: number; bestDiscountPct: number; finalCents: number; originalCents: number }[]; lowestCents: number | null; lowestWeek: string | null; sinceWeek: string | null }`. Les points viennent de `catalog_games` du **pays du compte**, du plus ancien au plus récent, 26 semaines au plus. `sinceWeek` = première semaine relevée par le serveur.
- **Ruling (honnêteté)** : « plus bas relevé » n'est **pas** le plus bas de l'histoire de Steam, seulement celui que ce serveur a vu depuis `sinceWeek` ; l'écran le dit ainsi. Coût si faux : une promesse trompeuse ; c'est pourquoi le libellé porte la date.

- [ ] **Étape 1 : tests rouges** : trois semaines → trois points triés ; `lowestCents` = minimum de `final_cents` ; autre pays ignoré ; jeu inconnu → 404 ; `appid` non entier → 400 ; une seule semaine → `lowestWeek` = cette semaine.
- [ ] **Étape 2-4 : implémenter** et passer. **Étape 5 : commit** `feat: historique de prix d'un jeu (serveur)`.

### Tâche 6 : la fiche montre la courbe et le plus bas relevé

**Fichiers :** créer `web/src/components/PriceChart.tsx` ; modifier `web/src/components/GameDetails.tsx`, i18n ; tests `web/test/history.test.tsx`.

**Interfaces :** `PriceChart({ points, locale, t })` : SVG en lecture seule (pas de bibliothèque), un point par semaine, texte alternatif `role="img"` résumant « de X à Y sur N semaines » ; badge « Plus bas relevé » quand le prix actuel égale `lowestCents` ; mention « relevé depuis le <date> ». Une seule semaine : pas de courbe, seulement la mention.

- [ ] **Étape 1 : tests rouges** : badge présent si prix actuel = plus bas, absent sinon ; une semaine → pas de `<svg>` ; erreur réseau → la fiche reste lisible sans la courbe ; hors connexion → pas d'appel.
- [ ] **Étape 2-4 : implémenter** (chargement paresseux à l'ouverture de la fiche), passer, vérifier le contraste et l'absence de défilement à 390 px (e2e existant). **Étape 5 : commit** `feat: courbe de prix et plus bas relevé dans la fiche`.

## D. Liste de souhaits Steam

### Tâche 7 : le serveur lit la liste de souhaits du compte

**Fichiers :** créer `server/src/steam/wishlist.ts` ; modifier `server/src/steam/requests.ts`, `server/src/steam/models.ts`, `server/src/collect/classify.ts`, `001_init.sql` ; tests `server/test/steam-wishlist.test.ts`, `classify.db.test.ts`.

**Interfaces :**
- `fetchWishlist(http: JsonGetter, key: string, steamid: string): Promise<number[] | null>` : les `appid` de la liste, `null` si elle est inaccessible (profil privé ou réponse vide), `SteamFormatError` si la forme est inconnue. Comme `fetchLibrary`, rien de la clé ne sort dans une erreur.
- Table `wishlists (account_id bigint PRIMARY KEY REFERENCES accounts ON DELETE CASCADE, appids int[] NOT NULL, read_at timestamptz NOT NULL)`.
- `classify` lit la liste **après** la bibliothèque ; toute erreur de la liste (réseau, forme, privée) est **non fatale** : le classement continue, la dernière liste gardée sert, `collections` gagne `wishlist_state text NOT NULL DEFAULT 'none'` (`'ok' | 'stale' | 'private' | 'none'`).
- **Non vérifié** : le point d'accès et la forme de réponse de la liste de souhaits (`IWishlistService/GetWishlist`) n'ont pas été essayés sur un vrai compte. Les tests utilisent une fausse réponse. Ajouter à `docs/essai-steam.md` la commande que **l'utilisateur** lance pour vérifier ; ne rien conclure avant son retour.

- [ ] **Étape 1 : tests rouges** : réponse normale → appids ; liste vide → `[]` ; réponse vide ou privée → `null` ; forme inconnue → `SteamFormatError` ; dans `classify`, une panne de la liste n'échoue pas le classement et laisse `wishlist_state = 'stale'` avec l'ancienne liste ; sans ancienne liste → `'private'`.
- [ ] **Étape 2-4 : implémenter** et passer. **Étape 5 : commit** `feat: lecture de la liste de souhaits Steam pendant le classement`.

### Tâche 8 : catégorie « Mes envies »

**Fichiers :** modifier `server/src/routes/weeks.ts`, `server/src/api.ts` (`ListCategory` gagne `"wishlist"` ; `WeekResponse` gagne `wishlistState`), `web/src/components/CategoryTabs.tsx`, `web/src/data/categories.ts`, `ListView.tsx`, i18n ; tests `weeks.db.test.ts`, `list.test.tsx`.

**Interfaces :** règle `wishlist` : `cg.appid = ANY((SELECT appids FROM wishlists WHERE account_id = a.id))`, jeux de la bibliothèque **non** exclus (une envie déjà possédée reste visible : elle sort seulement de « À offrir »… non : elle n'y entre pas ; pas de règle supplémentaire), ordre `cg.discount_pct DESC, cg.search_name, cg.appid`. Messages vides selon `wishlistState` : `private` → « Votre liste de souhaits est privée : rendez-la publique sur Steam. », `none` → « Pas encore lue. », `ok` sans résultat → « Aucun jeu de votre liste n'est en promo cette semaine. ».

- [ ] **Étape 1 : tests rouges** (un par état, plus l'isolation entre comptes). **Étape 2-4 : implémenter**, passer, e2e (l'onglet apparaît, message pour un profil privé). **Étape 5 : commit** `feat: catégorie « Mes envies »`.

## E. Alertes automatiques

### Tâche 9 : le classement prépare les alertes

**Fichiers :** modifier `001_init.sql`, créer `server/src/collect/alerts.ts`, modifier `server/src/collect/classify.ts`, `server/src/routes/me.ts`, `server/src/api.ts` ; tests `server/test/alerts.db.test.ts`.

**Interfaces :**
- Colonnes `accounts` : `notify_follow boolean NOT NULL DEFAULT true`, `notify_wishlist boolean NOT NULL DEFAULT true`, `notify_taste boolean NOT NULL DEFAULT false`, `notify_hour int NOT NULL DEFAULT 18 CHECK (notify_hour BETWEEN 0 AND 23)`, `last_digest_at timestamptz`. `Profile` et `PATCH /api/me` les portent (`notifyFollow`, `notifyWishlist`, `notifyTaste`, `notifyHour`).
- Table `alerts (account_id bigint REFERENCES accounts ON DELETE CASCADE, appid int, kind text CHECK (kind IN ('follow','wishlist','taste')), week_start date, discount_pct int NOT NULL, name text NOT NULL, created_at timestamptz NOT NULL, sent_at timestamptz, PRIMARY KEY (account_id, appid, week_start, kind))`.
- `queueAlerts(deps: { pool: pg.Pool; now(): Date }, accountId: number, weekStart: string): Promise<number>` : insère (`ON CONFLICT DO NOTHING`) une alerte par jeu **en promo** (`ended_at IS NULL`, remise ≥ remise minimale du compte, jamais masqué) qui est : suivi (`follow`), dans la liste de souhaits (`wishlist`), ou parmi les 5 premiers de « Pour vous » **et** nouveau au dernier relevé (`taste`) ; ne tient compte que des types activés. Rend le nombre inséré. Appelée par `classifyAccount` **après** la transaction, dans un `try` : une panne d'alerte ne fait jamais échouer le classement.
- **Ruling (une alerte par jeu et par semaine)** : une remise qui monte plus tard dans la semaine ne ré-alerte pas. Coût si faux : une meilleure remise manquée ; à reprendre si l'utilisateur la veut.

- [ ] **Étape 1 : tests rouges** : suivi en promo → 1 alerte ; deux classements → toujours 1 ; jeu masqué → aucune ; type désactivé → aucune ; remise sous le minimum → aucune ; promo finie → aucune ; `taste` limité aux 5 premiers nouveaux ; `PATCH /api/me` refuse `notifyHour` 24 ; une panne de `queueAlerts` laisse le classement `ok`.
- [ ] **Étape 2-4 : implémenter** et passer. **Étape 5 : commit** `feat: alertes préparées pendant le classement`.

### Tâche 10 : un résumé par jour, à l'heure choisie

**Fichiers :** créer `server/src/push/digest.ts` ; modifier `server/src/push/message.ts`, `server/src/collect/scheduler.ts` (option `digests?(): Promise<void>` appelée à chaque `tick`, comme `catalogs`), `server/src/main.ts` ; tests `server/test/digest.db.test.ts`.

**Interfaces :**
- `digestMessage(locale: Locale, groups: { follow: string[]; wishlist: string[]; taste: string[] }): string` : charge utile JSON `{ title, body, url }` ; le titre reste « Steam Promo Tracker » ; le corps nomme jusqu'à 3 jeux puis « +N » ; `url` ouvre la catégorie la plus utile (`/?categorie=suivis`, sinon `mes-envies`, sinon `pour-vous`).
- `sendDigests(deps: { pool: pg.Pool; push: PushSender; now(): Date }): Promise<{ accounts: number; sent: number }>` : pour chaque compte ayant des alertes non envoyées, **au moins un abonnement**, une heure de Paris ≥ `notify_hour` et `last_digest_at` absent ou vieux de plus de 20 h : envoie un seul message à chaque abonnement ; si au moins un envoi réussit, marque les alertes `sent_at` et pose `last_digest_at` (dans une transaction) ; `gone` supprime l'abonnement ; `failed` laisse tout en l'état pour le tour suivant. Jette les alertes non envoyées de plus de 7 jours.
- Passe par `PushSender` : les tests utilisent le faux émetteur existant, jamais un vrai service.

- [ ] **Étape 1 : tests rouges** : avant l'heure choisie → rien ; après → un message pour N alertes ; deuxième tour le même jour → rien ; sans abonnement → rien et alertes gardées ; abonnement `gone` supprimé ; tous `failed` → alertes intactes, `last_digest_at` inchangé ; message en anglais pour un compte `en` ; 3 noms puis « +N » ; alertes de plus de 7 jours supprimées ; un compte n'est jamais notifié des alertes d'un autre.
- [ ] **Étape 2-4 : implémenter** et passer. **Étape 5 : commit** `feat: résumé quotidien des alertes par notification`.

### Tâche 11 : réglages des alertes

**Fichiers :** modifier `web/src/views/settings/Notifications.tsx`, `web/src/api/` (types `Profile`), i18n ; tests `web/test/settings.test.tsx`, e2e.

**Interfaces :** trois cases (jeux suivis, liste de souhaits, goûts) et un choix de l'heure (0 à 23, « 18 h » par défaut), enregistrés par `PATCH /api/me` ; désactivés tant qu'aucun appareil n'est abonné, avec la phrase qui explique pourquoi ; la notification de test reste. Le texte dit clairement : « un seul résumé par jour ».

- [ ] **Étape 1 : tests rouges** (cocher envoie le bon `PATCH`, l'heure aussi ; erreur 400 affichée ; 401 → connexion). **Étape 2-4 : implémenter**, passer, e2e. **Étape 5 : commit** `feat: réglages des alertes (types et heure)`.

## 12. Documentation et livraison

- [ ] Mettre à jour `README.md`, `CHANGELOG.md` (section 1.0), `CLAUDE.md`, `docs/serveur.md` (sauvegarde `pg_dump` avant ; contrôle des alertes et de la liste de souhaits ; ce qui n'a pas été essayé : vraie liste de souhaits, vrais appareils).
- [ ] `sh /tmp/pg.sh; sh .superpowers/run.sh`, `/tmp/e2e.sh 25`, `/tmp/image.sh` : tout vert. Une ligne au ledger. Commit `docs: cinq améliorations de la 1.0`, push sur la Pull Request #2, **sans la fusionner**.
