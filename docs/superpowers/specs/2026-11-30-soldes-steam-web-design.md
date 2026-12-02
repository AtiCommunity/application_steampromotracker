# Conception – Application Soldes Steam

Copie du document de conception (révision 67) : https://claude.ai/artifact/Dc414vtqcuuknLCAzH5AGh
Auteur de la demande : Antoine Robin. Approche B validée le 2026-11-30, avec la demande de compatibilité entre navigateurs. Les points marqués « proposition » sont des choix de Claude, modifiables.

## Intention et objectifs

Une application web installable sur PC et mobile, avec un serveur auto-hébergé, présente chaque semaine les soldes Steam adaptées à chaque utilisateur. Elle conserve les semaines précédentes et les rend accessibles sur tous ses appareils.

**Pourquoi :** concrétiser une application sur un sujet modeste. Le résultat de la tâche planifiée actuelle n'est pas toujours facile à visualiser. L'application doit s'ouvrir à tout moment et envoyer des notifications. Un seul site doit servir sur PC comme sur mobile.

**Objectifs**

- Servir un utilisateur quelconque, identifié par son compte Steam, sans clé d'API obligatoire.
- Consulter les soldes de la semaine et l'historique, identiques sur tous les appareils du compte.
- Proposer une interface soignée qui exploite l'écran de chaque appareil.
- Tester d'abord sur Android, Windows et Linux (Omarchy). La même application web sert partout ; iPhone, iPad et Mac sont visés ensuite, sans essai prévu en première version (proposition).

**Hors première version (proposition) :** applications natives publiées dans les magasins d'applications, autres boutiques que Steam, achat dans l'application, fonctions sociales.

**À éviter (proposition) :** une liste aussi difficile à lire qu'aujourd'hui, des alertes répétitives, une clé visible dans le code ou renvoyée à l'application après enregistrement, un compte qui voit les données d'un autre.

## Fonctionnement et interface

**Collecte et liste**

- Le serveur actualise les soldes chaque jour, même si les appareils sont éteints.
- Sélection : remise égale ou supérieure au seuil réglé par l'utilisateur (50 % par défaut ; proposition : ne pas descendre en dessous, et le changement s'applique aux collectes suivantes sans modifier l'historique), jeux possédés exclus, prix dans la devise choisie, 50 jeux au plus par actualisation, classés selon les goûts.
- Proposition pour le classement : des règles fondées sur le temps de jeu, les points communs entre jeux et les avis.
- Les semaines vont du lundi au dimanche. Un jeu n'apparaît qu'une fois par semaine, avec son dernier relevé.
- 🆕 signale un jeu absent de la collecte réussie précédente.
- Une promo finie reste affichée, marquée « terminée » seulement quand le serveur l'a vérifié. Sortir des 50 premiers ne suffit pas.
- L'historique commence à la création du compte et garde les prix et remises relevés.

**Notifications**

- Notifications web (Web Push). Chaque appareil, plus exactement chaque navigateur, s'abonne séparément quand l'utilisateur appuie sur un bouton d'activation.
- Réglages propres à chaque appareil : activation, heure, jours, résumé ou aperçu, notification de test.
- Au plus une par jour et par appareil, seulement s'il y a des nouveautés. La notification de test est à part.
- Les nouveautés des jours désactivés sont regroupées dans l'alerte suivante.
- L'heure choisie est une heure visée. Proposition : une alerte non remise reste en attente 24 h au plus, puis elle est abandonnée ; les jeux restent visibles dans l'application.
- Sur Windows et Linux avec Chrome, le navigateur doit être en marche pour afficher l'alerte (https://groups.google.com/a/chromium.org/g/chromium-dev/c/jqrtJCPMb-k). Les autres navigateurs sont à vérifier à l'essai.
- Sur iPhone et iPad, l'application doit être ajoutée à l'écran d'accueil (iOS 16.4 au minimum, https://webkit.org/?p=13878).
- Si les notifications sont refusées ou impossibles, l'application l'explique. Un abonnement qui n'est plus valable est supprimé par le serveur.

**Interface** (carte blanche donnée pour le style)

| Écran | Grand écran (PC) | Téléphone, portrait |
| --- | --- | --- |
| Navigation | Barre latérale : semaine, historique, paramètres | Barre en bas : semaine, historique, paramètres |
| Liste | Grille d'images, nombre de colonnes selon la largeur | Grandes cartes sur une colonne |
| Fiche d'un jeu | Panneau à droite | Plein écran |
| Commandes | Souris et clavier | Toucher |

- Fenêtre étroite, par exemple en mosaïque sous Omarchy : les panneaux se replient. Les tablettes et le paysage suivent la largeur disponible.
- Style proposé : thème sombre, grands visuels des jeux, une seule couleur d'accent, animations discrètes, textes bien contrastés.
- Demande du 2026-12-01 (ajout à cette copie du dépôt) : se rapprocher du style de l'interface de Steam. L'application en reprend l'ambiance sans la copier et se déclare non affiliée à Valve ; un vert réservé aux remises s'ajoute à la couleur d'accent.
- Chaque carte montre l'image, le nom, la remise, le prix, 🆕 ou « terminée ». La fiche ajoute le lien vers Steam.
- Recherche, filtres et tri (propositions).
- Paramètres : compte Steam connecté, clé d'API Steam personnelle (facultative), déconnexion, notifications, langue, devise, seuil de remise, suppression du compte.
- Installable depuis les navigateurs qui le permettent, et utilisable dans un simple onglet. Hors ligne, les données déjà chargées restent consultables ; la déconnexion les efface de l'appareil et met fin à ses alertes (proposition).

**Langue et devise**

- L'utilisateur choisit la langue de l'application, notifications comprises. Propositions : français et anglais au départ, français par défaut.
- L'utilisateur choisit la devise, l'euro par défaut (proposition).
- Propositions : afficher des prix régionaux de Steam, sans conversion, avec une liste limitée aux devises vérifiées pendant l'essai Steam et un pays de référence pour chacune. Un changement s'applique aux collectes suivantes ; l'historique garde sa devise d'origine.

**Compatibilité avec les navigateurs** (demandée : viser tous les navigateurs)

- Périmètre proposé : versions à jour de Chrome, Edge, Firefox, Safari et de leurs dérivés courants (Brave, Opera, Samsung Internet), sur PC et mobile. Les navigateurs abandonnés, comme Internet Explorer, et les navigateurs très réduits, comme Opera Mini, sont exclus.
- Consulter les soldes, l'historique et les paramètres ne dépend ni des notifications ni de l'installation. L'application teste les capacités du navigateur, pas son nom, et explique ce qui manque.
- Les notifications et l'installation varient selon le navigateur et le système : elles sont proposées partout où ils le permettent.
- Essais automatiques sur les moteurs Chromium, Firefox et WebKit avec Playwright, puis essais réels sur les appareils de l'utilisateur. Le moteur WebKit d'essai ne remplace pas Safari sur un appareil Apple ; un navigateur non essayé est indiqué comme tel.

## Approches

L'utilisateur a choisi B : une application web en React et un serveur Node.js, le tout en TypeScript. Elle remplace les applications Flutter et le serveur Python prévus auparavant. Le serveur auto-hébergé avec un compte par utilisateur est conservé : collecte continue et même historique partout.

| Approche | Atouts | Limites | Choix |
| --- | --- | --- | --- |
| A. Application web React, serveur Python | Une seule interface ; garde le code Steam déjà écrit | Deux langages ; notifications dépendantes du navigateur | Non retenue |
| B. Application web React, serveur Node.js | Une seule interface et un seul langage | Réécriture du code Steam déjà écrit ; notifications dépendantes du navigateur | **Retenue** |
| C. Applications Flutter, serveur Python | Application PC propre, active en arrière-plan | Une version à préparer et tester par système | Non retenue |

## Architecture, données et sécurité

    Application web  <-- HTTPS -->  Serveur Node.js  <-->  Steam
          ^                          |        |
          |                          |        +--> PostgreSQL
    Service de notification  <-- Envoi Web Push (VAPID)
    du navigateur

L'application web n'échange ses données qu'avec le serveur. Les alertes passent par le service de notification propre à chaque navigateur ; aucun compte Firebase n'est à créer.

**Technologies (propositions)**

- TypeScript partout, dans un seul dépôt : application web, serveur et types partagés.
- Application : React construit avec Vite, installable (PWA) avec un service worker pour les notifications et la consultation hors ligne.
- Serveur : Node.js 26, version à support long (https://nodejs.org/en/about/releases/), avec Fastify et une base PostgreSQL. Tests avec Vitest.
- Déploiement avec Docker Compose sur un VPS (hébergement choisi). Caddy comme point d'entrée pour le HTTPS ; seul ce point d'entrée est exposé, pas la base de données.
- Sur le VPS, rien ne s'installe en dehors de Docker et Docker Compose (demandé), y compris pour l'essai Steam.
- Le site et l'API partagent la même adresse.
- Notifications : standard Web Push, avec une paire de clés VAPID propre au serveur.
- Le serveur prend en compte le fuseau horaire et les jours choisis pour chaque appareil.

**Comptes et données**

- Connexion avec Steam (OpenID 2.0) : le SteamID64 vérifié identifie le compte, sans e-mail ni mot de passe propre à l'application. Première version avec inscription sur code d'invitation, demandé à la première connexion Steam ; sans code valide, aucun compte n'est créé. Propositions : l'administrateur crée des codes à usage unique, avec expiration, et peut les révoquer. Il peut aussi lister les comptes, les désactiver et les réactiver, par des commandes sur le VPS. Révoquer un code ne coupe pas un compte déjà créé ; désactiver un compte ferme ses sessions et suspend ses collectes et ses alertes, sans effacer son historique.
- La bibliothèque lue est celle du compte connecté : aucun identifiant Steam n'est saisi. Par défaut, le serveur la lit avec sa propre clé, si les détails des jeux sont publics. Pour la garder privée, l'utilisateur peut ajouter, modifier ou retirer sa clé personnelle ; quand elle est présente, elle sert à lire sa bibliothèque. La collecte des promos n'utilise jamais les clés personnelles. Une clé personnelle invalide est signalée, et le serveur essaie alors la sienne. Si la bibliothèque est inaccessible, l'application l'explique et ne présente pas les jeux comme non possédés.
- Le serveur conserve les comptes, réglages, appareils, collectes et jeux. L'historique est conservé jusqu'à la suppression du compte.
- Supprimer le compte efface ses données et ses clés. La durée de conservation des sauvegardes reste à fixer au déploiement.

La connexion par navigateur avec OpenID, documentée par Steam (https://partner.steamgames.com/doc/features/auth), permet d'obtenir le SteamID de l'utilisateur.

**Sécurité**

- HTTPS obligatoire. La connexion s'ouvre chez Steam, dans le navigateur : l'application et le serveur ne reçoivent jamais le mot de passe Steam. Le serveur vérifie la réponse auprès de Steam, refuse sa réutilisation et n'ouvre la session que dans le navigateur qui a demandé la connexion. Tentatives limitées. La connexion est aussi à essayer dans l'application installée.
- La session est un cookie inaccessible au code de la page, envoyé en HTTPS seulement et protégé contre les requêtes lancées depuis d'autres sites.
- Le serveur n'envoie des alertes qu'aux adresses HTTPS de services de notification connus, ceux de tous les navigateurs pris en charge, pour qu'un faux abonnement ne lui fasse pas appeler une autre machine (proposition).
- La clé du serveur et la clé privée VAPID restent dans sa configuration, hors du code. Les conditions et limites d'usage de la clé Steam sont à vérifier avant d'ouvrir l'application à d'autres. Les clés personnelles sont chiffrées sur le serveur. La clé de chiffrement est conservée hors de la base. Aucune clé secrète n'est envoyée à l'application ni écrite dans les journaux.
- Le serveur doit pouvoir déchiffrer les clés pour les collectes : son administrateur peut donc techniquement y accéder. L'utilisateur en est informé.
- Chaque requête est limitée aux données du compte connecté.
- La clé Steam écrite en clair dans la tâche planifiée n'est pas reprise dans le code. La remplacer par une nouvelle est recommandé.

**Contraintes et pannes**

- SteamDB interdit le scraping (https://steamdb.info/faq) : il n'est pas utilisé.
- Pour les promos, la méthode envisagée, IStoreQueryService/Query, est décrite par la communauté comme non officiellement documentée (https://github.com/benhurk/IStoreQueryService-Query-v1-Documentation/blob/main/README.md). Elle n'a pas été testée. La lecture de Steam est isolée dans un module.
- Si une collecte échoue, l'ancienne liste reste affichée avec la date du dernier succès, et le serveur réessaie. Un jour manqué n'est pas reconstitué.
- Les alertes dépendent du navigateur et du système : économie d'énergie sur Android, navigateur arrêté sur PC, réglage à activer dans certains navigateurs comme Brave (https://community.brave.com/t/push-notifications-not-working-registration-failed-push-service-error/314471). À tester tôt sur les trois appareils, en particulier sous Omarchy.

## Réalisation et validation

Le projet avance par étapes testables, en commençant par le principal risque : les données Steam.

1. Essai Steam, en TypeScript : promos dans plusieurs devises, dont l'euro, filtre à -50 %, bibliothèque d'un second compte (publique avec la clé du serveur, privée avec sa clé personnelle), images, avis et informations utiles au classement. En cas d'échec, revoir la source avant de continuer.
2. Serveur : connexion Steam, comptes, clés, collecte et historique. La connexion et une première notification de test sont essayées tôt sur Android, Windows et Omarchy, à une adresse HTTPS.
3. Application web : connexion, semaine, historique, fiche et paramètres.
4. Notifications sur les trois systèmes.
5. Finition de l'interface et de l'installation, déploiement et sauvegarde du serveur.

**Critères de réussite**

- Un compte affiche le même historique sur Android, Windows et Linux.
- La collecte se fait avec tous les appareils éteints.
- Un second compte ne peut pas lire les données du premier. Sans code valide, aucun compte n'est créé, et un compte désactivé n'a plus accès au service.
- La collecte n'ajoute aucun jeu présent dans la bibliothèque lue, ni aucun jeu soldé sous le seuil choisi au moment du relevé.
- Une notification de test et une alerte planifiée arrivent sur les trois appareils, application fermée ; sur PC, le navigateur reste en marche.
- L'interface reste utilisable en portrait, en grande fenêtre et en fenêtre étroite.
- Les parcours principaux réussissent sur les moteurs Chromium, Firefox et WebKit, avec ou sans notifications disponibles.

**Adresse du serveur :** le choix du nom de domaine ou sous-domaine peut attendre l'étape 2, mais il devient nécessaire pour ses essais sur téléphone, qui exigent le HTTPS.

**Règles par défaut (choix de Claude, modifiables)**

- Collecte à 5 h, heure de Paris, comme la tâche actuelle. Une première collecte suit la configuration du compte. Les semaines sont calculées dans ce fuseau.
- Première collecte : ni badge 🆕 ni alerte de nouveautés.
- Un jeu déjà annoncé à un appareil n'y est pas réannoncé la même semaine.
- Jeux seuls, sans extensions ni logiciels. Les jeux bien notés sont favorisés, sans seuil éliminatoire.
- Si la bibliothèque devient inaccessible, la dernière lecture réussie sert, avec un avertissement daté. Sans lecture réussie, aucune liste n'est créée.
- Connexion propre à chaque navigateur, conservée de façon sécurisée et révocable à la déconnexion.

**Laissé au développeur :** formule de classement, structure de la base et de l'API, composants graphiques, couleurs exactes et bibliothèques secondaires.
