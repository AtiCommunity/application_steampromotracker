# Essai Steam

## Lancer le rapport

1. Mettre à jour le code sur le VPS.

   Avec un clone Git, dans son dossier. Les captures faites sur le VPS sont maintenant dans la branche : écartez d'abord vos copies non suivies, sinon Git refuse la mise à jour.

       mkdir -p ~/captures-sauvegarde
       mv server/test/fixtures/real/*.json ~/captures-sauvegarde/
       git switch feat/essai-steam-ts
       git pull --ff-only

   Avec un ZIP, copiez-le sous un **nouveau** nom de dossier (par exemple `soldes-steam-2`) et travaillez dedans. Une copie `scp -r` vers un dossier existant se range à l'intérieur, et Docker reconstruirait l'ancien code.

2. Saisir `STEAM_SERVER_KEY` et `STEAM_TEST_ID` (voir plus bas), puis :

    docker compose build steam
    docker compose run --rm steam
    docker compose run --rm steam node scripts/check-steam.ts
    docker compose run --rm steam node scripts/check-steam.ts --min-discount 70
    docker compose run --rm steam node scripts/check-steam.ts --country US

Le rapport n'écrit aucun fichier et n'affiche ni la clé ni le SteamID. Il affiche des nombres, trois exemples de prix et d'images, et la durée. Les exemples sont des jeux en promotion, pas des jeux de votre bibliothèque.

Attendu : `belowThreshold : 0`, au moins 50 `candidates` à 50 %, des prix en euros en FR et en dollars aux US. `--country` accepte aussi GB, CA, AU, CH, PL, BR ou JP : pour chacun, vérifiez que les prix sont dans la bonne devise, et surtout pour JP et BR que le montant affiché sur le site (en yen, en réais) est celui de la boutique.

## Lancer la capture (sur le VPS, avec Docker)

Rien d'autre que Docker et Docker Compose n'est à installer sur le VPS : Node.js et les dépendances restent dans le conteneur. Les mêmes commandes valent sur un PC Linux avec Docker.

Les clés ne vont que dans le terminal du VPS. Ne les collez ni dans la conversation ni dans un fichier. Pendant l'exécution, un administrateur du serveur peut les lire dans le conteneur.

### À préparer

1. Une **nouvelle** clé du serveur : https://steamcommunity.com/dev/apikey. Si vous révoquez l'ancienne, mettez aussi à jour la tâche planifiée « Promos Steam ».
2. Le SteamID64 du compte testé (17 chiffres). Pour les essais d'un autre compte : l'accord de son titulaire et, pour le cas privé, sa propre clé d'API. Steam peut refuser une clé à un compte « limité ».
3. L'identifiant d'une extension (DLC) : le nombre seul. Dans `store.steampowered.com/app/4520360/…`, c'est `4520360`.
4. Sur le VPS, vérifiez que `docker compose version` répond.

### Copier le projet sur le VPS

Sans Git ni accès à GitHub sur le VPS : sur votre PC, ouvrez la branche `feat/essai-steam-ts` sur GitHub, choisissez **Code**, puis **Download ZIP**, décompressez, et copiez le dossier (en remplaçant les noms d'exemple) :

    scp -r application_steampromotracker-feat-essai-steam-ts utilisateur@adresse-du-vps:soldes-steam

Puis, sur le VPS :

    cd soldes-steam

Un `git clone` de la branche convient aussi, mais il demande de donner au VPS un accès au dépôt privé.

### Construire et vérifier

    docker compose build steam
    docker compose run --rm steam

La seconde commande lance les tests et la vérification des types, sans clé et sans appel à Steam. Relancez la construction après chaque mise à jour du code.

Si Docker exige `sudo`, ajoutez-le devant ces deux commandes. Pour les captures, voir la remarque ci-dessous.

### Saisir les valeurs sans les afficher

Dans `bash`, une ligne à la fois ; rien ne s'affiche pendant la saisie :

    read -rs STEAM_SERVER_KEY && export STEAM_SERVER_KEY
    read -rs STEAM_TEST_ID && export STEAM_TEST_ID
    read -rs STEAM_TEST_KEY && export STEAM_TEST_KEY

La troisième variable ne sert qu'au cas privé d'un autre compte.

Docker Compose transmet ces variables au conteneur sans les écrire dans l'image ni dans le projet. Ne créez pas de fichier `.env` pour elles. Elles disparaissent du terminal à sa fermeture, ou avec `unset STEAM_SERVER_KEY STEAM_TEST_ID STEAM_TEST_KEY`.

### Capturer

Avec « Détails des jeux » sur **Public** (paramètres de confidentialité du profil), en remplaçant `4520360` par l'extension choisie :

    docker compose run --rm --user "$(id -u):$(id -g)" steam node scripts/capture-steam.ts --case public --dlc-appid 4520360

Résultat attendu : cinq fichiers dans `server/test/fixtures/real/`.

Cas privé, seulement avec un second compte : régler « Détails des jeux » sur **Privé** (le changement peut prendre quelques minutes), lancer la même commande avec `--case private` (deux fichiers de plus), puis remettre le réglage d'origine.

L'option `--user` fait écrire les fichiers avec votre utilisateur. Avec `sudo`, les variables sont effacées par défaut : commencez alors la commande par `sudo --preserve-env=STEAM_SERVER_KEY,STEAM_TEST_ID,STEAM_TEST_KEY docker compose run …`.

Le script n'écrit aucun fichier contenant une clé ou le SteamID. Les bibliothèques lisibles sont réduites à cinq jeux (identifiant, nom et temps de jeu) : vérifiez avec le titulaire qu'il accepte leur partage.

En cas de ligne `ÉCHEC`, copiez-la telle quelle : elle ne contient pas de clé.

Une ligne `ATTENTION` signale que la réponse ne correspond pas au réglage de confidentialité attendu. Vérifiez le réglage, attendez quelques minutes et relancez la même commande avant de transmettre les captures. Si l'avertissement persiste, signalez-le : c'est un résultat de l'essai.

### Transmettre les captures

Les fichiers sont sur le VPS, dans `server/test/fixtures/real/`. Récupérez-les sur votre PC :

    scp -r utilisateur@adresse-du-vps:soldes-steam/server/test/fixtures/real captures

Ouvrez-les, vérifiez leur contenu, puis joignez les fichiers JSON à la conversation. Le VPS n'a ainsi besoin d'aucun accès à GitHub.

## Constats

Captures du 2026-11-30, faites avec le compte de l'utilisateur et la clé du serveur (cinq fichiers). Le réglage « Détails des jeux » au moment de la capture n'est pas connu.

1. **Filtre de remise.** Le nom `query.filters.price_filters.min_discount_percent` agit : 8997 résultats à 50 % et 5240 à 70 % (FR). Mais à 70 %, BattleBlock Theater (238460) a pour `best_purchase_option` un lot de deux jeux à -61 %, alors que son offre seule est à -70 %. `best_purchase_option` peut donc être un lot (`bundleid`, `included_game_count` 2), vu pour 2 jeux sur 50. Quand c'est un lot, on retient l'offre de `purchase_options` la moins chère qui a un `packageid`, une remise et `included_game_count` 1.
2. **Champs.** `response.metadata.total_matching_records`, `response.store_items[]` ; dans l'offre : `final_price_in_cents` et `original_price_in_cents` (texte), `discount_pct` (nombre), `formatted_final_price`, `active_discounts[].discount_end_date` (secondes). Aucun des 150 articles de promos n'a deux dates de fin différentes dans sa meilleure offre. `free_with_master_sub_appid` accompagne certaines offres (jeu aussi inclus dans un abonnement, d'après ce nom) ; le prix reste lu normalement.
3. **Devises.** FR donne des euros (`1,89€`), US des dollars (`$1.99`). Les totaux diffèrent selon le pays (8997 en FR, 9013 aux US).
4. **Détails.** `appid`, `name`, `type` (0 pour les cinq jeux, 4 pour l'extension, qui a aussi `related_items.parent_appid`) ; `item_type` vaut 0 pour les deux. Étiquettes : `tagids` (20 par jeu). Avis : `reviews.summary_filtered.percent_positive` et `review_count`. Image : `assets.asset_url_format` (`steam/apps/<id>/${FILENAME}?t=…`) et `assets.header`, parfois précédé d'un dossier. L'adresse de base `https://shared.akamai.steamstatic.com/store_item_assets/` reste **à vérifier**.
5. **Bibliothèque.** Lisible : `response.game_count` et `response.games[]` avec `appid`, `name`, `playtime_forever` (minutes).

### Rapport en direct (2026-11-30, VPS, Docker)

| Lancement | Retenus | Sous le seuil | Illisibles | Déjà possédés | Candidats | Durée |
|---|---|---|---|---|---|---|
| FR, 50 % | 2000 | 0 | 15 | 30 | 1970 | 27,4 s |
| FR, 70 % | 2000 | 0 | 5 | 25 | 1975 | 28,9 s |
| US, 50 % | 2000 | 0 | 15 | 30 | 1970 | 29,1 s |

- Tous les candidats ont des étiquettes, des avis et une adresse d'image construite.
- Jeux possédés avec étiquettes : 184 sur 192.
- Prix en euros en FR, en dollars aux US.
- Aucun article reçu sous le seuil. La cause des articles illisibles n'a pas été examinée.
- Les pages de 500 articles demandées par le code n'ont provoqué aucune erreur.

### Volume et plafond

Le plafond `maxItems` de 2000 est atteint à chaque lancement. Les captures annonçaient 8997 promos à 50 % et 5240 à 70 % en FR, 9013 à 50 % aux US : le rapport n'en a donc lu qu'une partie, dans un ordre (`sort: 21`) dont le sens n'est pas vérifié. Le plafond de la collecte reste à fixer au plan 2.

### Reste à faire

- Ouvrir les images et comparer cinq jeux avec la boutique (prix, remise, image).
- Essayer les devises GB, CH et CA.
- Vérifier les conditions et limites d'usage de l'API avant d'ouvrir l'application à d'autres.

### Non vérifié

- La lecture, avec la clé du serveur, de la bibliothèque publique **d'un autre compte**.
- La réponse pour la bibliothèque privée d'un autre compte. Le code suppose `{"response": {}}` ; toute autre forme inconnue donne une erreur, jamais une bibliothèque vide.

Ces deux points sont à vérifier avant d'ouvrir l'application à d'autres personnes.

### Décision

**Continuer.** Les promos filtrées, les prix en euros et la bibliothèque (du compte de la clé) sont obtenus.


## Vérifier la liste de souhaits (à lancer par vous)

**Non vérifié.** Le point d'accès `IWishlistService/GetWishlist/v1` et la forme de la réponse (`{"response": {"items": [{"appid": 620}]}}`, et `{"response": {}}` pour une liste privée) sont des suppositions : les tests utilisent une fausse réponse. Rien n'est à conclure avant votre retour.

Dans le terminal du VPS, avec votre clé du serveur (ne la collez nulle part ailleurs) et le SteamID64 d'un compte. **Lancez-la deux fois** : pour un compte à liste publique avec des jeux, puis pour un compte à liste vide ou privée (changez le SteamID64) :

    read -rs STEAM_SERVER_KEY; export STEAM_SERVER_KEY
    curl -sS -w '\nHTTP %{http_code}\n' "https://api.steampowered.com/IWishlistService/GetWishlist/v1/?key=$STEAM_SERVER_KEY&steamid=VOTRE_STEAMID64" | head -c 800
    unset STEAM_SERVER_KEY

La sortie contient des identifiants de jeux, pas la clé. Rapportez, pour chacun des deux essais : la ligne `HTTP <code>` et la forme du JSON (noms des champs, pas les valeurs utiles), jamais la clé. Le serveur traite une réponse vide (`{"response": {}}`) comme « privée ou vide » et efface alors la liste qu'il avait gardée. Si la forme diffère, seul `server/src/steam/wishlist.ts` est à adapter ; en attendant, la lecture échoue sans gravité (état `stale` ou `private`) et le classement continue.

## Vérifier les captures et les trailers (à lancer par vous)

**En partie vérifié** (sur la réponse publique de la boutique, pas sur `GetItems` lui-même). Le serveur lit les médias d'un jeu avec `IStoreBrowseService/GetItems` (`include_screenshots`, `include_trailers`). Les captures sont sous `shared.akamai.steamstatic.com/store_item_assets/steam/apps/…` ; les **vidéos sont sous `video.akamai.steamstatic.com/store_trailers/<appid>/<id>/<empreinte>/<date>/<fichier>?t=…`** (et non sous `store_item_assets/`). Les trailers récents n'existent qu'en flux adaptatif (`hls_264_master.m3u8`, `dash_*.mpd`) : le site lit le HLS (natif sur Safari et les Chrome récents, sinon par hls.js chargé au clic) et, pour un trailer sans HLS, un fichier MP4/WebM (`trailer_480p`, `trailer_max`, `microtrailer`). Chaque trailer garde plusieurs sources, essayées dans l'ordre. Restent à confirmer : les noms exacts des champs de `GetItems` (`adaptive_trailers[].cdn_path`, `trailer_480p[]`…) et l'autorisation CORS de l'hôte vidéo pour hls.js. Le serveur écrit « médias : rien d'exploitable » dans son journal quand il ne reconnaît rien. À lancer sur le serveur (la clé reste dans l'environnement, jamais dans la sortie) :

```sh
curl -sSG "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/" --data-urlencode "key=$STEAM_SERVER_KEY" \
  --data-urlencode 'input_json={"ids":[{"appid":620}],"context":{"language":"english","country_code":"FR"},"data_request":{"include_screenshots":true,"include_trailers":true}}' \
  | jq '.response.store_items[0] | {trailers: (.trailers | keys? // null), highlight: (.trailers.highlights[0] // null), screenshots: (.screenshots | keys? // null), shot: (.screenshots.all_ages_screenshots[0] // null)}'
```

Rapportez le résultat : il ne contient que des noms de fichiers, pas la clé. Si les champs ou les hôtes diffèrent (ou si les trailers ne sont qu'en flux adaptatif `.mpd`), seul `server/src/steam/media.ts` est à adapter, avec la politique de contenu (`server/src/content-policy.ts`) si l'hôte change ; en attendant, la fiche garde l'image du jeu seule.
