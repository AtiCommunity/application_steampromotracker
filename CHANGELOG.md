# Journal des changements

## 1.0.0

Première version publiée.

- Application web installable (React) et serveur (Node.js, PostgreSQL) à lancer avec Docker Compose.
- Connexion avec Steam, sans code d'invitation : la première connexion crée le compte (aucun plafond d'inscriptions) ; clé d'API personnelle facultative.
- Collecte quotidienne des promotions d'au moins 50 %, rangées par semaine, avec historique.
- Catégories **Pour vous**, **Mieux notés**, **Grosses remises** et **Nouveautés** ; recherche, tri, filtres et aperçu sur grand écran.
- Le filtre **Remise** (50 à 90 % et plus) se choisit dans les listes, avec la recherche et le tri ; il est enregistré sur le compte, filtre aussi l'historique et ne supprime rien. La collecte part toujours de 50 %.
- Notifications à activer sur chaque appareil, avec une notification de test ; les envois automatiques ne sont pas encore là, et aucun horaire ne se règle.
- Consultation hors connexion, français et anglais.
- Nom **Steam Promo Tracker**, logo « Prisme », barre de navigation en haut et barre des catégories sur grand écran.
- Le bouton **Se déconnecter** est dans la barre de navigation, sur chaque page.

Pour passer à cette version : [docs/serveur.md](docs/serveur.md), « Passer à la version 1.0 ». **La base est recréée** : comptes, notifications et clés personnelles sont à refaire. Une application déjà installée peut garder l'ancien nom et l'ancienne icône jusqu'à sa réinstallation, qui oblige à réactiver les notifications.

Non essayé : Firefox, Safari et WebKit ; la version 1.0 sur le VPS et sur de vrais appareils ; les vraies images des jeux dans la nouvelle mise en page ; la durée de la collecte des catégories ; l'image Docker des essais de navigateur.
