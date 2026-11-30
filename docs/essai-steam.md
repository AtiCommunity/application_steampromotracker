# Essai Steam

## Lancer la capture (sur le VPS, avec Docker)

Rien d'autre que Docker et Docker Compose n'est à installer sur le VPS : Node.js et les dépendances restent dans le conteneur. Les mêmes commandes valent sur un PC Linux avec Docker.

Les clés ne vont que dans le terminal du VPS. Ne les collez ni dans la conversation ni dans un fichier. Pendant l'exécution, un administrateur du serveur peut les lire dans le conteneur.

### À préparer

1. Une **nouvelle** clé du serveur : https://steamcommunity.com/dev/apikey. Si vous révoquez l'ancienne, mettez aussi à jour la tâche planifiée « Promos Steam ».
2. Un second compte Steam, avec l'accord de son titulaire, et sa propre clé d'API. Steam peut refuser une clé à un compte « limité ».
3. Le SteamID64 de ce second compte (17 chiffres).
4. L'identifiant d'une extension (DLC) : le nombre dans l'adresse de sa page, `store.steampowered.com/app/<id>/`.
5. Sur le VPS, vérifiez que `docker compose version` répond.

### Copier le projet sur le VPS

Sans Git ni accès à GitHub sur le VPS : sur votre PC, ouvrez la branche `feat/essai-steam-ts` sur GitHub, choisissez **Code**, puis **Download ZIP**, décompressez, et copiez le dossier (en remplaçant les noms d'exemple) :

    scp -r application_SteamPromotion-feat-essai-steam-ts utilisateur@adresse-du-vps:soldes-steam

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

Docker Compose transmet ces variables au conteneur sans les écrire dans l'image ni dans le projet. Ne créez pas de fichier `.env` pour elles. Elles disparaissent du terminal à sa fermeture, ou avec `unset STEAM_SERVER_KEY STEAM_TEST_ID STEAM_TEST_KEY`.

### Capturer

1. Second compte : régler « Détails des jeux » sur **Public** (paramètres de confidentialité du profil).
2. `docker compose run --rm --user "$(id -u):$(id -g)" steam node scripts/capture-steam.ts --case public --dlc-appid <id>`
3. Régler « Détails des jeux » sur **Privé**. Le changement peut prendre quelques minutes.
4. La même commande avec `--case private`.
5. Remettre le réglage d'origine.

L'option `--user` fait écrire les fichiers avec votre utilisateur. Avec `sudo`, les variables sont effacées par défaut : commencez alors la commande par `sudo --preserve-env=STEAM_SERVER_KEY,STEAM_TEST_ID,STEAM_TEST_KEY docker compose run …`.

Résultat attendu : sept fichiers dans `server/test/fixtures/real/`. Le script n'écrit aucun fichier contenant une clé ou le SteamID. Les bibliothèques lisibles sont réduites à cinq jeux (identifiant, nom et temps de jeu) : vérifiez avec le titulaire qu'il accepte leur partage.

En cas de ligne `ÉCHEC`, copiez-la telle quelle : elle ne contient pas de clé.

Une ligne `ATTENTION` signale que la réponse ne correspond pas au réglage de confidentialité attendu. Vérifiez le réglage, attendez quelques minutes et relancez la même commande avant de transmettre les captures. Si l'avertissement persiste, signalez-le : c'est un résultat de l'essai.

### Transmettre les captures

Les fichiers sont sur le VPS, dans `server/test/fixtures/real/`. Récupérez-les sur votre PC :

    scp -r utilisateur@adresse-du-vps:soldes-steam/server/test/fixtures/real captures

Ouvrez-les, vérifiez leur contenu, puis joignez les fichiers JSON à la conversation. Le VPS n'a ainsi besoin d'aucun accès à GitHub.

## Constats

Captures pas encore réalisées.
