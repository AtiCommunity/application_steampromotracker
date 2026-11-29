# Conception – Application Soldes Steam

Validée le 2026-11-29 par Antoine ROBIN. Copie du [document de conception](https://claude.ai/artifact/Dc414vtqcuuknLCAzH5AGh) à cette date.

## Intention et objectifs

Une application PC et mobile, avec un serveur auto-hébergé, présente chaque semaine les soldes Steam adaptées à chaque utilisateur. Elle conserve les semaines précédentes et les rend accessibles sur tous ses appareils.

**Pourquoi :** concrétiser une application sur un sujet modeste. Le résultat de la tâche planifiée actuelle n'est pas toujours facile à visualiser. L'application doit s'ouvrir à tout moment et envoyer des notifications.

**Objectifs**

- Servir un utilisateur quelconque, identifié par son compte Steam, sans clé d'API obligatoire.
- Consulter les soldes de la semaine et l'historique, identiques sur tous les appareils du compte.
- Proposer une interface soignée qui exploite l'écran de chaque appareil.
- Tester d'abord sur Android, Windows et Linux (Omarchy). Une version par appareil est visée à terme.

**Hors première version (proposition) :** iPhone, Mac, version web, autres boutiques que Steam, achat dans l'application, fonctions sociales.

**À éviter (proposition) :** une liste aussi difficile à lire qu'aujourd'hui, des alertes répétitives, une clé visible dans le code ou renvoyée à l'application après enregistrement, un compte qui voit les données d'un autre.

## Fonctionnement et interface

**Collecte et liste**

- Le serveur actualise les soldes chaque jour, même si les appareils sont éteints.
- Sélection : remise égale ou supérieure au seuil réglé par l'utilisateur (50 % par défaut ; je propose de ne pas descendre en dessous, et le changement s'applique aux collectes suivantes sans modifier l'historique), jeux possédés exclus, prix dans la devise choisie, 50 jeux au plus par actualisation, classés selon les goûts.
- Proposition pour le classement : des règles fondées sur le temps de jeu, les points communs entre jeux et les avis.
- Les semaines vont du lundi au dimanche. Un jeu n'apparaît qu'une fois par semaine, avec son dernier relevé.
- 🆕 signale un jeu absent de la collecte réussie précédente.
- Une promo finie reste affichée, marquée « terminée » seulement quand le serveur l'a vérifié. Sortir des 50 premiers ne suffit pas.
- L'historique commence à la création du compte et garde les prix et remises relevés.

**Notifications**

- Réglages propres à chaque appareil : activation, heure, jours, résumé ou aperçu, notification de test.
- Au plus une par jour et par appareil, seulement s'il y a des nouveautés. La notification de test est à part.
- Les nouveautés des jours désactivés sont regroupées dans l'alerte suivante.
- Un appareil éteint ou hors ligne est prévenu dès que possible. L'heure choisie est une heure visée.

**Interface** (carte blanche donnée pour le style)

| Écran | PC, grande fenêtre | Android, portrait |
| --- | --- | --- |
| Navigation | Barre latérale : semaine, historique, paramètres | Barre en bas : semaine, historique, paramètres |
| Liste | Grille d'images, nombre de colonnes selon la largeur | Grandes cartes sur une colonne |
| Fiche d'un jeu | Panneau à droite | Plein écran |
| Commandes | Souris et clavier | Toucher |

- Fenêtre étroite, par exemple en mosaïque sous Omarchy : les panneaux se replient. Les tablettes et le paysage suivent la largeur disponible.
- Style proposé : thème sombre, grands visuels des jeux, une seule couleur d'accent, animations discrètes, textes bien contrastés.
- Chaque carte montre l'image, le nom, la remise, le prix, 🆕 ou « terminée ». La fiche ajoute le lien vers Steam.
- Recherche, filtres et tri (propositions).
- Paramètres : compte Steam connecté, clé d'API Steam personnelle (facultative), déconnexion, notifications, langue, devise, seuil de remise, suppression du compte.
- Hors ligne : les données déjà chargées restent consultables.

**Langue et devise**

- L'utilisateur choisit la langue de l'application, notifications comprises. Propositions : français et anglais au départ, français par défaut.
- L'utilisateur choisit la devise, l'euro par défaut (proposition).
- Propositions : afficher des prix régionaux de Steam, sans conversion, avec une liste limitée aux devises vérifiées pendant l'essai Steam et un pays de référence pour chacune. Un changement s'applique aux collectes suivantes ; l'historique garde sa devise d'origine.

## Approches

Choix : le serveur avec des applications connectées et un compte par utilisateur. Raisons : hébergement possible et même historique sur toutes les plateformes. La recommandation initiale, l'option 1, ne répondait pas à ce besoin.

| Approche | Atouts | Limites | Choix |
| --- | --- | --- | --- |
| 1. Flutter autonome | Un langage principal, aucun serveur | Historiques séparés, pas de collecte appareil éteint | Non retenue |
| 2. Tauri autonome | Style libre avec des technologies web | Web et Rust, arrière-plan Android plus délicat, historiques séparés | Non retenue |
| 3. Serveur et applications | Collecte continue, historique commun | Hébergement, comptes, sécurité, envoi des notifications | **Retenue** |

## Architecture, données et sécurité

```
Appli Android (Flutter) <──────> VPS : API et comptes, <──────> Steam (connexion, promos, jeux)
        ^                              collecte quotidienne,
        └── Firebase (FCM) <────────── planification des alertes
Appli Windows et Linux <───────>             │
(vérifie les alertes en fond)           Base de données
```

Les applications ne parlent qu'à votre serveur ; Android reçoit en plus ses alertes par Firebase.

**Technologies (propositions)**

- Applications : Flutter, avec une base de code commune.
- Serveur : Python avec FastAPI, base PostgreSQL, déploiement avec Docker Compose sur un VPS (hébergement choisi). Caddy proposé comme point d'entrée pour le HTTPS ; seul ce point d'entrée est exposé par l'application, pas la base de données. Il y aura donc deux langages, Dart et Python.
- Android : Firebase Cloud Messaging (service de Google, compte à créer).
- PC : application lancée à l'ouverture de session et active en arrière-plan, qui interroge le serveur. La quitter suspend les alertes. Comportement à tester sous Omarchy.
- Le serveur prend en compte le fuseau horaire et les jours choisis pour chaque appareil.

**Comptes et données**

- Connexion avec Steam (OpenID 2.0) : le SteamID64 vérifié identifie le compte, sans e-mail ni mot de passe propre à l'application. Première version avec inscription sur code d'invitation, demandé à la première connexion Steam ; sans code valide, aucun compte n'est créé. Propositions : l'administrateur crée des codes à usage unique, avec expiration, et peut les révoquer. Il peut aussi lister les comptes, les désactiver et les réactiver, par des commandes sur le VPS. Révoquer un code ne coupe pas un compte déjà créé ; désactiver un compte ferme ses sessions et suspend ses collectes et ses alertes, sans effacer son historique.
- La bibliothèque lue est celle du compte connecté : aucun identifiant Steam n'est saisi. Par défaut, le serveur la lit avec sa propre clé, si les détails des jeux sont publics. Pour la garder privée, l'utilisateur peut ajouter, modifier ou retirer sa clé personnelle ; quand elle est présente, elle sert à lire sa bibliothèque. La collecte des promos n'utilise jamais les clés personnelles. Une clé personnelle invalide est signalée, et le serveur essaie alors la sienne. Si la bibliothèque est inaccessible, l'application l'explique et ne présente pas les jeux comme non possédés.
- Le serveur conserve les comptes, réglages, appareils, collectes et jeux. L'historique est conservé jusqu'à la suppression du compte.
- Supprimer le compte efface ses données et ses clés. La durée de conservation des sauvegardes reste à fixer au déploiement.

La [connexion par navigateur avec OpenID](https://partner.steamgames.com/doc/features/auth), documentée par Steam, permet d'obtenir le SteamID de l'utilisateur.

**Sécurité**

- HTTPS obligatoire. La page de connexion s'ouvre chez Steam dans le navigateur du système : l'application et le serveur ne reçoivent jamais le mot de passe Steam. Le serveur vérifie la réponse auprès de Steam, refuse sa réutilisation et ne remet la session qu'à l'application qui a demandé la connexion. Tentatives limitées.
- La clé du serveur reste dans sa configuration, hors du code. Ses conditions et limites d'usage sont à vérifier avant d'ouvrir l'application à d'autres. Les clés personnelles sont chiffrées sur le serveur. La clé de chiffrement est conservée hors de la base. Les clés ne sont jamais renvoyées aux applications ni écrites dans les journaux.
- Le serveur doit pouvoir déchiffrer les clés pour les collectes : son administrateur peut donc techniquement y accéder. L'utilisateur en est informé.
- Chaque requête est limitée aux données du compte connecté.
- La clé Steam écrite en clair dans la tâche planifiée n'est pas reprise dans le code. La remplacer par une nouvelle est recommandé.

**Contraintes et pannes**

- SteamDB [interdit le scraping](https://steamdb.info/faq) : il n'est pas utilisé.
- Pour les promos, la méthode envisagée, IStoreQueryService/Query, est [décrite par la communauté comme non officiellement documentée](https://github.com/benhurk/IStoreQueryService-Query-v1-Documentation/blob/main/README.md). Elle n'a pas été testée. La lecture de Steam est isolée dans un module.
- Si une collecte échoue, l'ancienne liste reste affichée avec la date du dernier succès, et le serveur réessaie. Un jour manqué n'est pas reconstitué.
- Certains constructeurs Android peuvent retarder les alertes ; à tester sur l'appareil.

## Réalisation et validation

Le projet avance par étapes testables, en commençant par le principal risque : les données Steam.

1. Essai Steam : promos dans plusieurs devises, dont l'euro, filtre à -50 %, bibliothèque d'un second compte (publique avec la clé du serveur, privée avec sa clé personnelle), images, avis et informations utiles au classement. En cas d'échec, revoir la source avant de continuer.
2. Serveur : connexion Steam, comptes, clés, collecte et historique. La connexion est essayée sur Android, Windows et Linux.
3. Applications : connexion, semaine, historique, fiche et paramètres.
4. Notifications sur les trois systèmes.
5. Finition de l'interface, paquets d'installation et sauvegarde du serveur.

**Critères de réussite**

- Un compte affiche le même historique sur Android, Windows et Linux.
- La collecte se fait avec tous les appareils éteints.
- Un second compte ne peut pas lire les données du premier. Sans code valide, aucun compte n'est créé, et un compte désactivé n'a plus accès au service.
- La collecte n'ajoute aucun jeu présent dans la bibliothèque lue, ni aucun jeu soldé sous le seuil choisi au moment du relevé.
- Une notification de test et une alerte planifiée arrivent sur les trois systèmes, application en arrière-plan.
- L'interface reste utilisable en portrait, en grande fenêtre et en fenêtre étroite.

**Reporté au déploiement :** le nom de domaine ou sous-domaine qui pointera vers le VPS.

**Règles par défaut (modifiables)**

- Collecte à 5 h, heure de Paris, comme la tâche actuelle. Une première collecte suit la configuration du compte. Les semaines sont calculées dans ce fuseau.
- Première collecte : ni badge 🆕 ni alerte de nouveautés.
- Un jeu déjà annoncé à un appareil n'y est pas réannoncé la même semaine.
- Jeux seuls, sans extensions ni logiciels. Les jeux bien notés sont favorisés, sans seuil éliminatoire.
- Si la bibliothèque devient inaccessible, la dernière lecture réussie sert, avec un avertissement daté. Sans lecture réussie, aucune liste n'est créée.
- Connexion propre à chaque appareil, conservée de façon sécurisée et révocable à la déconnexion.

**Laissé au développeur :** formule de classement, structure de la base et de l'API, composants graphiques, couleurs exactes, formats des paquets et fréquence de vérification des alertes sur PC.
