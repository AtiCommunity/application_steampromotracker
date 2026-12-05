# Steam Promo Tracker

Les soldes Steam de la semaine, à votre mesure : une application web à héberger soi-même, installable sur téléphone et sur PC.

Application indépendante, non affiliée à Valve. Steam est une marque de Valve Corporation.

## Ce qu'elle fait

- Le serveur relève lui-même, avec sa clé, le catalogue de toutes les promotions (de -1 % à -100 %) (une fois toutes les 5 heures, par pays), rangées par semaine, avec un historique.
- Une sélection **Pour vous** classée surtout d'après vos goûts (le temps passé sur vos jeux et leurs étiquettes rares ; sans temps de jeu, elle suit les avis), et les catégories **Mieux notés**, **Grosses remises**, **Nouveautés**, **À offrir** (vos jeux en promo) et **Tout** : chaque catégorie classe tout le catalogue de la semaine, avec recherche, tri, pagination par pages de 50 et alphabet (première lettre du nom). Votre clé d'API personnelle ne sert qu'à lire une bibliothèque privée.
- Dans les listes, des filtres par **étiquettes** (3 au plus) et par **prix maximum**, en plus de la remise.
- **Suivre** ou **masquer** un jeu depuis la liste ou la fiche : l'onglet **Suivis** réunit vos jeux suivis en promo, les jeux masqués disparaissent des listes et se réaffichent dans les Paramètres. Masquer n'influence pas « Pour vous ».
- Dans la fiche d'un jeu, l'**historique de prix** (courbe sur 26 semaines au plus) et la mention « plus bas relevé depuis le … » : il s'agit des relevés de ce serveur, pas de l'histoire du prix sur Steam.
- **Ma liste de souhaits Steam en promo** : les jeux en promo de votre liste de souhaits Steam (elle doit être publique ; sinon l'onglet l'explique).
- **Alertes quotidiennes** : jeux suivis, jeux de votre liste de souhaits et, si vous le voulez, une sélection selon vos goûts. Un seul résumé par jour, à l'heure choisie dans les Paramètres (heure de Paris), à activer sur chaque appareil. Vos jeux déjà possédés ne sont jamais signalés.
- La dernière semaine consultée et les pages de liste déjà lues (10 au plus par liste) restent lisibles hors connexion ; une page jamais lue demande une connexion.
- Connexion avec Steam : la première connexion crée le compte. Interface en français ou en anglais.

## L'installer

Il faut un VPS avec Docker et Docker Compose, un nom de domaine et une clé d'API Steam. Rien d'autre n'est à installer. Le guide pas à pas, avec les mises à jour, les sauvegardes et le retour en arrière : [docs/serveur.md](docs/serveur.md).

## Ce qui n'a pas été essayé

Les essais automatiques utilisent une fausse API Steam, des notifications simulées et Chrome sous Linux. N'ont pas été essayés : Firefox, Safari et WebKit ; de vrais appareils avec la version 1.0 ; l'image Docker des essais de navigateur ; la lecture d'une vraie liste de souhaits Steam (le point d'accès est une supposition à vérifier, voir [docs/essai-steam.md](docs/essai-steam.md)) ; l'envoi réel du résumé quotidien. Avant d'ouvrir l'application à d'autres personnes, lisez la dernière section du guide.

## Développer

Node 26 et une base PostgreSQL jetable (`TEST_DATABASE_URL`). `npm run test:all`, `npm run typecheck`, `npm run build -w @soldes/web`, `npm run e2e -w @soldes/web`. Les règles du projet sont dans [CLAUDE.md](CLAUDE.md). Vérifications automatiques et versions : [docs/ci.md](docs/ci.md).
