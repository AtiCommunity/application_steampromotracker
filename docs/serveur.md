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

Le dépôt a été renommé. Dans un clone existant, indiquez la nouvelle adresse :

    git remote set-url origin git@github.com:AtiCommunity/application_steampromotracker.git
    git fetch
    git switch feat/serveur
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

    docker compose exec server node src/admin.ts invite:create

Le code, valable 7 jours et utilisable une fois, n'est affiché qu'à ce moment. Ouvrez le site, **Se connecter avec Steam**, puis saisissez-le. La première liste arrive en une minute environ ; touchez **Actualiser l'affichage**. Suivez la collecte et sa durée :

    docker compose logs -f server

Autres commandes (`docker compose exec server node src/admin.ts …`) : `invite:list`, `invite:revoke <id>`, `account:list`, `account:disable <id>`, `account:enable <id>`, `push:test <id du compte>`.

## 6. Essais à faire

La page actuelle est provisoire : l'application complète viendra ensuite.

- [ ] HTTPS valide, sans avertissement.
- [ ] Connexion Steam, puis inscription avec un code.
- [ ] Première collecte : noter sa durée ; les images s'affichent. Elle lit désormais **toutes** les promos (environ 9 000, soit sans doute une à deux minutes ; la lecture au-delà de 2 000 n'a jamais été essayée). En cas d'échec, notez la ligne du journal.
- [ ] Comparer cinq jeux (prix et remise) avec la boutique Steam.
- [ ] Sur Android, Windows et Omarchy : se connecter, **Activer les notifications**, **Envoyer une notification de test**.
- [ ] Même test page fermée (sur PC, navigateur en marche) : fermez la page sur l'appareil, puis lancez sur le VPS la commande ci-dessous, avec le numéro donné par `account:list`.

      docker compose exec server node src/admin.ts push:test <numéro>

- [ ] `docker compose restart` : les données sont toujours là et le journal ne montre pas de seconde collecte.

Sur certains Chromium sans services Google (souvent le cas sous Linux), l'abonnement aux notifications échoue : essayez avec Firefox ou Chrome et notez le résultat.

## Mettre à jour

    git pull --ff-only
    docker compose run --rm --build tests
    docker compose --profile tests rm -sf db-test
    docker compose up -d --build

## Arrêter, sauvegarder

    docker compose down

`down` garde les données. **N'ajoutez jamais `-v`** : cela efface la base et les certificats.

Une sauvegarde automatique est prévue plus tard. En attendant, à la main (le fichier contient des données personnelles : gardez-le privé) :

    (umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-sauvegarde.sql)

Les parenthèses limitent `umask 077` à cette commande. Une ancienne version de ce guide le laissait actif dans le terminal : si vous l'aviez lancée, des fichiers reçus ensuite par `git pull` dans ce terminal peuvent être illisibles pour les autres comptes. Pour les corriger, lancez ceci puis fermez ce terminal :

    chmod -R a+rX server web deploy package.json package-lock.json

## Avant d'ouvrir à d'autres personnes

Tester les bibliothèques publique et privée d'un autre compte, et publier une politique de confidentialité indiquant les données Steam conservées et le pays de stockage (conditions : https://steamcommunity.com/dev/apiterms).
