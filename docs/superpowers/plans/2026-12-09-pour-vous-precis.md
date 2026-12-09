# « Pour vous » plus précis : plan d'implémentation

> **Pour les exécutants :** sous-compétence requise : `superpowers:executing-plans` (ou `subagent-driven-development`). Les étapes utilisent des cases `- [ ]`.

**Objectif :** remplacer le profil d'étiquettes moyen de « Pour vous » par une comparaison jeu à jeu, avec signaux négatifs, réputation, diversité et une raison affichée par carte.

**Architecture :** des fonctions pures dans `server/src/selection/` (similarité, références, diversité) assemblées par `scoreGames` (`rank.ts`, signature étendue sans rien casser) ; `collect/classify.ts` stocke le score et la raison dans `account_scores` ; `routes/weeks.ts` expose `Game.reason` ; le web affiche une ligne sur les cartes.

**Pile :** TypeScript, Vitest, PostgreSQL (`pg`), React.

**Conception :** `docs/superpowers/specs/2026-12-09-pour-vous-precis-design.md` (fait foi ; validée par Antoine le 2026-12-09, y compris « un jeu masqué influence Pour vous »).

## Contraintes globales

- Tout texte visible vient de `web/src/i18n/` (fr et en) ; la politique de contenu ne change pas.
- `server/src/api.ts` reste sans import ; les types de l'API y sont déclarés.
- Aucun appel à Steam dans les tests ; seul `server/src/steam/` appelle Steam.
- Pas de migration modifiée : nouvelle migration `008_*.sql` (la 001 à la 007 restent telles quelles).
- Branche `feat/pour-vous-precis`, PR #82 (brouillon), Conventional Commits en français, jamais de fusion.
- Valeurs de départ de la conception : voisinage 3 meilleurs (1 ; 0,5 ; 0,25), 40 références positives, 20 négatives, `fit = 0,65 voisinage + 0,35 envies`, malus négatif 0,5, `score = fit × (0,6 + 0,4 réputation) + 0,1 remise`, diversité sur 200 jeux avec λ = 0,75, similarité de raison ≥ 0,2, « lâché » : 0 < minutes < 90 et aucune minute récente (poids 0,3).
- Les tests de base de données exigent `TEST_DATABASE_URL` ; sans elle, `npm test` lance seulement les tests sans base.

## Revue : cas que les tâches doivent épingler

1. Bibliothèque vide, ou jamais jouée : aucun goût, le score reste la réputation seule (`byTaste` faux), aucune raison. (Tâche 3)
2. Jeu du catalogue sans aucune étiquette : similarité 0, score 0, pas d'erreur de division. (Tâches 1 et 3)
3. Catalogue où aucun jeu n'a d'avis (`reviewCount` 0 partout) : la popularité vaut 0, pas `NaN`. (Tâche 3)
4. Un jeu masqué qui est aussi suivi ou possédé : il ne compte qu'en négatif, une fois. (Tâche 2)
5. Référence sans nom connu (liste de souhaits hors promo) : elle pèse dans le score mais ne devient jamais la raison. (Tâches 3 et 5)

---

## Fichiers

- Créer : `server/src/selection/similarity.ts` (vecteurs d'étiquettes, cosinus)
- Créer : `server/src/selection/references.ts` (références positives et négatives pondérées)
- Créer : `server/src/selection/diversify.ts` (pertinence marginale maximale)
- Modifier : `server/src/selection/rank.ts` (nouveau score, raisons)
- Créer : `server/src/db/migrations/008_raison_pour_vous.sql`
- Modifier : `server/src/collect/classify.ts`, `server/src/collect/desires-store.ts` (jeux masqués, noms des suivis), `server/src/api.ts`, `server/src/routes/weeks.ts`, `server/src/admin.ts`, `server/src/demo/account.ts` (si la signature l'exige)
- Web : `web/src/components/GameTile.tsx`, `GameRow.tsx`, `web/src/i18n/fr.ts`, `en.ts`
- Tests : `server/test/similarity.test.ts`, `references.test.ts`, `diversify.test.ts`, `rank.test.ts` (adapté), `classify.db.test.ts`, `weeks`/`all.db.test.ts` (raison), `web` (carte)
- Docs : `docs/serveur.md` (diagnostic), `CLAUDE.md` (ligne d'état)

---

### Tâche 1 : similarité d'étiquettes

**Fichiers :** créer `server/src/selection/similarity.ts` ; test `server/test/similarity.test.ts`.

**Interfaces :**
- Consomme : `tagRarity(catalog)` de `selection/desires.ts` ; `GameInfo` de `steam/models.ts`.
- Produit :
  - `type TagVector = ReadonlyMap<number, number>`
  - `tagVector(info: GameInfo, rarity: (tag: number) => number | undefined): TagVector`
  - `cosine(a: TagVector, b: TagVector): number` (0 si un vecteur est vide)

- [ ] **Étape 1 : tests en échec** (`similarity.test.ts`) : `tagVector` pèse 1 les 5 premières étiquettes de `tagIds` (déjà triées par votes) puis décroît (la 6e vaut moins que la 5e), multiplié par la rareté ; une étiquette de rareté `undefined` ou 0 est absente. `cosine` : identiques → 1 ; sans étiquette commune → 0 ; un vecteur vide → 0 (pas `NaN`) ; symétrique.
- [ ] **Étape 2 :** lancer `npm test -- similarity` ; attendu : échec (module absent).
- [ ] **Étape 3 :** implémenter les deux fonctions. Rang `i` (0 à partir de 0) : poids `1` pour `i < 5`, sinon `5 / (i + 1)`.
- [ ] **Étape 4 :** relancer ; attendu : succès.
- [ ] **Étape 5 :** `git add server/src/selection/similarity.ts server/test/similarity.test.ts && git commit -m "feat(serveur): similarité d'étiquettes entre jeux"`

### Tâche 2 : références pondérées

**Fichiers :** créer `server/src/selection/references.ts` ; test `server/test/references.test.ts`.

**Interfaces :**
- Consomme : `OwnedGame`, `GameInfo` ; `decay`, `DAY_MS` de `desires.ts`.
- Produit :
  - `type Reference = { appid: number; name: string | null; kind: "played" | "liked" | "wishlist"; weight: number; info: GameInfo }`
  - `type NegativeReference = { appid: number; weight: number; info: GameInfo }`
  - `buildReferences(input: { now: Date; owned: readonly OwnedGame[]; infos: ReadonlyMap<number, GameInfo>; follows: readonly { appid: number; name: string; at: Date }[]; wishlist: readonly { appid: number; name: string | null }[]; hidden: readonly number[] }): { positives: Reference[]; negatives: NegativeReference[] }`

- [ ] **Étape 1 : tests en échec** :
  - le poids d'un jeu possédé vaut `log1p(minutes) / log1p(90e centile des minutes jouées du compte)`, plafonné à 1 ; un jeu à 2000 h ne réduit pas les autres (le 90e centile fixe l'échelle) ;
  - `recentMinutes` majore jusqu'à ×1,5, puis plafond 1 ;
  - ♥ : poids `decay(âge, 30 jours)`, kind `liked` ; liste de souhaits : 0,6, kind `wishlist`, `name` possiblement `null` ;
  - un jeu possédé et suivi donne une seule référence (la plus forte) ;
  - jeux non joués (0 minute) : aucune référence positive ; la liste est limitée aux 40 plus fortes ;
  - négatifs : jeux masqués poids 1 ; jeux possédés avec 0 < minutes < 90 et `recentMinutes` absent ou 0, poids 0,3 ; 20 au plus ; un jeu masqué qui est aussi possédé, suivi ou en souhait n'apparaît **qu'en négatif**, une fois (revue 4) ; une référence sans `info` connue est ignorée.
- [ ] **Étape 2 :** `npm test -- references` ; attendu : échec.
- [ ] **Étape 3 :** implémenter `buildReferences`.
- [ ] **Étape 4 :** relancer ; attendu : succès.
- [ ] **Étape 5 :** commit `feat(serveur): références pondérées et signaux négatifs`.

### Tâche 3 : le nouveau score

**Fichiers :** modifier `server/src/selection/rank.ts` ; test `server/test/rank.test.ts` (adapter les tests anciens qui supposaient la moyenne d'étiquettes, garder ceux qui restent vrais : possédés exclus, bibliothèque vide → qualité).

**Interfaces :**
- Consomme : tâches 1 et 2 ; `quality` de `ranking-rules.ts` ; `desireWeights` (déjà passé en `desires`).
- Produit :
  - `type Reason = { kind: "played" | "liked" | "wishlist" | "taste"; appid: number | null; name: string | null }`
  - `scoreGames(options: { catalog; owned; ownedInfos; desires?; drops?; follows?; wishlist?; hidden?: readonly number[]; hiddenInfos?: ReadonlyMap<number, GameInfo>; now?: Date }): { scores: Map<number, number>; byTaste: boolean; reasons: Map<number, Reason>; parts: Map<number, ScoreParts> }`
  - `type ScoreParts = { neighbours: number; desires: number; negative: number; reputation: number; discount: number }`
  - Les paramètres ajoutés sont optionnels : `server/src/demo/account.ts` et les appelants actuels compilent sans changement.

- [ ] **Étape 1 : tests en échec** (jeux et étiquettes fictifs via `test/helpers/catalog.ts`) :
  - compte à deux goûts (stratégie, étiquettes 1 à 3 ; narratif, étiquettes 7 à 9), 5000 min chacun : le meilleur jeu de chaque genre est dans les 2 premiers, devant un jeu célèbre (100 000 avis) sans étiquette commune ;
  - un jeu à 3 étiquettes concordantes ne bat plus un jeu à 20 étiquettes dont 6 concordantes et excellent (fin de la moyenne) ;
  - réputation : à affinité égale, beaucoup d'avis très bons battent peu d'avis parfaits ; remise : à tout égal, −75 % passe devant −10 % ; la porte : affinité 0 → score ≈ 0.1×remise seulement ;
  - un jeu proche d'un jeu masqué (`hidden`, étiquettes communes) descend sous un jeu neutre ; un jeu proche d'un jeu lâché (30 min) descend un peu moins ;
  - raison : le jeu proche du jeu le plus joué a `reasons` = `{ kind: "played", appid, name }` ; une référence sans nom n'est jamais la raison ; sous 0,2 de similarité, pas de raison ;
  - revue 1, 2 et 3 : bibliothèque vide → scores = réputation, `byTaste` faux, `reasons` vide ; jeu sans étiquette → score fini ; catalogue sans aucun avis → pas de `NaN` ;
  - exclusions inchangées (possédés, non-jeux) ; tout le catalogue est noté.
- [ ] **Étape 2 :** `npm test -- rank` ; attendu : échec.
- [ ] **Étape 3 :** implémenter dans `rank.ts` : références → vecteurs (`tagRarity` calculée une fois) → `voisinage` (3 meilleurs `poids × cosinus` coefficients 1 ; 0,5 ; 0,25, ramené à [0,1] en divisant par 1,75 × le poids maximal possible 1) → `fit` avec les envies → malus négatif → `score`. `popularité = log1p(avis) / log1p(max des avis du catalogue)`, 0 si le max est 0. `byTaste` vrai dès qu'il existe une référence positive ou des envies ; sinon `score = réputation`. Retirer les constantes `AFFINITY_SHARE`/`BACKGROUND_SHARE`/`DESIRE_SHARE` devenues inutiles et le `tagWeights` d'étiquettes, la diversité venant en tâche 4.
- [ ] **Étape 4 :** relancer `npm test` (tout) et `npm run typecheck` ; attendu : succès.
- [ ] **Étape 5 :** commit `feat(serveur): « Pour vous » par voisins jeu à jeu, réputation et signaux négatifs`.

### Tâche 4 : diversité

**Fichiers :** créer `server/src/selection/diversify.ts` ; test `server/test/diversify.test.ts` ; brancher dans `scoreGames` (fin de fonction).

**Interfaces :**
- Produit : `diversify(scores: ReadonlyMap<number, number>, vectors: ReadonlyMap<number, TagVector>, options?: { top?: number; lambda?: number }): Map<number, number>` (défauts 200 et 0,75). Le résultat garde les mêmes clés ; l'ordre décroissant des scores rendus est l'ordre MMR pour les `top` premiers ; les autres gardent leur ordre, sous le plus bas des premiers.

- [ ] **Étape 1 : tests en échec** : trois jeux A, B (quasi-doublon de A, score juste en dessous), C (différent, score un peu en dessous de B) : après `diversify`, l'ordre est A, C, B ; le tri par score rendu est strictement décroissant (pas d'égalité qui mélange l'ordre) ; les jeux au-delà de `top` restent sous les premiers dans leur ordre d'origine ; une entrée vide rend une table vide ; `top` plus grand que la taille ne plante pas.
- [ ] **Étape 2 :** `npm test -- diversify` ; attendu : échec.
- [ ] **Étape 3 :** implémenter la sélection gloutonne `λ × score − (1 − λ) × max(cosinus avec les déjà choisis)` ; réécrire les scores en valeurs décroissantes préservant l'échelle (rang `k` → `max − k × ε`, ε assez petit pour ne pas passer sous les jeux hors `top`, ou décaler les autres).
- [ ] **Étape 4 :** appeler `diversify` à la fin de `scoreGames` (sauf sans goût) ; ajouter dans `rank.test.ts` un test de bout en bout : 3 quasi-doublons de tête sont séparés par un jeu d'un autre goût. Relancer `npm test` ; attendu : succès.
- [ ] **Étape 5 :** commit `feat(serveur): diversité dans « Pour vous »`.

### Tâche 5 : stocker la raison, charger masqués et noms

**Fichiers :** créer `server/src/db/migrations/008_raison_pour_vous.sql` ; modifier `collect/desires-store.ts`, `collect/classify.ts` ; test `server/test/classify.db.test.ts`.

**Interfaces :**
- Migration : `ALTER TABLE account_scores ADD COLUMN reason_kind text, ADD COLUMN reason_appid int, ADD COLUMN reason_name text;` (nullables ; aucun défaut ; vérifier la forme des migrations 004 à 007).
- `loadDesires` renvoie en plus `follows: { appid; name; at }[]`, `hidden: number[]`, `hiddenInfos: Map<number, GameInfo>` et `wishlistNamed: { appid; name: string | null }[]` (nom pris dans le catalogue chargé quand le jeu y est, sinon `null`), à fournir à `scoreGames`.

- [ ] **Étape 1 : test en échec** (base) : un compte avec une bibliothèque, un jeu masqué proche d'un jeu du catalogue et un jeu suivi : après `classifyAccount`, `account_scores` contient `reason_kind`/`reason_appid`/`reason_name` pour le jeu proche du plus joué, et le jeu proche du masqué a un score plus bas qu'un jeu neutre ; un souhait hors catalogue (sans nom) n'est jamais écrit comme raison (revue 5).
- [ ] **Étape 2 :** `npm run test:all -- classify` (avec `TEST_DATABASE_URL`) ; attendu : échec. Sans base disponible, l'écrire clairement dans le compte rendu et le laisser à la CI.
- [ ] **Étape 3 :** migration, chargement, passage à `scoreGames`, `INSERT INTO account_scores` étendu (`unnest` de quatre tableaux supplémentaires).
- [ ] **Étape 4 :** relancer ; attendu : succès ; `npm run typecheck`.
- [ ] **Étape 5 :** commit `feat(serveur): garder la raison de chaque recommandation`.

### Tâche 6 : exposer la raison dans l'API

**Fichiers :** modifier `server/src/api.ts`, `server/src/routes/weeks.ts` (`GAME_COLUMNS`, jointure `account_scores` pour `forYou` et `all`) ; test `server/test/all.db.test.ts` (ou le test de liste existant).

**Interfaces :**
- `api.ts` : `Game.reason?: { kind: "played" | "liked" | "wishlist" | "taste"; appid: number | null; name: string | null }`.
- Rempli seulement pour les catégories `forYou` et `all` quand le compte a un score ; absent ailleurs et pour les visiteurs (les routes `public` ne changent pas).

- [ ] **Étape 1 : test en échec** : `GET /api/weeks/:semaine/games?category=forYou` renvoie `reason.name` pour un jeu classé avec raison, rien pour `discounts` ; la raison manque quand `reason_name` est null (pas d'objet à demi rempli).
- [ ] **Étape 2 :** lancer ; attendu : échec.
- [ ] **Étape 3 :** ajouter les colonnes `s.reason_kind`, `s.reason_appid`, `s.reason_name` (NULL quand pas de jointure) à la requête et les assembler en `reason` dans la fabrique de `Game`.
- [ ] **Étape 4 :** relancer ; attendu : succès ; `npm run typecheck`.
- [ ] **Étape 5 :** commit `feat(serveur): la raison de « Pour vous » dans l'API`.

### Tâche 7 : ligne de raison sur les cartes

**Fichiers :** modifier `web/src/components/GameTile.tsx`, `GameRow.tsx`, `web/src/i18n/fr.ts`, `en.ts`, CSS associé ; test composant existant des cartes (dans `web/src`).

**Interfaces :** clés `reason.played`, `reason.liked`, `reason.wishlist` (avec `{name}`) ; fr : « Parce que vous avez joué à {name} », « Parce que vous aimez {name} », « Dans votre liste de souhaits : {name} » (reprendre le tutoiement ou vouvoiement déjà utilisé par `fr.ts`) ; en : « Because you played {name} », « Because you like {name} », « On your wishlist: {name} ». Pas de ligne pour `kind: "taste"` ni sans `name`.

- [ ] **Étape 1 : tests en échec** : la carte d'un `Game` avec `reason` affiche la ligne (fr et en) ; sans `reason`, rien ; le nom très long est tronqué sans déborder (classe de coupe à une ligne comme les étiquettes).
- [ ] **Étape 2 :** `npm test -w @soldes/web -- --configLoader runner` ; attendu : échec.
- [ ] **Étape 3 :** implémenter dans les deux composants ; le texte vient de l'i18n ; pas de `dangerouslySetInnerHTML`.
- [ ] **Étape 4 :** tests web, `npm run build -w @soldes/web` (politique de contenu), puis le balayage `e2e/responsive.spec.ts` pour la carte (`E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=…`) ; attendu : succès, aucun débordement de 320 à 1920 px.
- [ ] **Étape 5 :** commit `feat(web): « Parce que vous avez joué à X » sur les cartes`.

### Tâche 8 : serveur de démo et diagnostic

**Fichiers :** modifier `server/src/demo/account.ts` si nécessaire (bibliothèque fictive à deux goûts, jeux masqués d'exemple) ; modifier `server/src/admin.ts` (`diagnoseForYou`) ; `docs/serveur.md` ; test `server/test/admin.db.test.ts`, `demo-data.test.ts`.

- [ ] **Étape 1 : tests en échec** : `diagnose:foryou` écrit, pour chacun des 20 premiers jeux d'un compte, les composantes (`neighbours`, `desires`, `negative`, `reputation`, `discount`) et la raison, sans aucune clé ni SteamID complet ; en mode démo, « Pour vous » d'un compte fictif contient des raisons.
- [ ] **Étape 2 :** lancer ; attendu : échec.
- [ ] **Étape 3 :** les composantes ne sont pas en base : `diagnose:foryou` recalcule le classement du compte à partir de la bibliothèque, des marques et du catalogue gardés (sans appel à Steam) en réutilisant `scoreGames` (`parts`). Documenter la sortie dans `docs/serveur.md`.
- [ ] **Étape 4 :** relancer toute la suite (`npm test`, `npm run test:all` si la base est disponible, `npm run typecheck`) ; attendu : succès.
- [ ] **Étape 5 :** mettre à jour la ligne d'état de `CLAUDE.md` ; commit `feat(serveur): diagnostic détaillé de « Pour vous » et démo avec raisons`.

### Tâche 9 : essais et PR prête

- [ ] Lancer la suite complète et le e2e Chromium ; noter ce qui n'a pas pu être lancé (base, Docker, Firefox, WebKit).
- [ ] Mettre à jour la description de la PR #82 (contenu réel, limites, ce qu'Antoine doit essayer : poids à régler avec `diagnose:foryou` sur son vrai compte, `playtime_2weeks`).
- [ ] Repasser la PR de « brouillon » à « prête » seulement quand la CI est verte (`.../pulls/82/ccr/ready_for_review`) ; jamais de fusion.

---

## Auto-revue

- Couverture : références (1, 2), voisinage et raison (2, 3, 5, 6, 7), signaux négatifs (2, 3), réputation et remise et porte (3), diversité (4), diagnostic (8), changement de la décision sur le masquage (2, 3, docs). « Tout » en profite via `account_scores` (6).
- Choix du plan, absent de la conception : colonne `reason_name` (le nom est gardé avec le score pour éviter une jointure et parce que les souhaits hors promo n'ont pas de nom ailleurs) ; une raison `taste` n'est pas affichée.
- Les poids sont des valeurs de départ : la tâche 8 donne l'outil pour les régler, pas leur réglage final.
