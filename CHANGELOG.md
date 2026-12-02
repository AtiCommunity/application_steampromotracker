# Journal des changements

## 1.0.0

Première version publiée.

- Application web installable (React) et serveur (Node.js, PostgreSQL) à lancer avec Docker Compose.
- Connexion avec Steam, sans code d'invitation : la première connexion crée le compte (aucun plafond d'inscriptions) ; clé d'API personnelle facultative.
- Catalogue de **toutes** les promotions (de -1 % à -100 %) **collecté par le serveur seul**, avec sa clé, une fois par cycle de 5 heures et par pays (seuls les pays des comptes actifs). Chaque compte est ensuite classé à partir de ce catalogue stocké ; sa clé personnelle ne sert qu'à lire une bibliothèque privée. Les semaines sont rangées avec historique, conservé sans limite pour l'instant.
- Catégories **Pour vous**, **Mieux notés**, **Grosses remises**, **Nouveautés**, **À offrir** (vos jeux possédés en promo) et **Tout** : chaque catégorie est une liste sur **tout** le catalogue de la semaine (sans vos jeux, sauf « À offrir »), lue par pages de 50 (précédent, numéros, suivant) avec un alphabet pour ne garder que les jeux dont le nom commence par la lettre choisie (« 0-9 » et « # » pour le reste), recherche sans casse ni accents, tri et aperçu sur grand écran. Les pages lues sont gardées sur l'appareil (6 listes, 10 pages au plus chacune) ; hors connexion, les pages gardées restent lisibles et une page jamais lue affiche une erreur.
- **Pour vous** classe tout le catalogue à 90 % par les goûts (étiquettes rares de vos jeux, pondérées par le temps de jeu) et à 10 % par la qualité ; faute de temps de jeu, la liste suit les avis et le dit. La commande `diagnose:foryou` mesure, sans appeler Steam, la taille des listes et leur recouvrement entre comptes.
- Les trois lectures (semaines, une semaine, une catégorie) sont limitées à 60 par minute et par session.
- Le filtre **Remise** (de 1 % à 100 %, 1 % par défaut : tout) se choisit dans les listes, avec la recherche et le tri (croissant ou décroissant) ; il est enregistré sur le compte, filtre aussi l'historique et ne supprime rien. La collecte part toujours de 1 % .
- **Étiquettes** de la boutique sur chaque jeu (les plus votées d'abord, dans la langue du compte) : les 5 premières en liste et sur l'accueil, toutes dans la fiche. Les noms sont lus chez Steam au plus une fois par jour et par langue.
- Notifications à activer sur chaque appareil, avec une notification de test ; les envois automatiques ne sont pas encore là, et aucun horaire ne se règle.
- Consultation hors connexion, français et anglais.
- Nom **Steam Promo Tracker**, logo « Prisme », barre de navigation en haut et barre des catégories sur grand écran.
- Le bouton **Se déconnecter** est dans la barre de navigation, sur chaque page.

Pour passer à cette version : [docs/serveur.md](docs/serveur.md), « Passer à la version 1.0 ». **La base est recréée** : comptes, notifications et clés personnelles sont à refaire. Une application déjà installée peut garder l'ancien nom et l'ancienne icône jusqu'à sa réinstallation, qui oblige à réactiver les notifications.

Non essayé : Firefox, Safari et WebKit ; la version 1.0 sur le VPS et sur de vrais appareils ; les vraies images des jeux dans la nouvelle mise en page ; la durée de la collecte des catégories ; l'image Docker des essais de navigateur.
