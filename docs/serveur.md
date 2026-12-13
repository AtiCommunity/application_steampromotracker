# Installer le serveur sur le VPS

Rien d'autre que Docker et Docker Compose n'est à installer. Toutes les commandes se lancent dans le dossier du projet. Si Docker exige `sudo`, ajoutez-le devant.

Les clés et mots de passe ne vont que dans le fichier `.env` du VPS. Ne les collez ni dans la conversation ni dans un fichier versionné.

## 1. Avant de commencer

- **Un nom de domaine ou un sous-domaine** (par exemple `soldes.exemple.fr`), avec un enregistrement DNS de type `A` vers l'adresse IPv4 du VPS (et `AAAA` seulement si l'IPv6 du VPS fonctionne). Les notifications et la connexion exigent HTTPS.
- **Les ports 80 et 443 libres** et ouverts dans le pare-feu. Cette commande ne doit rien afficher :

      sudo ss -tlnp | grep -E ':(80|443) '

  Si un autre serveur web les occupe, ne lancez pas Caddy : il faudra d'abord décider lequel les garde.
- **Une clé d'API Steam** pour le serveur : https://steamcommunity.com/dev/apikey. N'utilisez pas celle écrite dans la tâche planifiée « Promos Steam » : remplacez-la.

## 2. Récupérer le code

Tant que la 1.0 n'est pas fusionnée, `main` ne contient pas encore l'application : pour l'essayer, remplacez `main` par `feat/barre-navigation` dans les commandes ci-dessous.

Sur un serveur déjà installé, ne suivez pas cette section : suivez « Passer à la version 1.0 ».

Le dépôt a été renommé. Dans un clone existant, indiquez la nouvelle adresse :

    git remote set-url origin git@github.com:AtiCommunity/application_steampromotracker.git
    git fetch
    git switch main
    git pull --ff-only

Si Git refuse à cause de captures non suivies dans `server/test/fixtures/real/`, déplacez-les d'abord :

    mkdir -p ~/captures-sauvegarde
    mv server/test/fixtures/real/*.json ~/captures-sauvegarde/

Sans Git sur le VPS, téléchargez le ZIP de la branche et copiez-le sous un **nouveau** nom de dossier. Le nom du dossier décide du nom des volumes Docker : ensuite, mettez à jour le code **dans ce même dossier**, ou la base paraîtrait vide.

## 3. Créer le fichier `.env` (une seule fois)

    grep -q '^POSTGRES_PASSWORD=.' .env && echo ".env contient déjà les secrets : passez à la suite sans relancer secrets"

Si rien ne s'affiche en dehors d'une éventuelle erreur « No such file » (fichier absent, vide ou sans mot de passe, par exemple après une commande interrompue) :

    docker compose build server
    (umask 077; docker compose run --rm --no-deps -T server node src/admin.ts secrets >> .env)
    chmod 600 .env

La commande écrit quatre lignes directement dans le fichier, sans les afficher. Ajoutez ensuite ces trois lignes avec un éditeur (`nano .env`), complétées (les noms figurent dans `.env.example`) :

    SITE_ADDRESS=soldes.exemple.fr
    BASE_URL=https://soldes.exemple.fr
    STEAM_SERVER_KEY=

Vérifiez que la commande a réussi : `grep -c '=.' .env` doit répondre au moins `4` avant vos trois lignes.

- **Ne relancez jamais `secrets` sur un serveur déjà démarré** : le mot de passe de la base est fixé à sa première création, et une nouvelle `ENCRYPTION_KEY` rendrait les clés personnelles illisibles.
- **Sauvegardez `.env` hors du VPS**, dans un gestionnaire de mots de passe. Perdre `ENCRYPTION_KEY` oblige chacun à ressaisir sa clé ; changer les clés `VAPID` oblige à réactiver les notifications.
- Une variable du même nom déjà définie dans le terminal passe avant `.env`. Après l'essai Steam, faites `unset STEAM_SERVER_KEY STEAM_TEST_ID STEAM_TEST_KEY`.

## 4. Tester, puis démarrer

    docker compose build tests
    docker compose run --rm tests
    docker compose --profile tests rm -sf db-test

Les tests utilisent une base jetable et n'appellent ni Steam ni un service de notification. Tous doivent réussir. Puis :

    docker compose up -d --build
    docker compose ps
    docker compose logs --tail 50 server caddy

Vérification : `https://votre-domaine/api/health` répond `{"ok":true}`. Le certificat HTTPS peut demander une minute.

| Symptôme | Cause probable |
| --- | --- |
| `server` redémarre en boucle, journal `Configuration : …` | La ligne nommée de `.env` manque ou est mal recopiée |
| `server` redémarre, journal `ENCRYPTION_KEY ne correspond pas` | La clé n'est pas celle de la première installation : remettez-la (voir plus bas si elle est perdue) |
| `db` ne devient pas saine, journal citant `POSTGRES_PASSWORD` | `.env` absent ou sans mot de passe |
| `Démarrage impossible : error 28P01` (mot de passe refusé) | Le mot de passe de la base est celui de sa création : remettez l'ancien |
| Pas de certificat, erreurs dans le journal de `caddy` | DNS pas encore à jour, ou port 80 ou 443 fermé |

Si `ENCRYPTION_KEY` est définitivement perdue : mettez-en une nouvelle dans `.env`, puis lancez la commande ci-dessous. Elle efface les clés personnelles enregistrées (chacun devra ressaisir la sienne) ; comptes et historique restent.

    docker compose run --rm server node src/admin.ts key:reset --confirm
    docker compose up -d

## 5. Créer votre compte

Ouvrez le site et touchez **Se connecter avec Steam** : la première connexion crée votre compte, sans code ni autre étape. Il n'y a aucun plafond d'inscriptions. Le serveur relève seul, avec sa clé, le catalogue des promotions : une fois toutes les 5 heures (heure de Paris) et par pays, pour les seuls pays des comptes actifs. Chaque compte est ensuite classé à partir de ce catalogue ; il ne demande à Steam que sa bibliothèque, avec la clé du serveur, ou avec sa clé personnelle si elle est privée. Surveillez le nombre de comptes avec `account:list`. La première liste arrive en une minute environ : l'écran se met à jour seul pendant trois minutes, ensuite touchez **Actualiser**. Suivez les relevés du catalogue (`catalogue FR`) et les classements (`classement du compte`), avec leur durée :

    docker compose logs -f server

Autres commandes (`docker compose exec server node src/admin.ts …`, ou `spt …`, voir « Statistiques et modération ») : `admin:link`, `account:list`, `account:disable <id>`, `account:enable <id>`, `push:test <id du compte>`, `diagnose:foryou [id du compte]`.

## 6. Essais à faire

Les essais automatiques utilisent une fausse API et simulent les notifications : ce qui suit ne peut être vérifié que sur de vrais appareils.

Sur le serveur, une fois :

- [ ] HTTPS valide, sans avertissement.
- [ ] Premier relevé du catalogue puis premier classement d'un compte : noter leurs durées (lignes `catalogue FR` et `classement du compte`) ; les images s'affichent. En cas d'échec, notez la ligne du journal.
- [ ] Comparer cinq jeux (prix et remise) avec la boutique Steam.
- [ ] Devises : choisir tour à tour GB, CA, AU, CH, PL, BR et JP dans les réglages. Pour chacune, le relevé `catalogue XX` réussit (noter sa durée) et cinq prix sont ceux de la boutique de ce pays. Le yen (JP) est le point à surveiller : il n'a pas de centimes.
- [ ] Passage planifié de 5 h (heure de Paris) : une ligne `catalogue FR` puis une ligne « ok » par compte dans le journal.
- [ ] Filtre de contenu adulte : vérifier les numéros d'étiquettes de `server/src/selection/adult.ts` (12095 Sexual Content, 6650 Nudity, 24904 NSFW, 9130 Hentai) avec `SELECT id, name FROM tags WHERE id IN (12095, 6650, 24904, 9130) AND language = 'english';`, puis constater que ces jeux disparaissent des listes (réglage activé par défaut dans **Paramètres**).
- [ ] `docker compose restart` : les données sont toujours là et le journal ne montre pas de seconde collecte.

Sur Android, Windows et Omarchy (et sur Safari ou Samsung Internet si vous en disposez) :

- [ ] Affichage : liste, fiche d'un jeu, historique, paramètres ; aucun défilement horizontal, rien de coupé.
- [ ] Installation (bouton dans **Paramètres**, ou menu du navigateur), puis ouverture depuis l'icône.
- [ ] **Connexion Steam dans l'application installée** : le passage par Steam doit revenir dans l'application, connecté. S'il s'ouvre ailleurs ou ne revient pas, notez le navigateur et ce qui s'est passé.
- [ ] Hors connexion : après une visite, coupez le réseau et rouvrez ; la semaine s'affiche avec « Hors connexion ».
- [ ] Déconnexion (Paramètres, bloc « Compte Steam » : « Se déconnecter », puis confirmation) hors connexion : plus aucun jeu à l'écran, même après réouverture.
- [ ] **Activer les notifications**, **Envoyer une notification de test**, puis l'appui sur la notification ouvre l'application.
- [ ] **Notifications par appareil** : dans **Paramètres, Notifications**, « Activer les notifications » ouvre une fenêtre d'aide adaptée à l'appareil (iPhone : installer le site sur l'écran d'accueil, sans bouton d'activation ; Android : laisser le navigateur actif en arrière-plan ; ordinateur : le navigateur doit rester lancé). « Activer maintenant » déclenche la demande d'autorisation du navigateur. Rien ne s'active tout seul. Le lien « Aide pour les notifications » rouvre la fenêtre.
- [ ] **Appareils connectés** (Paramètres) : une ligne par session ouverte, avec son nom, « Cet appareil », l'état des notifications (activées, désactivées, non activées). **Désactiver / Réactiver les notifications** agit sur un autre appareil ; **Déconnecter** (avec confirmation) ferme sa session, qui devra se reconnecter avec Steam. L'appareil courant se déconnecte par « Se déconnecter » (Compte).
- [ ] **Envoi sur plusieurs appareils** : le résumé arrive sur tous les appareils activés en même temps. Si un appareil échoue alors qu'un autre reçoit, il reçoit le même message à la reprise (toutes les heures, jusqu'à 24 h).
- [ ] Même test page fermée (sur PC, navigateur en marche) : fermez la page sur l'appareil, puis lancez sur le VPS la commande ci-dessous, avec le numéro donné par `account:list`.

      docker compose exec server node src/admin.ts push:test <numéro>

Pour les cinq améliorations de la 1.0 (rien de tout cela n'a été essayé sur de vrais appareils) :

- [ ] Filtres : choisir une étiquette puis un prix maximum dans **Tout** : « Jeux : N » baisse ; les retirer ramène la liste entière.
- [ ] Suivre un jeu : il apparaît dans **Suivis** ; masquer un jeu : il disparaît des listes et se réaffiche depuis **Paramètres**, « Jeux masqués ».
- [ ] Fiche d'un jeu : la courbe de prix et « plus bas relevé depuis le … » s'affichent (la mention ne parle que des relevés de ce serveur).
- [ ] **Ma liste de souhaits Steam en promo** : voir « Contrôler la liste de souhaits » ci-dessous.
- [ ] Alertes : voir « Contrôler les alertes » ci-dessous.

Pour la barre de navigation (version 1.0) :

- [ ] Au téléphone : la marque et les trois liens sont en haut ; en défilant, les trois liens restent.
- [ ] Sur grand écran, sur la Semaine : la barre des catégories reste en haut quand on défile.
- [ ] Application installée sur un téléphone à encoche : rien ne passe sous l'encoche, avant et après défilement.
- [ ] Le nouveau nom et la nouvelle icône apparaissent (onglet, application installée, notification de test).

Pour le filtre **Remise** (il n'est plus dans **Paramètres**) :

- [ ] Sur l'accueil de la Semaine puis dans un onglet, choisir « 80 % et plus » : les jeux sous 80 % disparaissent, le filtre reste choisi au clavier (Tab, flèches).
- [ ] L'historique compte moins de jeux et une ligne dit que les nombres sont filtrés ; remettre « 1 % et plus » : tout revient.
- [ ] Avec un deuxième appareil connecté au même compte : après un rechargement, il montre la même remise.
- [ ] Un filtre qui masque tout le dit sur l'accueil et dans les onglets, et peut être baissé depuis la même place.
- [ ] Hors connexion, le filtre est grisé.
- [ ] Un compte qui avait réglé la remise avant la 1.0 la retrouve dans le filtre ; à la collecte suivante, « Pour vous » est composé à partir de 50 % (le catalogue, lui, contient toutes les promos).

Pour les catégories, après la première collecte qui suit leur installation :

- [ ] L'accueil montre toutes les rubriques (Pour vous, Mieux notés, Grosses remises, Nouveautés, À offrir, Ma liste de souhaits Steam en promo, Suivis ; une rubrique du compte sans jeu se réduit à son explication) ; la barre ne garde que **Accueil** et **Tout** ; « Tout voir » ouvre la rubrique avec « ← Accueil » ; le rang de **Mieux notés** continue d'une page à l'autre (51 en haut de la page 2) ; **Mieux notés** et **Grosses remises** sont dans l'ordre attendu.
- [ ] La collecte réussit ; noter sa durée.
- [ ] Au téléphone : les onglets défilent, l'onglet ouvert reste visible, un jeu ouvre la fiche et le bouton retour revient à la liste au même endroit.
- [ ] Sur un écran d'au moins 1100 px de large : dans un onglet, choisir un jeu l'affiche à droite.
- [ ] Les vraies images des jeux ne sont ni déformées ni rognées, y compris le grand jeu de l'accueil.
- [ ] Hors connexion, après une visite : passer d'un onglet à l'autre fonctionne.

Pour **À offrir** et **Tout** (après le premier classement de votre compte) :

- [ ] **À offrir** montre vos jeux possédés qui sont en promo ; le filtre de remise s'applique. Comparer deux jeux avec la boutique.
- [ ] Chaque onglet (**Pour vous**, **Mieux notés**, **Remises**, **Nouveautés**, **Tout**) montre 50 jeux, « Jeux : N » et une pagination (Précédent, numéros, Suivant, « Page X sur Y ») ; la barre **Première lettre** (Tous, 0-9, A–Z, #) ne garde que les jeux dont le nom commence par la lettre choisie, et repart de la page 1. Aucun de vos jeux n'y figure (sauf dans **À offrir**).
- [ ] La recherche ignore majuscules et accents (« epopee » trouve « Épopée ») ; `100%` et `a_b` se cherchent tels quels.
- [ ] Hors connexion, un onglet déjà ouvert garde les pages déjà lues (10 au plus) ; une page jamais lue affiche « Pas de connexion au réseau. » ; un onglet jamais ouvert le dit.
- [ ] Actualiser plus de 60 fois dans la minute affiche « Trop d'essais : attendez une minute ».
- [ ] Cascade d'apparition : les six premières cartes d'une liste montent l'une après l'autre, pas les suivantes.
- [ ] Mouvements réduits (réglage du système) : plus aucune animation.
- [ ] Barre du haut sans `backdrop-filter` (navigateur ancien) : opaque et lisible.
- [ ] Focus clavier visible sur la catégorie active et sur les boutons.

Sur certains Chromium sans services Google (souvent le cas sous Linux), l'abonnement aux notifications échoue : essayez avec Firefox ou Chrome et notez le résultat.

### Navigateurs

Ne remplir qu'avec des essais réellement faits.

| Navigateur | Application | Remarque |
| --- | --- | --- |
| Chrome sous Linux, dans l'atelier | essayé (automatique) | Fausse API, notifications simulées |
| Chrome ou Edge sous Windows | non essayé | |
| Chrome sous Android | non essayé | La page provisoire y avait reçu des notifications |
| Samsung Internet | non essayé | |
| Firefox (Linux, Windows) | non essayé | Moteur de Playwright absent de l'atelier |
| Navigateur d'Omarchy (Chromium) | non essayé | |
| Safari (macOS, iPhone, iPad), WebKit | non essayé | Moteur de Playwright absent de l'atelier |

### Essais de navigateur automatiques

Ils utilisent une fausse API : ni Steam, ni votre base, ni vos clés. La première construction télécharge une image volumineuse (plusieurs gigaoctets avec ses trois navigateurs) ; elle n'a pas encore pu être construite ni essayée.

    docker compose --profile e2e run --rm --build e2e

Pour libérer la place ensuite : `docker image rm soldes-steam-navigateurs`.

## Passer de la page provisoire à l'application

L'application est sur la branche `feat/application-web`. La base et le fichier `.env` ne changent pas.

Si vous attendez encore la ligne d'une collecte planifiée dans le journal, relevez-la **avant** : reconstruire le serveur efface son journal.

    docker compose logs -t server | grep "collecte du compte"

Puis :

    git fetch
    git switch feat/application-web
    git pull --ff-only
    docker compose run --rm --build tests
    docker compose --profile tests rm -sf db-test
    docker compose up -d --build

Sur un appareil qui utilisait la page provisoire : rechargez **deux fois**, puis dans **Paramètres**, envoyez une notification de test **sans réactiver**. Si le bouton **Activer les notifications** est proposé à la place, notez-le : l'abonnement n'a pas été conservé.

Revenir à la version précédente :

    git switch feat/serveur
    docker compose up -d --build

## Passer aux catégories

Les catégories (**Pour vous**, **Mieux notés**, **Grosses remises**, **Nouveautés**) sont sur la branche `feat/categories-semaine`. Le fichier `.env` ne change pas. La base reçoit trois colonnes au démarrage.

Cette section part de l'application, branche `feat/application-web` : le retour décrit plus bas y revient. Vérifiez avec `git branch --show-current`. Si la réponse est `feat/serveur`, suivez d'abord « Passer de la page provisoire à l'application » et vérifiez que l'application fonctionne ; sinon, un retour vous mènerait à une version jamais lancée sur votre VPS.

1. Notez la ligne de la dernière collecte (sa durée servira de comparaison, et reconstruire le serveur efface son journal) :

       docker compose logs -t server | grep "collecte du compte"

2. **Sauvegardez la base** (le fichier contient des données personnelles : gardez-le privé), puis vérifiez qu'il n'est pas vide :

       (umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-avant-categories.sql)
       ls -l ~/soldes-avant-categories.sql

3. Récupérez la branche et lancez les tests. Ne continuez que s'ils réussissent :

       git fetch
       git switch feat/categories-semaine
       git pull --ff-only
       docker compose run --rm --build tests
       docker compose --profile tests rm -sf db-test

4. Démarrez, puis vérifiez que `https://votre-domaine/api/health` répond `{"ok":true}` :

       docker compose up -d --build
       docker compose ps
       docker compose logs --tail 50 server

Rechargez ensuite l'application **deux fois** sur chaque appareil.

Les semaines déjà collectées montrent des catégories construites à partir des seuls jeux qui avaient été gardés, et l'application le signale. Les catégories complètes arrivent à la **collecte suivante** (5 h, heure de Paris). Notez alors sa durée avec la commande de l'étape 1 et comparez-la à la précédente (environ 30 s au premier essai).

Revenir à la version précédente, sans restaurer la base (essayé dans l'atelier avec les tests, pas sur le VPS) :

    git switch feat/application-web
    git pull --ff-only
    docker compose up -d --build

Après un retour, la grille de l'ancienne version montre aussi les jeux entrés par les classements, pour les semaines collectées entre-temps.

## Passer à la version 1.0

La version 1.0 réunit tout ce qui précède : application, catégories, barre de navigation et nouveau nom, **Steam Promo Tracker**. Depuis n'importe quelle version déjà installée, suivez seulement cette section. Le fichier `.env` et le dossier du projet restent les mêmes. **La base, elle, est recréée** : la 1.0 n'a pas de migration, elle refait la structure de la base (étape 4 ci-dessous), y compris les tables `game_marks` (jeux suivis et masqués), `wishlists` (listes de souhaits) et `alerts` (alertes à envoyer) et de nouvelles colonnes de `accounts` (réglages des alertes), toutes dans `001_init.sql`. **Faites d'abord la sauvegarde `pg_dump` de l'étape 3.** Vos comptes, leurs notifications et leurs clés personnelles sont donc perdus : chacun se reconnecte avec Steam (le compte se crée tout seul), réactive ses notifications et ressaisit sa clé personnelle s'il en avait une. Les listes se reconstruisent à la première collecte. Sans cela, le serveur refuse de démarrer sur l'ancienne base et l'écrit dans son journal.

1. **Notez votre point de départ** (le retour en arrière y mène) : le nom de la branche et le commit, que ces commandes affichent.

       git branch --show-current
       git rev-parse --short HEAD

2. Notez la ligne de la dernière collecte : reconstruire le serveur efface son journal.

       docker compose logs -t server | grep "collecte du compte"

3. **Sauvegardez la base** (le fichier contient des données personnelles : gardez-le privé), puis vérifiez qu'il n'est pas vide :

       (umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-avant-1.0.sql)
       ls -l ~/soldes-avant-1.0.sql

4. **Recréez la base** (étape propre à la 1.0 : à lire avant de taper). Arrêtez les services, trouvez le volume de la base, puis supprimez **celui-là seul** : jamais `docker compose down -v`, qui efface aussi les certificats HTTPS.

       docker compose down
       docker volume ls --filter name=pgdata
       docker volume rm <le nom affiché, qui se termine par pgdata>

   La sauvegarde de l'étape 3 reste, au cas où.

5. Récupérez le code. **Pour essayer la 1.0 avant sa fusion**, prenez sa branche :

       git fetch
       git switch feat/pour-vous-gouts
       git pull --ff-only

   **Une fois la 1.0 fusionnée**, prenez `main`. Avant la fusion, `main` ne contient pas encore l'application : ne vous y placez pas.

       git fetch
       git switch main
       git pull --ff-only

6. Lancez les tests. Ne continuez que s'ils réussissent :

       docker compose run --rm --build tests
       docker compose --profile tests rm -sf db-test

7. Démarrez, puis vérifiez que `https://votre-domaine/api/health` répond `{"ok":true}` :

       docker compose up -d --build
       docker compose ps
       docker compose logs --tail 50 server

Rechargez ensuite l'application **deux fois** sur chaque appareil, envoyez une notification de test **sans réactiver**, puis faites les essais de la section 6. Après la recréation de la base, aucune liste n'existe avant le premier relevé du catalogue et le premier classement du compte : ils partent une minute après la première connexion. Suivez-les avec `docker compose logs -t server | grep -E "catalogue|classement du compte"`.

Chaque étape du classement d'un compte écrit sa durée (jamais de clé ni d'identifiant Steam) : `docker compose logs -t server | grep "classement du compte"` donne par exemple `classement du compte 3 : catalogue (4210 promos) 0.4 s`, `bibliothèque (812 jeux) 1.4 s`, `liste de souhaits (35 jeux) 0.9 s` (ces deux lectures partent ensemble : leurs durées se chevauchent), `étiquettes lot 1/9 (100 jeux) 1.1 s`…, `envies`, `calcul « Pour vous »`, `enregistrement` et `total`. Pour une première connexion, additionnez les lots d'étiquettes : c'est en général l'étape la plus longue.

**Application déjà installée** : son nouveau nom et sa nouvelle icône peuvent tarder, ou demander de la désinstaller puis de la réinstaller. Dans ce cas, il faut se reconnecter et **réactiver les notifications**.

Revenir à la version précédente, sans restaurer la base, avec le commit noté à l'étape 1 (essayé dans l'atelier avec les tests, pas sur le VPS) :

    git switch --detach <commit ou étiquette notée avant la mise à jour>
    docker compose up -d --build

Pour reprendre ensuite les mises à jour, replacez-vous sur une branche avec `git switch`. Gardez la sauvegarde de l'étape 3 : la base d'avant la 1.0 ne se relit qu'avec une version d'avant la 1.0.

### Contrôler les alertes

La table `push_subscriptions` porte `enabled`, `retry_payload`, `retry_at` et `retry_until` ; la table `sessions` porte `id`, `device_name` et `last_seen_at` (migrations `002` et `003`, appliquées au démarrage). Le résumé n'est envoyé qu'aux appareils `enabled` dont la session n'a pas expiré.

Les alertes sont préparées à chaque classement d'un compte (table `alerts`), puis envoyées en **un seul résumé par jour et par compte**, à l'heure choisie dans **Paramètres** (heure de Paris, 18 h par défaut), si le compte a un appareil abonné. Une alerte par jeu et par semaine ; jamais pour un jeu que vous possédez. L'envoi est « au moins une fois » : après un plantage entre l'envoi et son enregistrement, le résumé peut arriver deux fois.

- [ ] Dans **Paramètres**, activer les notifications, cocher « jeux suivis » et choisir une heure proche (par exemple l'heure suivante), après avoir suivi un jeu en promo. À cette heure, au passage du planificateur, un seul résumé arrive.
- [ ] Journal : `docker compose logs -t server | grep "résumés envoyés"` donne une ligne `résumés envoyés : N message(s) pour M compte(s)` ; `docker compose logs -t server | grep "en échec"` montre `résumé du compte <numéro> en échec (<nom de l'erreur>)` pour un compte dont l'envoi a échoué (les autres comptes continuent).
- [ ] Base (lecture seule) : les alertes en attente et envoyées.

      docker compose exec db psql -U soldes -d soldes -c "SELECT account_id, appid, kind, week_start, discount_pct, sent_at FROM alerts ORDER BY created_at DESC LIMIT 20"

  `sent_at` vide = pas encore envoyée ; les alertes de plus de 7 jours sont supprimées à chaque passage. Un résumé du jour est aussi lisible dans `accounts.last_digest_at`.
- [ ] Un deuxième appel dans la même journée n'envoie rien de plus. Au moment de l'envoi, les alertes devenues sans objet (jeu masqué, plus suivi, type coupé, promo finie) sont closes sans message. Si tous les envois échouent, le compte n'est pas retenté avant une heure (`accounts.digest_attempt_at`).

### Contrôler la liste de souhaits

La liste de souhaits est lue à chaque classement d'un compte (table `wishlists`). **Le point d'accès et la forme de la réponse de Steam n'ont jamais été vérifiés** : lancez d'abord la commande de contrôle de [essai-steam.md](essai-steam.md), « Vérifier la liste de souhaits (à lancer par vous) », et rapportez le résultat. Tant qu'elle n'a pas réussi, la lecture échoue sans gravité et le classement continue.

- [ ] Après un classement, l'état lu par le serveur (lecture seule) :

      docker compose exec db psql -U soldes -d soldes -c "SELECT account_id, collected_at, wishlist_state FROM collections ORDER BY collected_at DESC LIMIT 5"

  `ok` : liste lue ; `stale` : panne ou forme inconnue cette fois, l'ancienne liste sert ; `private` : liste privée, vide ou jamais lue (la liste gardée est alors effacée) ; `none` : aucune collecte.
- [ ] **Ma liste de souhaits Steam en promo** montre les jeux en promo de la liste (les promos terminées en dernier) ; avec une liste privée, un message l'explique.

**Pas essayé** : une vraie liste de souhaits (publique, privée, vide), et les résumés sur de vrais appareils (Android, Windows, Omarchy).

## Accueil ouvert aux visiteurs (sans connexion Steam)

Sans session, le site ne montre plus de page de connexion : il ouvre un aperçu de l'accueil (Grosses remises, Mieux notés, Nouveautés), avec un bandeau fermable et un bouton « Se connecter avec Steam » dans l'en-tête. Conception : `docs/superpowers/specs/2026-12-05-accueil-visiteur-design.md`.

- Route publique, en lecture seule : `GET /api/public/home?country=FR&locale=fr`. Sans cookie, sans donnée de compte, 60 lectures par minute et par adresse, gardée 5 minutes (`cache-control: public, max-age=300`).
- Le catalogue d'un pays n'est collecté que s'il a un compte actif : un visiteur ne peut choisir que parmi les pays qui ont un relevé. Un pays sans relevé retombe sur FR, puis US.
- Règles fixes du visiteur : contenu adulte masqué, remise minimale 50 % sur l'accueil.
- « Tout » est ouvert au visiteur (`GET /api/public/games`, `GET /api/public/tags`, 60 lectures par minute et par adresse, catégories all, news, discounts, topRated) : tris par remise, prix, avis, nom ; recherche, lettre, étiquettes, prix maximum ; toutes les remises (dès 1 %). L'Historique est ouvert aussi : `GET /api/public/weeks` (semaines relevées au pays choisi, avec le nombre de jeux visibles), le paramètre `week` (un lundi relevé, sinon 404) de `home`, `games` et `tags`, et `GET /api/public/games/:appid/history` (courbe de prix, 26 semaines). Tout dérive du catalogue partagé, pas des collectes du compte (l'Historique d'un compte connecté, lui, ne montre que les semaines où le compte a une collecte, car ses nombres excluent ses jeux possédés et masqués). Refusés : tri « Recommandé » et catégories du compte (forYou, gifts, followed, wishlist), pour pousser à la connexion.
- Pays, langue et fermeture du bandeau sont gardés sur l'appareil (clés `visiteur:*`) ; le bandeau revient après 7 jours.
- À essayer : ouvrir le site en navigation privée (aperçu, croix, « Tout » à cadenas, changement de pays et de langue), puis se connecter avec Steam.

## Pays par défaut, collecte étalée et budget d'appels Steam

- **Pays par défaut** : un visiteur sans réglage voit le magasin du pays de son IP (un des pays gérés), sinon FR si son navigateur est en français, sinon US. Un compte Steam reçoit à sa première connexion le pays de son profil Steam s'il est public (`loccountrycode`), sinon celui de l'IP, sinon FR. Dans tous les cas, le pays reste modifiable à tout moment dans la barre du haut ; la langue aussi. L'API publique de Steam ne donne ni le pays du magasin ni le moyen de paiement : le pays déduit n'est qu'une valeur de départ.
- **Géolocalisation** : base locale db-ip « Country Lite » (licence CC BY 4.0, [db-ip.com](https://db-ip.com)), téléchargée à la construction de l'image (`deploy/geoip.mjs`), aucun appel réseau à l'exécution, aucune IP gardée. Si le téléchargement échoue, le site garde le pays de la langue (voir le journal de construction). Pour la mettre à jour, reconstruire l'image sans cache, une fois par mois : `docker compose build --no-cache server`.
- **Magasins** : un par grille de prix (devise), pas un par pays : 39 (liste dans `server/src/catalog/stores.ts` et `web/src/stores.ts`, gardées identiques par un essai). Les pays qui partagent une grille lisent le magasin représentant (zone euro hors France → `DE`, euro en anglais ; Liechtenstein → CH…). Un pays sans grille propre (ex. l'Argentine) n'a pas de pays déduit : repli FR/US. **À vérifier avec le relevé du catalogue (`docs/essai-steam.md`)** : que Steam rende bien un catalogue par magasin (le yen, le won et les devises sans centimes sont à regarder). Un magasin qui ne rend rien échoue seul, sans gêner les autres. Ordre de grandeur : 20 à 30 appels par magasin et par jour, soit environ 800 à 1 200 appels par jour ; la base du catalogue est environ 4 fois plus grosse qu'avec 9 pays (voir « Surveiller le volume »).
- **Collecte étalée** : le catalogue de chaque magasin est collecté chaque jour, à 5 h pour le premier puis décalé (24 h réparties entre les magasins), un à la fois. Les comptes sont classés au créneau de leur pays. `COLLECT_COUNTRIES` (ex. `FR,US`) réduit la liste sans toucher au code.
- **Budget d'appels Steam** : tous les appels du serveur sont comptés par jour (UTC) et par usage (`catalogue`, `comptes`, `fiches`). Plafond par défaut 30 000 par jour (Steam tolère environ 100 000), changeable avec `STEAM_DAILY_CALLS`. Les usages secondaires s'arrêtent à la moitié du plafond ; au plafond, les appels sont suspendus jusqu'au lendemain (traité comme une panne de Steam). Le journal annonce 50 %, 80 % et l'arrêt. Voir l'usage : `spt` → `node src/admin.ts steam:calls`.
- **Noms de jeux par langue** : le nom d'un jeu s'affiche dans la langue d'interface du lecteur (Steam rend le nom dans la langue demandée, l'anglais si l'éditeur n'a pas traduit) ; sans nom lu, le nom du catalogue du pays sert. Ils sont lus après chaque collecte, **une fois par jeu et par langue** (pas par pays), seulement pour le français, l'anglais et les langues vues depuis 30 jours (comptes et visiteurs, table `used_languages`), 100 jeux par appel, au plus 300 appels par passage. Usage `noms`, **priorité basse** : arrêt dès que la moitié du plafond du jour est entamée. Ordre de grandeur : le premier remplissage est d'environ 2 500 appels pour 25 langues (étalé sur plusieurs collectes), ensuite 50 à 125 appels par jour (estimation, à vérifier avec `steam:calls`). Table `game_names` (migration 016). La recherche, le tri par nom et la lettre restent sur le nom du catalogue du pays.

## Mettre à jour

Les versions publiées sont sur `main`. Tant que la 1.0 n'est pas fusionnée, `main` ne contient pas encore l'application : suivez plutôt « Passer à la version 1.0 ».

    git switch main
    git pull --ff-only
    docker compose run --rm --build tests
    docker compose --profile tests rm -sf db-test
    docker compose up -d --build

## Vérifier « Pour vous » avec deux comptes

Pour juger si la liste suit bien les goûts de chacun, faites collecter deux comptes réels (la collecte de 5 h, ou un rafraîchissement depuis l'application), puis lancez, sur le VPS :

    docker compose exec server node src/admin.ts diagnose:foryou

La commande lit seulement la base : aucun appel à Steam, aucun nom ni SteamID affiché. Pour chaque compte actif, elle indique le nombre de jeux possédés, ceux avec du temps de jeu, la taille de « Pour vous » (les 50 premiers jeux du classement) et si les goûts ont servi (`goûts : oui`) ou si la liste suit les avis (`goûts : non`). Pour chaque paire de comptes, elle donne les jeux communs : deux joueurs aux bibliothèques très différentes doivent partager peu de jeux (`k` bas par rapport au plus petit des deux listes). Un compte sans collecte affiche `aucune liste`.

Pour régler les poids de « Pour vous » (voisinage, envies, signaux négatifs, réputation, remise : `server/src/selection/rank.ts`), donnez l'identifiant d'un compte :

    docker compose exec server node src/admin.ts diagnose:foryou <id du compte>

La commande recalcule le classement à partir de la bibliothèque, des marques et du catalogue gardés (sans appel à Steam) et affiche les 20 premiers jeux : identifiant du jeu, score, chaque composante (`voisinage`, `envies`, `négatif`, `réputation`, `remise`) et la raison (`played`, `liked`, `wishlist`, `taste` avec l'identifiant du jeu de référence, ou `sans raison`). Aucun nom n'est affiché. Les valeurs de départ (voisinage 50 % / envies 50 %, malus négatif 0,5, remise 0,1, diversité λ = 0,75) sont à ajuster d'après ce que vous y lisez : un jeu qui monte sans raison claire, ou un jeu attendu qui n'apparaît pas.

## Statistiques et modération (réservées à l'administrateur)

La page `/admin` montre combien de comptes et de visiteurs viennent, d'où, avec quel appareil, quelles rubriques ils lisent, et permet de désactiver un compte. Elle n'est liée à aucun compte Steam : on y entre avec un lien à usage unique, et chaque appareil autorisé est listé (onglet « Accès ») et retirable. Les autres reçoivent une 404.

1. **Une seule fois**, installer la commande `spt` : `sudo ln -s ~/docker/steampromotracker/deploy/spt.sh /usr/local/bin/spt` (adapter le dossier). `spt aide` liste les commandes (`lien`, `comptes`, `desactiver <id>`, `reactiver <id>`, `test-push <id>`, `diagnostic [id]`).
2. **Sous-domaine (production)** : créer chez OVH un enregistrement DNS `stats` vers le même VPS, puis dans `.env` : `ADMIN_HOST=stats.exemple.fr`, et `docker compose up -d`. Caddy obtient le certificat tout seul. Avec `ADMIN_HOST`, la page est servie à la racine (`/admin` n'existe alors nulle part). Sans `ADMIN_HOST` (instance de test Tailscale), la page est sur `<BASE_URL>/admin`.
3. **Autoriser un appareil** : `spt lien` affiche une adresse (`https://stats.…/#…` (ou `…/admin#…` sans `ADMIN_HOST`)) valable 10 jours et utilisable une fois ; l'ouvrir sur l'appareil l'autorise 90 jours.

Données : aucune adresse IP n'est stockée. Un visiteur du jour est une empreinte (IP + navigateur + sel du jour, effacé le lendemain), donc non recoupable d'un jour à l'autre. Les compteurs sont agrégés par jour et gardés 90 jours.

## Arrêter, sauvegarder

    docker compose down

`down` garde les données. **N'ajoutez jamais `-v`** : cela efface la base et les certificats.

Une sauvegarde automatique est prévue plus tard. En attendant, à la main (le fichier contient des données personnelles : gardez-le privé) :

    (umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-sauvegarde.sql)

Les parenthèses limitent `umask 077` à cette commande. Une ancienne version de ce guide le laissait actif dans le terminal : si vous l'aviez lancée, des fichiers reçus ensuite par `git pull` dans ce terminal peuvent être illisibles pour les autres comptes. Pour les corriger, lancez ceci puis fermez ce terminal :

    chmod -R a+rX server web deploy package.json package-lock.json

## Surveiller le volume de la base

Le catalogue et les classements sont conservés **sans limite** pour l'instant : la base ne fait que grossir. Relevez sa taille de temps en temps (lecture seule, rien n'est modifié) :

    docker compose exec db psql -U soldes -d soldes -c "SELECT pg_size_pretty(pg_database_size('soldes')) AS base"
    docker compose exec db psql -U soldes -d soldes -c "SELECT relname AS table, pg_size_pretty(pg_total_relation_size(oid)) AS taille FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace ORDER BY pg_total_relation_size(oid) DESC LIMIT 6"

Notez les chiffres avec la date : s'ils grossissent vite, il faudra décider d'une durée de conservation.

Déjà nettoyés d'eux-mêmes : les scores « Pour vous » des semaines passées, les alertes envoyées, et, toutes les heures, les sessions expirées depuis plus de 30 jours (avec leurs abonnements d'alertes) et les nonces de connexion de plus d'un jour. Le reste (catalogue, historique des prix, fiches, médias, classements) reste sans limite : l'historique des prix est une fonction du site. Si la base devient trop grosse, la durée à proposer est de **104 semaines** pour `catalog_games` et `collections`, et de **90 jours** pour `game_media` (déjà renouvelés tous les 7 jours) : décision à prendre ensemble, rien n'est supprimé avant.

## Avant d'ouvrir à d'autres personnes

Tester les bibliothèques publique et privée d'un autre compte, et publier une politique de confidentialité indiquant les données Steam conservées et le pays de stockage (conditions : https://steamcommunity.com/dev/apiterms).

## Instance de test privée (Tailscale)

But : essayer `main` (ou une branche) sur le même VPS, avec sa propre base, **sans toucher à la production** et sans que personne d'autre puisse l'ouvrir. L'instance de test n'est joignable que depuis vos appareils connectés à Tailscale, à une adresse `https://<machine>.<tailnet>.ts.net`, avec un vrai certificat HTTPS (donc connexion Steam et notifications possibles).

Comment ça marche, en bref :

- **Deux dossiers, deux projets Docker.** La production reste dans son dossier actuel, sur une version publiée. Le test vit dans un second clone, avec son propre `.env` (autres clés, autre `BASE_URL`) ; ses conteneurs, sa base et ses volumes s'appellent `soldes-test-…`. Rien n'est partagé : la production ne dépend pas du test.
- **Pas de second Caddy.** Le serveur de test n'écoute que sur `127.0.0.1:3001` du VPS (invisible d'Internet) et `tailscale serve`, qui tourne sur le VPS, le publie en HTTPS **dans le tailnet seulement**. Tailscale obtient et renouvelle seul le certificat : rien à monter dans Docker, rien à changer dans la configuration de Caddy ni de la production.
- **Aucune charge Steam.** Le test n'appelle jamais Steam : il tourne sur des données fictives (voir « Données fictives du test »). Seule la connexion Steam (OpenID) est réelle.
- **Mémoire.** Le fichier `compose.test.yaml` plafonne le serveur et la base à 512 Mo chacun, 1 processeur chacun. Avant de commencer, regardez ce qu'il reste : `free -h` doit montrer au moins 1,5 Go « available » avec la production en marche. Ensuite, `docker stats --no-stream` donne la consommation réelle.

### Ce que vous faites, une seule fois

1. **Compte Tailscale** (gratuit pour un usage personnel) : https://login.tailscale.com. Installez Tailscale sur le **VPS** (https://tailscale.com/download/linux : un script, puis `sudo tailscale up`), sur votre **PC** et sur votre **téléphone**, tous avec le même compte. Tailscale s'installe sur la machine, pas en conteneur : c'est la seule exception à la règle « rien en dehors de Docker », et elle se retire en une commande (voir « Revenir en arrière »).
2. **Nom de la machine VPS.** Dans la console (https://login.tailscale.com/admin/machines), renommez-la en un nom neutre, par exemple `soldes-test` : **les noms des machines ayant un certificat sont publiés dans un registre public** (transparence des certificats).
3. **MagicDNS puis HTTPS.** Console, page **DNS** (https://login.tailscale.com/admin/dns) : activez **MagicDNS**, puis, sous **HTTPS Certificates**, **Enable HTTPS**. Notez l'adresse complète de la machine, de la forme `soldes-test.tailXXXX.ts.net` (« `<machine>.<tailnet>` » plus bas).
4. **Un second clone, à côté de la production** (ne touchez pas au dossier de la production) :

       cd ~
       git clone git@github.com:AtiCommunity/application_steampromotracker.git soldes-test
       cd soldes-test

   `main` y est la branche de départ : c'est ce qu'on veut essayer.
5. **Le `.env` du test.** Écrivez d'abord les deux lignes qui isolent ce dossier de la production, **avant** toute commande `docker compose` (sans elles, `docker compose build` remplacerait l'image de la production) :

       printf 'COMPOSE_PROJECT_NAME=soldes-test\nCOMPOSE_FILE=compose.yaml:compose.test.yaml\n' > .env
       chmod 600 .env

   Puis suivez la section 3 « Créer le fichier `.env` » telle quelle, dans ce dossier : les commandes `docker compose build server` puis `secrets` produisent des clés **neuves**, différentes de celles de la production (ne recopiez jamais celles de la production : changer de clés `VAPID` ou `ENCRYPTION_KEY` casserait les appareils et les clés enregistrés de l'une ou de l'autre). Pour les trois lignes à ajouter, mettez :

       BASE_URL=https://<machine>.<tailnet>.ts.net
       STEAM_SERVER_KEY=…

   (pas de `SITE_ADDRESS` : Caddy ne démarre pas pour le test). Vérifiez : `docker compose config --quiet && docker compose config | grep -E 'name:|image:'` doit montrer le projet `soldes-test` et l'image `soldes-steam-serveur-test`. Si vous voyez `soldes-steam-serveur` sans `-test`, arrêtez-vous : les deux lignes du début manquent.
6. **Démarrer le test**, puis le publier dans le tailnet :

       docker compose up -d --build
       docker compose ps
       curl -s http://127.0.0.1:3001/api/health
       sudo tailscale serve --bg --https=443 http://127.0.0.1:3001
       tailscale serve status

   Depuis votre PC ou votre téléphone connecté à Tailscale : `https://<machine>.<tailnet>.ts.net/api/health` répond `{"ok":true}`. Le premier certificat peut demander une minute. Depuis un appareil **sans** Tailscale, l'adresse ne répond pas : c'est voulu.
7. **Se connecter** (Steam, depuis un appareil sur Tailscale) et vérifier la première liste comme en section 5. L'instance de test a **son propre compte** : réglages, goûts et appareils de notification sont à refaire dedans.

| Symptôme | Cause probable |
| --- | --- |
| `tailscale serve` répond que HTTPS n'est pas activé | Étape 3 : activer MagicDNS puis **Enable HTTPS** dans la console |
| `tailscale serve` ou le navigateur signale que le port 443 est pris | Publiez sur un autre port : `sudo tailscale serve --https=8443 --bg http://127.0.0.1:3001`, puis mettez `BASE_URL=https://<machine>.<tailnet>.ts.net:8443` dans le `.env` du test et lancez `docker compose up -d` |
| L'adresse ne s'ouvre pas | Appareil sans Tailscale actif, ou MagicDNS désactivé sur cet appareil |
| Erreur de certificat | Quelques minutes après l'étape 3 ; relancez la commande `serve` |
| Connexion Steam impossible | `BASE_URL` ne correspond pas à l'adresse ouverte dans le navigateur (le port inclus) |

### Données fictives du test

L'instance de test n'appelle jamais Steam : `compose.test.yaml` pose `DEMO_DATA=1`. Le serveur y fabrique lui-même environ 120 jeux fictifs (noms inventés, couvertures dessinées par le serveur), pour les 9 pays et leurs devises, sur la semaine en cours et 52 semaines d'historique (une année) : quelques milliers de lignes, quelques Mo. Tout est refait chaque jour à 5 h (Paris), avec des dates de fin relatives à « maintenant ». Étiquettes et noms de jeux sont aussi fabriqués dans les 30 langues d'interface (tables `tags` et `game_names`, textes dans `server/src/demo/langues.ts`), comme les relevés de la production. La production n'est pas concernée : sans `DEMO_DATA`, le code n'y change rien.

**Médias de la fiche** : en démo, la galerie montre des captures dessinées par le serveur (`/demo/shot/…`) et un court trailer vidéo généré (`server/src/demo/trailer.mp4`, MP4 H.264, 6 s, sans son, servi par morceaux (`Range`)) ; le rang du jeu varie les cas (aucun média, captures seules, deux trailers, dix captures pour la rangée qui défile). Le serveur de test ne lit donc jamais les vrais médias de Steam ; ceux-ci ne se vérifient qu'en production, avec la commande de `docs/essai-steam.md`.

Ce qu'on y trouve : remises de 1 à 100 %, prix à un à quatre chiffres (et en yens entiers), promos « Dernier jour », « Se termine bientôt », terminées, expirées sans que Steam l'ait confirmé, jeux « Nouveau », jeux sans avis, avec peu d'avis, sans étiquette, sans image, à contenu adulte, jamais soldés avant, soldés souvent ou au plus bas cette semaine.

Chaque semaine du catalogue fictif existe aussi pour votre compte (classement et « Pour vous » compris) : l'historique et le sélecteur de semaines montrent donc toute l'année, avec des semaines creuses et de grandes soldes (une semaine sur 13).

Votre compte reste votre **vrai compte Steam** (la connexion Steam est réelle) mais, sur le test, sa bibliothèque (25 jeux) et sa liste de souhaits (8 jeux) sont fictives et stables : « Pour vous », « À offrir », la liste de souhaits en promo et les alertes fonctionnent normalement. Le pseudo Steam n'est pas lu. Les liens « Voir sur Steam » mènent à des pages qui n'existent pas : les jeux sont inventés.

**Passer le test aux données fictives** (une fois ; les comptes, réglages et appareils du test sont perdus) :

    cd ~/soldes-test          # votre dossier de test
    git fetch && git switch <branche ou main>
    docker compose down
    docker volume ls --filter name=soldes-test     # repérez le volume de la base : soldes-test_pgdata
    docker volume rm soldes-test_pgdata            # JAMAIS le volume sans « test » dans son nom
    docker compose up -d --build
    docker compose logs -t server | grep "mode démo"

Si la durée de l'historique change dans une nouvelle version, recréez le volume de la même façon : les semaines manquantes ne s'ajoutent qu'au prochain relevé de 5 h.

Le serveur refuse de démarrer si la base contient déjà de vrais relevés (« recréez le volume ») : c'est voulu, les données fictives et réelles ne doivent pas se mélanger. Même garde dans l'autre sens : une base de démo ne démarre pas sans `DEMO_DATA=1`. Reconnectez-vous ensuite avec Steam, puis réactivez les notifications sur chaque appareil.

**Revenir au vrai catalogue** : retirez les deux lignes de `compose.test.yaml` (`DEMO_DATA` et `STEAM_SERVER_KEY`), recréez le volume comme ci-dessus et rajoutez la clé Steam du test dans `.env`.

### Mettre à jour le test et la production, séparément

Le test suit `main` ; la production suit une **version publiée** (étiquette `vX.Y.Z`), jamais `main` :

    # Test : dans ~/soldes-test
    git pull --ff-only
    docker compose up -d --build

    # Production : dans son dossier, seulement quand vous décidez d'une version
    git fetch --tags
    git switch --detach vX.Y.Z
    docker compose up -d --build

Les deux dossiers ont chacun leur `.env` : une commande lancée dans l'un n'agit jamais sur l'autre. Pour essayer une branche dans le test : `git fetch` puis `git switch <branche>` dans `~/soldes-test`, puis `docker compose up -d --build`. Si une migration de base casse le test, supprimez sa base (voir plus bas) : la production n'est pas concernée.

### Revenir en arrière

Du plus léger au plus complet. **La production n'est modifiée par aucune de ces étapes.**

1. **Couper l'accès (garder les données)** : `sudo tailscale serve --https=443 off`, puis dans `~/soldes-test` : `docker compose down`. L'adresse ne répond plus ; `docker compose up -d` suffit à tout rouvrir.
2. **Tout supprimer côté test** : dans `~/soldes-test`, `docker compose down` puis `docker volume ls --filter name=soldes-test` et `docker volume rm` sur les volumes **dont le nom commence par `soldes-test_`** (relisez la liste avant de supprimer : le volume de la production n'a pas `-test` dans son nom, ne le supprimez jamais). Puis `docker image rm soldes-steam-serveur-test`, et enfin supprimez le dossier : `cd ~ && rm -rf soldes-test`.
3. **Retirer Tailscale du VPS** : `sudo tailscale serve reset` (ôte toute publication), `sudo tailscale down`, puis la désinstallation du paquet (`sudo apt remove tailscale` sous Debian ou Ubuntu). Dans la console, supprimez la machine ; vous pouvez aussi désactiver **HTTPS Certificates** (page DNS). Le VPS et la production ne dépendaient pas de Tailscale : vous gardez votre accès SSH habituel (n'utilisez pas l'adresse Tailscale pour SSH tant que vous n'êtes pas sûr de vouloir la garder).

Si le test pose un problème de ressources pendant que vous cherchez : l'étape 1 libère tout de suite la mémoire.

## Aperçu des liens partagés (Discord…)

Une adresse `/?jeu=<appid>&pays=US&langue=en` reçoit, côté serveur, des balises Open Graph et Twitter (`server/src/share-preview.ts`) lues dans le catalogue partagé du pays : aucun compte, aucun appel à Steam. Sans `pays` ni `langue` : France, français, euro. Pour essayer après un déploiement : `curl -s 'https://<site>/?jeu=<appid>' | grep og:`. Discord garde un aperçu en cache : coller un lien différent (autre paramètre) pour le revoir.


## « Pour vous » : envies du moment

Le score de « Pour vous » (`selection/rank.ts`, `selection/desires.ts`) vaut 35 % goûts de fond (bibliothèque, temps de jeu en logarithme × rareté des étiquettes), 50 % envies du moment et 15 % avis. Sans aucune envie détectée, il reste à 90 % goûts de fond et 10 % avis. Les envies sont un poids de 0 à 1 par étiquette, tiré de : jeux joués ces deux dernières semaines (`playtime_2weeks`, lu par `steam/library.ts`), jeux suivis ♥ (demi-vie 30 jours), liste de souhaits (poids moyen, sans date), étiquettes filtrées dans « Tout » (table `account_interests`, 40 par compte au plus, demi-vie 14 jours). Les étiquettes épinglées valent 1, les retirées ne comptent plus nulle part (table `account_tag_choices`, 10 épinglées au plus) ; `GET`/`PUT`/`DELETE /api/me/interests` et la section « Mes envies du moment » des Réglages les gèrent, et chaque choix relance le classement du compte. Migration `007_envies_du_moment.sql`.

**À vérifier sur le VPS** : que Steam rend bien `playtime_2weeks` pour votre compte (sinon seuls ♥, souhaits, filtres et épinglages comptent). En démo, trois jeux de la bibliothèque fictive sont « joués récemment » et dix pour cent des jeux portent l'étiquette fictive « Incrémental ».

## Site vivant : signal du serveur et étiquettes à l'heure

Une page ouverte reste juste sans rechargement. Conception : `docs/superpowers/specs/2026-12-09-site-temps-reel-design.md`, plan : `docs/superpowers/plans/2026-12-09-site-temps-reel.md`. La collecte reste toutes les 5 h.

- **Étiquettes à l'heure (site seul, sans serveur)** : « Terminée » dès que la date de fin est passée (jeu grisé, à sa place), « Dernier jour » (moins de 24 h), « Se termine bientôt » (moins de 3 jours) et, dans la dernière heure, le temps restant (« 42 min »). Si la collecte suivante revoit une promo, le jeu revient comme un jeu normal. L'horloge se cale sur l'heure du serveur (message `hello` du flux).
- **Flux** `GET /api/events` (SSE, session facultative) : `hello` (heure du serveur), `collected` (une collecte de compte a réussi, ou un nouveau relevé du catalogue), `account` (un autre appareil du compte a changé ♥ / masqués, un réglage ou une envie du moment). Aucun signal ne porte de donnée personnelle. Un visiteur ne reçoit que les signaux du catalogue. 60 ouvertures par minute et par adresse, 20 flux par compte (le plus ancien est fermé au 21e), 10 flux simultanés par adresse sans session (429 au-delà) ; le flux d'un compte se ferme quand sa session disparaît (vérifiée à chaque battement de 25 s). Les ♥ et masqués se mettent à jour sur place ; le reste n'affiche qu'un bandeau flottant « Nouvelles promos · Actualiser » (rien ne bouge avant le clic). Au retour sur l'onglet ou à la reconnexion, une relecture silencieuse a lieu s'il y a du nouveau.
- **Fiche ouverte** : à chaque collecte signalée, le site relit ce seul jeu (`GET /api/weeks/:semaine/game/:appid`, ou `GET /api/public/game/:appid` pour un visiteur) et affiche une bande « Le prix a changé · Mettre à jour » ou « Cette promo n'est plus listée ».
- **Compression** : le serveur Node compresse ses réponses (`@fastify/compress`, zstd, brotli ou gzip selon l'`Accept-Encoding`, à partir de 1 Ko : page, scripts, styles, JSON ; c'est ce qui sert l'instance de test, sans Caddy). En production, Caddy ajoute `encode zstd gzip` (`deploy/Caddyfile`) sans recompresser ce que Node a déjà compressé. Le flux `/api/events` n'est jamais compressé (route à part dans Caddy, `reply.hijack()` côté Node). Après mise à jour : `docker compose up -d --build` (relance Caddy aussi). Vérifier : `curl -sI -H 'Accept-Encoding: gzip' https://VOTRE_DOMAINE/assets/<fichier>.js` doit montrer `content-encoding`, et `curl -N https://VOTRE_DOMAINE/api/events` ne doit pas en montrer.
- **Caddy** : `flush_interval -1` dans `deploy/Caddyfile`, pour que le flux ne soit pas retenu. Après mise à jour : `docker compose up -d --build` recharge aussi Caddy ; vérifier avec `curl -N https://VOTRE_DOMAINE/api/events` que `event: hello` arrive tout de suite.
- **À essayer** : deux appareils connectés au même compte ; mettre un ♥ sur l'un, il doit apparaître sur l'autre en quelques secondes. Sur le serveur de test (données fictives), le flux marche aussi ; une collecte réelle n'y a pas lieu, donc le bandeau « Nouvelles promos » se vérifie surtout en production après la collecte de 5 h. Pas encore vérifié : flux derrière Caddy et Tailscale, Firefox, WebKit, vrais appareils, Docker.

## Arrivée en un seul appel

`GET /api/home` (compte connecté, 401 sinon) rend `{ profile, weeks, week }` : exactement les réponses de `GET /api/me`, `GET /api/weeks` et `GET /api/weeks/:semaine` pour la semaine la plus récente (`week` vaut `null` sans aucune liste). Le site le lit une fois au démarrage (`session/session.ts`) et remplit sa mémoire (`data/memory.ts`) : l'accueil ne demande plus rien. Un appareil sans profil gardé lit en même temps `GET /api/public/home` (accueil du visiteur), repris une fois par la vue. Les trois routes d'origine restent (historique, réglages, relectures).
