# Essai Steam

## Lancer la capture (sur votre PC)

Les clés restent sur votre PC. Ne les collez ni dans la conversation ni dans un fichier.

### À préparer

1. Une **nouvelle** clé du serveur : https://steamcommunity.com/dev/apikey. Si vous révoquez l'ancienne, mettez aussi à jour la tâche planifiée « Promos Steam ».
2. Un second compte Steam, avec l'accord de son titulaire, et sa propre clé d'API. Steam peut refuser une clé à un compte « limité ».
3. Le SteamID64 de ce second compte (17 chiffres).
4. L'identifiant d'une extension (DLC) : le nombre dans l'adresse de sa page, `store.steampowered.com/app/<id>/`.
5. Git et Node.js 26 ou plus. Node.js se télécharge sur https://nodejs.org ; sous Omarchy, `mise use -g node@26` convient si `mise` est présent. `node --version` doit afficher `v26` ou plus.

### Installer

Les commandes sont les mêmes sous Linux (Omarchy) et sous Windows (PowerShell) :

    git clone https://github.com/AtiCommunity/application_SteamPromotion.git
    cd application_SteamPromotion
    git switch feat/essai-steam-ts
    npm ci
    npm test
    cd server

Le dépôt est privé : Git doit être connecté à votre compte GitHub. Si PowerShell bloque `npm` : `Set-ExecutionPolicy -Scope Process RemoteSigned`.

### Saisir les valeurs sans les afficher

Linux, dans bash (tapez `bash` si votre terminal utilise un autre shell), une ligne à la fois ; rien ne s'affiche pendant la saisie :

    read -rs STEAM_SERVER_KEY && export STEAM_SERVER_KEY
    read -rs STEAM_TEST_ID && export STEAM_TEST_ID
    read -rs STEAM_TEST_KEY && export STEAM_TEST_KEY

Windows (PowerShell), une ligne à la fois :

    $env:STEAM_SERVER_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString)).Password
    $env:STEAM_TEST_ID = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString)).Password
    $env:STEAM_TEST_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString)).Password

Ces valeurs disparaissent à la fermeture du terminal. La variable `NODE_DEBUG` doit être vide : le script refuse de démarrer sinon, car Node pourrait afficher les clés.

### Capturer, depuis le dossier `server`

1. Second compte : régler « Détails des jeux » sur **Public** (paramètres de confidentialité du profil).
2. `node scripts/capture-steam.ts --case public --dlc-appid <id>`
3. Régler « Détails des jeux » sur **Privé**. Le changement peut prendre quelques minutes.
4. `node scripts/capture-steam.ts --case private --dlc-appid <id>`
5. Remettre le réglage d'origine.

Résultat attendu : sept fichiers dans `server/test/fixtures/real/`. Le script n'écrit aucun fichier contenant une clé ou le SteamID. Les bibliothèques lisibles sont réduites à cinq jeux (identifiant, nom et temps de jeu) : vérifiez avec le titulaire qu'il accepte leur partage.

En cas de ligne `ÉCHEC`, copiez-la telle quelle : elle ne contient pas de clé.

Une ligne `ATTENTION` signale que la réponse ne correspond pas au réglage de confidentialité attendu. Vérifiez le réglage, attendez quelques minutes et relancez la même commande avant de transmettre les captures. Si l'avertissement persiste, signalez-le : c'est un résultat de l'essai.

### Transmettre les captures

Ouvrez les fichiers, vérifiez leur contenu, puis depuis le dossier `server` :

    git add test/fixtures/real
    git commit -m "test: captures Steam reelles"
    git push

N'ajoutez aucun autre fichier. Vous pouvez aussi joindre les fichiers JSON à la conversation.

## Constats

Captures pas encore réalisées.
