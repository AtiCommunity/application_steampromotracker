# Catalogue partagé, « Pour vous » par les goûts, « À offrir », « Tout », inscription libre

Décisions de l'utilisateur du 2026-12-01 (soir). Cette conception complète, et pour les points ci-dessous remplace, celles du 2026-11-30 et du 2026-12-01. **À valider avant de coder.** Les points marqués *(mon choix)* sont des propositions à corriger.

## Pourquoi

- « Pour vous » est identique entre deux comptes et peu pertinent : les étiquettes très répandues comptent autant que les rares, et la qualité des avis, la même pour tous, pèse 40 %.
- Le site ne garde qu'une sélection (50 + 30 + 30 jeux par collecte) : un jeu en promo hors de ces listes n'apparaît nulle part.
- On ne peut pas voir, parmi les promos, les jeux qu'on possède déjà pour les offrir à quelqu'un.
- La 1.0 n'est pas publiée et la base peut être réinitialisée : on change la structure sans migration.

## Règles

**Inscription libre.** Le code d'invitation disparaît : table, commandes d'administration `invite:*`, champ à l'écran, texte d'aide. La première connexion Steam réussie crée le compte et ouvre la session, sans écran intermédiaire. **Aucun plafond d'inscriptions** pour l'instant (décision du 2026-12-01) : chaque compte consomme la clé Steam du serveur à chaque cycle, à surveiller ; un plafond s'ajoutera quand la limite se fera sentir. La désactivation et la suppression de compte restent.

**Deux étapes séparées.**
1. **Collecte du catalogue**, par le serveur seul, une fois par cycle (5 h) et par pays, avec la clé Steam du serveur : toutes les promos à 50 % et plus, rangées dans une table partagée, **une ligne par jeu et par semaine** (dernier état, meilleure remise de la semaine, date de première apparition). Plus de ligne par jour : l'application n'a jamais montré que le dernier état. Seuls les jeux (pas les extensions) sont gardés. Les informations des jeux (étiquettes, avis) sont stockées une fois, dans une table partagée entre comptes.
2. **Classement par compte**, sans nouvel appel au catalogue : à partir du catalogue déjà stocké et de la bibliothèque du compte, il calcule ses sélections. Les comptes n'ont donc pas de collectes différentes, seulement des classements différents. La bibliothèque (jeux possédés et temps de jeu) est lue chez Steam avec la clé du serveur, ou avec la clé personnelle du compte si sa bibliothèque est privée : c'est le seul usage de cette clé. Les étiquettes des jeux possédés absents du catalogue sont lues une fois avec la clé du serveur et gardées dans la table partagée. Si la lecture d'une bibliothèque échoue, seul le classement de ce compte est touché : le catalogue et les autres comptes continuent.

Aucun réglage de compte n'intervient dans ces deux étapes : la remise minimale n'est qu'un filtre d'affichage.

**Sélections par compte.** Elles restent stockées par compte et par semaine : « Pour vous » (50 au plus, dans l'ordre), « Mieux notés » et « Grosses remises » (30 au plus chacune, règles inchangées). « Nouveau » : le jeu est apparu au catalogue lors de la dernière collecte du pays.

**« Pour vous » par les goûts.**
- Score d'un jeu : **90 % d'affinité + 10 % de qualité** (borne de Wilson, inchangée), la qualité servant surtout à départager.
- Affinité : le poids d'une étiquette est la somme, sur les jeux possédés, de `ln(1 + minutes jouées)` multipliée par sa **rareté** (`ln(N / (1 + nombre de jeux du catalogue qui la portent))`) : « Solo » ou « Action » pèsent peu, « Gestion » ou « Cartographie » beaucoup. L'affinité d'un jeu est la moyenne des poids de ses étiquettes, ramenée entre 0 et 1.
- Sans goûts exploitables (aucun temps de jeu lu, ou aucune étiquette en commun), la liste est classée par qualité et **la page le dit** au lieu de la présenter comme personnelle.
- Les chiffres (90/10, rareté) sont à vérifier avec deux comptes réels après la mise en route.

**« À offrir ».** Les jeux **possédés par le compte** qui sont aujourd'hui en promo dans son pays, avec la recherche, le tri et le filtre de remise. La possession est lue dans la dernière bibliothèque du compte à chaque affichage. Elle ne change pas « Pour vous », « Mieux notés » ni « Grosses remises », qui restent sans jeu possédé.

**« Tout ».** Tout le catalogue de la semaine pour le pays du compte, **sans les jeux possédés**, avec recherche, tri (remise, prix, avis, nom) et filtre de remise **côté serveur**, par pages de 50. Il n'est pas gardé sur l'appareil : hors connexion, il dit qu'il demande une connexion ; les autres catégories restent consultables comme avant. « À offrir » est gardée comme les autres si sa liste reste petite *(mon choix)*.

**Conservation.** Rien n'est supprimé pour l'instant (décision du 2026-12-01) : le catalogue de chaque semaine reste entier. La taille de la base sera suivie avec la mesure du catalogue ; une règle de purge s'ajoutera si la croissance le demande (idée : ne garder, au-delà d'un seuil, que les jeux présents dans la sélection d'un compte).

**Mise à jour automatique des pages (choix B du 2026-12-01).** Le serveur prévient les pages ouvertes à la fin d'un classement : `GET /api/events`, un flux d'événements (Server-Sent Events) réservé à la session, qui envoie « les listes ont changé » au seul compte concerné, plus un signal de maintien toutes les 25 secondes. La page recharge alors ses listes. La connexion n'existe que tant que la page est visible et en ligne ; à la coupure, elle se rétablit seule, et si le flux n'est pas disponible la page retombe sur une vérification toutes les 10 minutes. Le bouton « Actualiser » reste, plus discret, pour forcer une relecture. Aucun contenu de jeu ne passe par le flux, seulement le signal. Le fichier `deploy/Caddyfile` doit laisser passer le flux sans le mettre en mémoire tampon. Le flux est sous le préfixe `/api/` : le service worker ne l'intercepte pas.

**Diagnostic.** Une commande d'administration `diagnose:foryou`, lue dans la base seule, **sans appeler Steam**, affiche par compte : nombre de jeux possédés, nombre de jeux au temps de jeu non nul, et, pour chaque paire de comptes, le nombre de jeux communs à leur « Pour vous » de la dernière collecte. Aucun nom, aucun identifiant. Elle sert à comprendre l'identité observée entre deux comptes avant de figer les réglages.

**Base.** La 1.0 n'est pas publiée : la structure est **réécrite** (un seul fichier de départ), sans fichier de migration. À la mise à jour sur le VPS, la base est recréée ; les comptes, les notifications et les clés personnelles sont à refaire. Le guide l'explique avant la commande.

## Non-buts

Pas de relance de collecte au changement d'un filtre. Pas de pays de plus (la France et les États-Unis restent les seuls). Pas de reconstitution de l'historique passé. Pas de comparaison de prix entre pays.

## Approches (rappel)

- Garder la sélection par compte : le plus léger, mais des promos introuvables. Écarté.
- **Catalogue partagé, une ligne par jeu et par semaine (choisie, option B)** : une copie par pays, peu de lignes, recherche possible sur tout.
- Catalogue complet par compte : le plus simple, mais une copie par compte. Écarté.

## Livraison

Tout va dans la 1.0, en branches successives, chacune testée avant la suivante : `feat/retrait-invitations`, `feat/catalogue-partage` (structure, collecte, « Tout », « À offrir », conservation), `feat/pour-vous-gouts` (nouveau classement et diagnostic). Chaque branche part de la précédente. La Pull Request de la 1.0 est rouverte (nouvelle) vers `main` à la fin, pour la validation finale ; aucune fusion ni étiquette sans demande.

## Au réalisateur

Les essais de collecte utilisent la fausse API Steam existante ; aucun essai n'appelle Steam. La base d'essai part toujours vide. Mettre à jour README, CHANGELOG, `docs/serveur.md` (section « Passer à la version 1.0 » : base recréée, la base recréée), CLAUDE.md. Garder les règles du projet : aucune clé dans le dépôt, la CSP inchangée, tout texte visible dans les dictionnaires, aucune requête sans filtre sur le compte.

## Décisions de l'utilisateur

Conservation du détail : illimitée pour l'instant, à revoir selon la croissance des données. Plafond d'inscriptions : aucun, à ajouter quand la limite sera atteinte.
