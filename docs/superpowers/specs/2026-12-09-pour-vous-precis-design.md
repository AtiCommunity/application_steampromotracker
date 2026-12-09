# « Pour vous » plus précis : conception

Complète `2026-12-07-pour-vous-envies-du-moment-design.md` (qui reste valable pour les envies du moment).

## Intention

Antoine : en lisant « Pour vous », aucun jeu ne le tente. La rubrique doit deviner les jeux qu'il aurait vraiment envie d'acheter et de jouer, à partir de ce qu'il joue et a joué.

## Diagnostic du score actuel (`selection/rank.ts`, `desires.ts`)

1. **Un profil unique moyen.** Tout le temps de jeu est fondu en un poids par étiquette. Quelqu'un qui aime la stratégie *et* le solo narratif obtient un profil qui ne ressemble à aucun des deux.
2. **Une moyenne par jeu** (`mean` sur les étiquettes du jeu) : un jeu à 3 étiquettes concordantes bat un grand jeu à 20 étiquettes.
3. **Aucune notion de marquant** : seul `quality` (Wilson) compte, pour 15 % ; ni popularité ni remise.
4. **Aucun signal négatif** : jeux masqués, jeux essayés puis lâchés.
5. **Aucune diversité** : dix jeux quasi identiques d'affilée.
6. **Aucune explication** : impossible de juger une reco.

## Objectifs, hors-objectifs

- Objectifs : une liste dont les premiers jeux donnent envie ; une raison lisible par carte ; un diagnostic chiffré pour régler les poids.
- Hors-objectifs (étape suivante, « C ») : nouvelles données Steam (développeur, série, date de sortie, catégories solo/coop) ; filtrage collaboratif entre comptes ; historique des prix.
- Anti-objectifs : une liste de seuls jeux populaires sans rapport avec les goûts ; une liste d'un seul genre ; un classement trop lent (le classement d'un compte reste de l'ordre de la seconde).

## Approches considérées

- A seule : corriger le score étiquette par étiquette. Gain réel mais le défaut du profil unique reste.
- B seule : voisins jeu à jeu. Corrige le profil unique et donne la raison, mais sans popularité ni signaux négatifs la liste reste fade.
- C : nouvelles données. Plus tard, sans accès à Steam d'ici.
- **Choisi par Antoine (2026-12-09) : A + B dans une première PR.**

## Conception

### 1. Jeux de référence pondérés
Chaque jeu connu du compte devient une référence avec un poids de 0 à 1 :
- possédé : `log1p(minutes) / log1p(minutes du 90e centile de la bibliothèque)`, plafonné à 1 (relatif au compte : un jeu à 2000 h n'écrase pas les autres) ; majoré jusqu'à ×1,5 selon `recentMinutes` ;
- ♥ (suivi) : 1, décroissance existante (demi-vie 30 j) ; liste de souhaits : 0,6 (inchangé).
Seules les ~40 références de plus fort poids servent (borne du coût de calcul).

### 2. Similarité jeu à jeu
Vecteurs d'étiquettes pondérés par la rareté (`tagRarity`, déjà là) et par le rang de l'étiquette (`tagIds` est trié, les plus votées d'abord : poids 1 pour les 5 premières, décroissant ensuite). `sim(g, r)` = cosinus.

### 3. Affinité par voisins
`voisinage(g)` = somme pondérée des 3 meilleures `poids(r) × sim(g, r)` (coefficients 1 ; 0,5 ; 0,25), ramenée à [0, 1]. La meilleure référence donne **la raison** (`reasonAppid`).
`ajustement` : les envies du moment existantes (`desireWeights`, filtres d'étiquettes, épinglages, retraits) restent, comme second terme : `fit = 0,65 × voisinage + 0,35 × envies` (sans envies : `fit = voisinage`).

### 4. Signaux négatifs
Références négatives (≤ 20) : jeux **masqués** (poids 1), jeux **lâchés** (0 < minutes < 90 et aucune minute récente : poids 0,3). `fit` est réduit de `0,5 × max(poids × sim)` sur ces références, plancher 0.
**Décision à confirmer** : jusqu'ici « masquer n'influence pas Pour vous » (décision de la PR 1.x). Cette PR la change pour les jeux masqués.

### 5. Marquant, remise, porte
`réputation = quality × (0,5 + 0,5 × popularité)`, `popularité = log(avis) / log(max des avis du catalogue)`.
`score = fit × (0,6 + 0,4 × réputation) + 0,1 × remise` (remise de 0 à 1). Le produit sert de **porte** : un jeu sans rapport avec les goûts ne monte pas parce qu'il est célèbre. Sans aucun signal de goût (`byTaste` faux), le score reste `réputation` seule (comportement actuel).

### 6. Diversité
Les 200 premiers par score sont réordonnés par pertinence marginale maximale (λ = 0,75, similarité = cosinus d'étiquettes) ; le score stocké suit ce nouvel ordre (décroissant), les suivants gardent leur score brut, placé sous le 200e. L'ordre SQL `s.score DESC` ne change donc pas. « Tout » (tri par goûts) en profite aussi.

### 7. Raison affichée
Migration `008` : `account_scores.reason_appid int NULL`, `reason_kind text NULL` (`played` | `liked` | `wishlist` | `taste`). `Game.reason?: { kind, appid, name }` dans `api.ts`, rempli pour « Pour vous » et « Tout » classé par goûts. Carte : une ligne « Parce que tu as joué à X » / « Parce que tu aimes X » / « Dans ta liste de souhaits : X », textes dans `web/src/i18n/` (fr, en, tutoiement/vouvoiement comme l'existant). Sans référence suffisante (similarité < 0,2) : pas de raison.

### 8. Diagnostic et tests
- `diagnose:foryou` affiche les 20 premiers avec composantes (voisinage, envies, négatif, réputation, remise) et la raison.
- Tests unitaires sur fonctions pures, sans Steam, avec un compte à deux goûts (stratégie + narratif) : les deux goûts apparaissent dans le haut de liste ; un grand jeu sans rapport reste dehors ; un jeu proche d'un jeu masqué descend ; la diversité sépare les quasi-doublons.
- Les poids (0,65/0,35, 0,6/0,4, 0,1, λ, seuils) sont des **valeurs de départ à régler** avec le diagnostic sur le serveur de test (mode démo) puis sur le vrai compte d'Antoine.

## Ce qui reste au réalisateur
Le découpage des fichiers (`selection/neighbours.ts`, etc.), la forme exacte du cosinus creux, les tests de performance, la mise à jour de `docs/` et du serveur de démo (`demo/`) pour que la raison s'affiche.

## Risques
- Le poids de `recentMinutes` dépend de `playtime_2weeks` chez Steam (non vérifié, voir CLAUDE.md).
- Coût : candidats × ~60 références × ~20 étiquettes ; à mesurer sur le catalogue entier.
