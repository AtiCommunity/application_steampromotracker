# Steam Promo Tracker

Les soldes Steam de la semaine, à votre mesure : une application web à héberger soi-même, installable sur téléphone et sur PC.

Application indépendante, non affiliée à Valve. Steam est une marque de Valve Corporation.

## Ce qu'elle fait

- Le serveur relève lui-même, avec sa clé, le catalogue de toutes les promotions (de -1 % à -100 %) (une fois toutes les 5 heures, par pays), rangées par semaine, avec un historique.
- Une sélection **Pour vous** classée surtout d'après vos goûts (le temps passé sur vos jeux et leurs étiquettes rares ; sans temps de jeu, elle suit les avis), et les catégories **Mieux notés**, **Grosses remises**, **Nouveautés**, **À offrir** (vos jeux en promo) et **Tout** : chaque catégorie classe tout le catalogue de la semaine, avec recherche, tri, pagination par pages de 50 et alphabet (première lettre du nom). Votre clé d'API personnelle ne sert qu'à lire une bibliothèque privée.
- Des notifications à activer sur chaque appareil, avec une notification de test ; les envois automatiques ne sont pas encore là.
- La dernière semaine consultée et les pages de liste déjà lues (10 au plus par liste) restent lisibles hors connexion ; une page jamais lue demande une connexion.
- Connexion avec Steam : la première connexion crée le compte. Interface en français ou en anglais.

## L'installer

Il faut un VPS avec Docker et Docker Compose, un nom de domaine et une clé d'API Steam. Rien d'autre n'est à installer. Le guide pas à pas, avec les mises à jour, les sauvegardes et le retour en arrière : [docs/serveur.md](docs/serveur.md).

## Ce qui n'a pas été essayé

Les essais automatiques utilisent une fausse API Steam, des notifications simulées et Chrome sous Linux. N'ont pas été essayés : Firefox, Safari et WebKit ; de vrais appareils avec la version 1.0 ; l'image Docker des essais de navigateur. Avant d'ouvrir l'application à d'autres personnes, lisez la dernière section du guide.

## Développer

Node 26 et une base PostgreSQL jetable (`TEST_DATABASE_URL`). `npm run test:all`, `npm run typecheck`, `npm run build -w @soldes/web`, `npm run e2e -w @soldes/web`. Les règles du projet sont dans [CLAUDE.md](CLAUDE.md).
