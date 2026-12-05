# Accueil ouvert aux visiteurs sans connexion Steam

## Intention
Aujourd'hui, un visiteur doit se connecter à Steam avant de voir la moindre promo, sur une page de connexion qu'Antoine trouve peu belle, et beaucoup repartent à ce moment-là. Il veut arriver directement sur l'accueil du store avec un aperçu, et que la connexion devienne un plus clairement proposé : le but est de faire connecter un maximum d'utilisateurs.

## Ce qui est décidé avec Antoine
- Le visiteur voit un **aperçu de l'accueil** : Grosses remises, Mieux notés, Nouveautés.
- Tout le reste est réservé aux comptes : « Tout » (cadenas), recherche et filtres, Pour vous, Ma liste de souhaits Steam en promo, À offrir, Suivis et alertes, Historique, Paramètres.
- Un **bandeau en haut de l'accueil** résume tout ce que la connexion apporte (les quatre avantages, « À offrir » = les jeux déjà possédés et en promo, à offrir à ses amis) avec le bouton « Se connecter avec Steam ». Il est **fermable** ; une fois fermé, un petit bouton « Ce que la connexion Steam apporte » le rouvre. Le bouton vert « Se connecter avec Steam » reste dans l'en-tête en permanence.
- La page de connexion séparée disparaît (maquettes : `captures/accueil-visiteur/`, artefact « accueil visiteur »).
- Le test se fait sur le serveur de test d'Antoine avant toute fusion.

## Approches
1. **Route publique d'aperçu en lecture seule, avec courte mémoire (retenue).** Simple, sûre (aucune route de compte ne change), adaptée à un aperçu limité.
2. Session « invité » automatique : écartée (comptes fantômes, nettoyage, risque de fuite).
3. Instantané pré-calculé à chaque collecte : écarté (rigide).

## Conception
### Serveur
- `GET /api/public/home?country=&locale=` (sans cookie, sans effet de bord) : semaine la plus récente du catalogue du pays, `leads` limité à `discounts` (30), `topRated` (30), `news` (20), plus `weekStart`, `countries` (pays dont le catalogue existe) et les mêmes champs de jeu que l'accueil des comptes.
- Pays : seulement ceux de `COUNTRIES` **qui ont un catalogue** (le catalogue d'un pays n'est collecté que s'il a un compte actif). Pays absent ou sans catalogue : repli sur FR, puis US. Langue : `fr` ou `en`.
- Règles fixes du visiteur : filtre contenu adulte toujours actif ; remise minimale 50 % ; aucun jeu masqué ni possédé ; pas de marque « suivi ».
- Réutilise la requête de liste existante, rendue indépendante du compte (un « compte virtuel » sans identifiant : pays donné, rien de possédé ni de masqué).
- Limitation : 60 lectures par minute et par adresse IP ; mémoire de 5 minutes par (pays, langue, semaine) ; réponse `Cache-Control: public, max-age=300`.
- Aucune autre route ne devient publique. Aucune donnée de compte n'y figure.

### Web
- `App.tsx` : sans session, état « visiteur » à la place de `SignedOut` : coque habituelle, accueil d'aperçu, bouton vert dans l'en-tête (`/api/auth/steam/start`, avec la purge de déconnexion en attente actuelle).
- Pays et langue du visiteur : gardés sur l'appareil (clé de stockage `soldes.visiteur`), sélecteur dans l'en-tête ; défaut déduit de la langue du navigateur (français → FR/fr, sinon US/en, repli si le pays n'a pas de catalogue). À la connexion, les réglages du compte prennent le relais.
- Barre : « Semaine » seul ; « Tout » avec cadenas rouvre le bandeau. « Tout voir » des rubriques ouvertes mène à la connexion Steam. Les adresses `/historique`, `/parametres`, `?categorie=` retombent sur l'accueil.
- Bandeau : fermeture mémorisée sur l'appareil ; revient après 7 jours sans connexion.
- Textes dans `web/src/i18n/` (français et anglais). Style existant, mention « non affilié à Valve » conservée.
- Pas de cœur ni de menu « ⋯ » sur les cartes du visiteur.

## Hors périmètre
Notifications sans compte ; autres pays sans catalogue ; mesure de la conversion.

## Points laissés à l'essai d'Antoine
Délai de retour du bandeau (7 jours), remise minimale du visiteur (50 %), nombre de jeux de l'aperçu.

## Ajouts du 2026-12-05 (essai d'Antoine)
- Pays et langue passent dans la barre du haut, pour tous (réglages : seul le contenu adulte reste) ; sur téléphone, drapeau et symbole de devise en haut à droite.
- « Tout » n'est plus verrouillé : le visiteur le lit avec tous les tris et filtres génériques (remise, avis, prix, étiquettes, recherche, lettre), sans « Recommandé » ni À offrir/Suivis/Liste de souhaits. Le tri à la main doit donner envie de se connecter pour « Pour vous ».
