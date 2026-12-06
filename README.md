# Steam Promo Tracker

Les promotions Steam de la semaine, classées pour vous, avec leur historique : une application web installable sur téléphone et sur PC, hébergée par vos soins.

![Version](https://img.shields.io/github/v/release/AtiCommunity/application_steampromotracker?label=version)
![CI](https://img.shields.io/github/actions/workflow/status/AtiCommunity/application_steampromotracker/ci.yml?branch=main&label=CI)
![PWA](https://img.shields.io/badge/PWA-installable-5a4fcf)
![Langues](https://img.shields.io/badge/langues-FR%20%7C%20EN-blue)

> Application indépendante, **non affiliée à Valve**. Steam est une marque de Valve Corporation.

## Utiliser l'application

### Sans compte

Ouvrez le site : un aperçu de l'accueil (Grosses remises, Mieux notés, Nouveautés) s'affiche sans connexion. **Tout** (recherche, tris, filtres) et l'**Historique** sont ouverts aussi. Seuls les classements liés à votre compte demandent une connexion.

### Avec Steam

Touchez **Se connecter avec Steam** : la première connexion crée le compte, sans code ni formulaire. Le site lit votre bibliothèque (publique, ou privée avec une clé d'API personnelle saisie dans les Paramètres) pour personnaliser les listes.

### Les rubriques

| Rubrique | Contenu |
| --- | --- |
| **Pour vous** | Tout le catalogue classé d'après vos goûts (temps de jeu et étiquettes) ; sans temps de jeu, d'après les avis |
| **Grosses remises**, **Mieux notés**, **Nouveautés** | Les plus fortes remises, les jeux les mieux notés, les promos récentes |
| **À offrir** | Vos jeux en promo, pour les offrir |
| **Suivis** | Les jeux que vous suivez (cœur), en promo cette semaine |
| **Ma liste de souhaits Steam en promo** | Votre liste de souhaits Steam (elle doit être publique) |
| **Tout** | Tout le catalogue de la semaine : recherche, alphabet, tris (remise, prix, avis, nom), étiquettes (3 au plus), prix maximum, remise minimale |

Les badges **Nouveau**, **Dernier jour** et **Se termine bientôt** repèrent les promos à ne pas rater. Les jeux masqués disparaissent des listes (Paramètres pour les réafficher) ; le contenu adulte est masqué par défaut.

### La fiche d'un jeu

Une galerie de captures et de trailers, le prix et la remise, et un **graphique de prix** (26 semaines au plus : prix, prix normal, plus bas relevé). Il reflète les relevés de ce serveur, pas l'histoire complète du prix sur Steam.

### Historique

Les semaines passées, avec leurs promos, pour comparer.

### Alertes quotidiennes

Activez les notifications **sur chaque appareil** voulu, puis choisissez dans les Paramètres : jeux suivis, liste de souhaits, jeux proches de vos goûts. Un seul résumé par jour, à l'heure de votre choix (heure de Paris). Vos jeux déjà possédés ne sont jamais signalés. Les appareils connectés se gèrent dans les Paramètres.

### Pays, devises, langues

Neuf devises (FR, US, GB, CA, AU, CH, PL, BR, JP), à choisir dans la barre du haut. Interface en français ou en anglais. Les noms des jeux viennent de Steam (français pour la France, anglais ailleurs).

### Installer sur l'appareil

L'application est une PWA : utilisez « Installer » du navigateur ou le bouton des Paramètres. Les dernières listes lues restent consultables hors connexion.

## Fonctionnement

Le serveur relève lui-même le catalogue des promotions (de -1 % à -100 %) avec sa clé d'API Steam, toutes les 5 heures (heure de Paris) et par pays, puis garde l'historique. Chaque compte est classé à partir de ce catalogue partagé. Les tests n'appellent jamais Steam.

## Installer son propre serveur

Il faut un VPS avec **Docker et Docker Compose**, un nom de domaine (HTTPS) et une [clé d'API Steam](https://steamcommunity.com/dev/apikey). Rien d'autre n'est à installer.

    git clone git@github.com:AtiCommunity/application_steampromotracker.git
    # puis suivre le guide : création du .env, tests, démarrage
    docker compose up -d --build

Les clés ne vont que dans le fichier `.env` du serveur, jamais dans le dépôt.

| Guide | Sujet |
| --- | --- |
| [docs/serveur.md](docs/serveur.md) | Installation pas à pas, mises à jour, sauvegardes, retour en arrière, aperçus de liens, instance de test privée |
| [docs/serveur.md](docs/serveur.md#données-fictives-du-test) | Serveur de test en **mode démo** (`DEMO_DATA=1`, `compose.test.yaml`) : jeux fictifs, aucun appel à Steam |
| [docs/essai-steam.md](docs/essai-steam.md) | Vérifier les réponses réelles de Steam (liste de souhaits, médias), commandes lancées par vous |
| [docs/ci.md](docs/ci.md) | Vérifications automatiques et versions |

## Développer

Node 26 et une base PostgreSQL jetable (`TEST_DATABASE_URL`).

    npm test                          # sans base
    npm run test:all                  # avec base
    npm run typecheck
    npm run build -w @soldes/web
    npm run e2e -w @soldes/web        # essais de navigateur

Structure : `server/` (API, collecte, notifications), `web/` (application React), `docs/` (guides, conceptions, plans). Les règles du projet sont dans [CLAUDE.md](CLAUDE.md) ; l'historique des versions dans [CHANGELOG.md](CHANGELOG.md).
