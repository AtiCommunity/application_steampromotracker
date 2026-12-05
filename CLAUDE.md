# Steam Promo Tracker

Application web installable (PC et mobile), avec un serveur sur VPS, qui présente les soldes Steam de la semaine et leur historique.

## À lire avant de travailler

- Conception validée : `docs/superpowers/specs/2026-11-30-soldes-steam-web-design.md`. Elle fait foi.
- Catégories de la semaine : conception `docs/superpowers/specs/2026-12-01-soldes-steam-categories-design.md` (complète la précédente), plan 4 `docs/superpowers/plans/2026-12-01-soldes-steam-web-4-categories.md`, branche `feat/categories-semaine`.
- Plan 3 : `docs/superpowers/plans/2026-12-01-soldes-steam-web-3-application.md` (application web), branche `feat/application-web` ; exécuté, essais sur le VPS et sur de vrais appareils à faire (voir État).
- Plan 2 : `docs/superpowers/plans/2026-11-30-soldes-steam-web-2-serveur.md`, branche `feat/serveur` (suivie par le VPS), essayée sur le VPS (voir État).
- Plan 1 (essai Steam) : `docs/superpowers/plans/2026-11-30-soldes-steam-web-1-essai-steam.md`, encore ouvert (voir État).

## État

- Version 1.0.0 en cours : la Pull Request #1 (`feat/barre-navigation`) a été **fermée sans fusion**. Le travail continue en trois branches successives (plan 6 : `docs/superpowers/plans/2026-12-02-soldes-steam-web-6-catalogue-partage.md`, conception : `docs/superpowers/specs/2026-12-02-soldes-steam-catalogue-partage-design.md`) : A `feat/retrait-invitations` (inscription libre, plus de code d'invitation, migrations repliées en `001_init.sql`), B `feat/catalogue-partage` (catalogue collecté par le serveur seul, « À offrir », « Tout »), C `feat/pour-vous-gouts` (« Pour vous » par les goûts, diagnostic). Une nouvelle Pull Request « 1.0 » vers `main` sera ouverte à la fin : ni fusion ni étiquette `v1.0.0` sans demande de l'utilisateur. La base de la 1.0 est recréée (pas de migration) : `docs/serveur.md`, « Passer à la version 1.0 ».
- La remise minimale est un filtre des listes, enregistré sur le compte, qui s'applique à toutes les semaines ; la collecte part toujours de 1 % (toutes les promos) ; les sélections restent à 50 % : `docs/superpowers/specs/2026-12-01-soldes-steam-filtre-remise-design.md` (remplace `…-seuil-affichage-design.md`).
- Les noms de dossiers, de paquets, de la base, des volumes Docker, les adresses et les clés de stockage gardent « soldes » : les renommer ferait perdre des données.
- Plan 4 (catégories de la semaine) : tâches 1 à 10 faites. Essayé dans l'atelier avec Chrome et une fausse API seulement. Restent : Docker, Firefox et WebKit, vraies images et vrais appareils, durée de la nouvelle collecte (`docs/serveur.md`, « Passer aux catégories » et section 6).
- Plan 3 (application React, `web/`) : tâches 1 à 13 faites. Essayée dans l'atelier avec Chrome et une fausse API seulement. Restent : Docker (images non constructibles dans l'atelier, dont `e2e`), Firefox et WebKit, vrais appareils (liste dans `docs/serveur.md`, section 6). Le VPS suit encore `feat/serveur`.
- Plan 2 (serveur) : terminé et relu. Essais de l'utilisateur sur le VPS (2026-12-01) réussis : HTTPS, connexion Steam, première liste, images, notifications sur Linux et Android (page ouverte et fermée), données conservées après redémarrage. Non confirmés : tests dans Docker, durée de collecte, comparaison de cinq jeux avec la boutique, Windows, collecte planifiée de 5 h.
- Plan 1, branche `feat/essai-steam-ts` : tâches 1 et 2 terminées (cinq captures, compte de l'utilisateur ; décision : continuer). Tâches 3 à 5 terminées. Tâche 6 : rapport lancé avec succès sur le VPS (FR 50 et 70 %, US) ; restent la comparaison avec la boutique, les devises GB, CH et CA, et le plafond de promos (2000, atteint).
- À vérifier avant d'ouvrir à d'autres : bibliothèque publique et privée d'un autre compte.
- Exécution choisie : directe (`superpowers:executing-plans`).
- Les commandes qui appellent Steam sont lancées par l'utilisateur, avec ses clés : ne jamais en lancer (ni le serveur réel, ni un relevé du catalogue) sans lui.
- Branche B `feat/catalogue-partage` terminée (tâches 5 à 13) : le serveur collecte seul le catalogue (`catalog/`, `collect/catalog-collector.ts`), `collect/classify.ts` classe un compte, « À offrir » et « Tout » (`GET /api/weeks/:semaine/all`), 60 lectures par minute et par session et par route. Les journaux disent `catalogue FR` et `classement du compte`. Conservation illimitée pour l'instant : surveiller le volume (`docs/serveur.md`).
- Branche C `feat/pour-vous-gouts` terminée (tâches 14 à 16) : « Pour vous » à 90 % goûts (`selection/rank.ts`, `collections.taste`), message sans goûts, commande `diagnose:foryou` (`admin.ts`). Reste la relecture finale et la Pull Request « 1.0 ».
- Évolution « toutes les catégories comme Tout » (sur `feat/pour-vous-gouts`) : chaque catégorie est une liste du catalogue entier lue par `GET /api/weeks/:semaine/games?category=&search=&letter=&sort=&dir=&offset=` (`letter` : `A`–`Z`, `0-9` ou `#`, sur `search_name`) (50 par page, `routes/weeks.ts`, règles `RULES`) ; `GET /api/weeks/:semaine` ne rend plus que l'accueil (`leads`, `total`, `hidden`, `taste`). « Pour vous » classe tout le catalogue par les goûts (table `account_scores`, `game_infos.quality`). Côté web : `data/useList.ts` + `views/week/ListView.tsx` ; `components/Pagination.tsx` et `Alphabet.tsx` ; `device/store.ts` garde 6 listes de 10 pages au plus (pages lues de la liste sans recherche ni lettre, avec leur remise) ; changer de page hors connexion vers une page non gardée affiche `error.offline`. La route `/all` n'existe plus.
- Accueil par rubriques (PR #27, `feat/accueil-par-rubriques`, conception `docs/superpowers/specs/2026-12-03-accueil-par-rubriques-design.md`) : `leads` donne aussi `gifts`, `wishlist`, `followed` (5 jeux) ; l'accueil montre les sept rubriques (celles du compte restent, vides, avec leur explication) ; la barre n'a que « Accueil » et « Tout », les autres rubriques s'ouvrent par « Tout voir » (`?categorie=`) avec « ← Accueil » ; le rang de Mieux notés suit la page.
- Plan 8 (harmonisation de l'interface, `docs/superpowers/plans/2026-12-02-soldes-steam-web-8-harmonisation-interface.md`, conception `docs/superpowers/specs/2026-12-02-harmonisation-interface-design.md`) : exécuté sur `feat/harmoniser-interface`, Pull Request #5 (brouillon). Textes « le site », boutons pleins, réglages en quatre groupes (déconnexion confirmée dans « Compte Steam », suppression renommée « Supprimer mes données du site »), pied de page avec logo et version, ambiance « Nuit lumineuse » animée (cascade des 6 premières cartes, `prefers-reduced-motion` respecté). Essayé avec Chromium seulement : restent Firefox, WebKit et vrais appareils (dégradés, `backdrop-filter`, focus).
- Plan 7 (cinq améliorations, dans la 1.0 par décision de l'utilisateur du 2026-12-02) : `docs/superpowers/plans/2026-12-02-soldes-steam-1-1-ameliorations.md`, **exécuté** (tâches 1 à 12, sur `feat/pour-vous-gouts`, Pull Request #2). Existe : `GET /api/weeks/:semaine/games` accepte `tags` (1 à 3) et `maxPrice` ; `GET /api/weeks/:semaine/tags` ; `PUT`/`DELETE /api/games/:appid/mark` et `GET /api/marks` (`routes/marks.ts`, 500 marques au plus, catégorie `followed`) ; `GET /api/games/:appid/history` (26 semaines, `routes/history.ts`) ; lecture de la liste de souhaits dans `collect/classify.ts` (`steam/wishlist.ts`, `collections.wishlist_state` : ok, stale, private, none) et catégorie `wishlist` (« Mes envies ») ; tables `game_marks`, `wishlists`, `alerts` et colonnes `accounts.notify_*`, `last_digest_at` dans `001_init.sql` (pas de migration) ; `collect/alerts.ts` (`queueAlerts`) ; `push/digest.ts` (`sendDigests`, heure de Paris) appelé par l'option `digests` du `Scheduler` ; réglages des alertes dans `views/settings/Notifications.tsx`. Décisions : masquer n'influence pas « Pour vous » ; une alerte par jeu et par semaine (une remise qui monte ensuite ne ré-alerte pas) ; jeux possédés jamais alertés ; un jeu suivi et en envie donne un seul message ; envois au moins une fois (un plantage avant le COMMIT peut répéter le résumé). **Non vérifié** : le point d'accès `IWishlistService/GetWishlist` et la forme de sa réponse (l'utilisateur lance la commande de `docs/essai-steam.md`) ; vrais appareils ; Firefox et WebKit ; l'image Docker et `docker compose run --rm tests` (non lancés dans l'atelier) ; e2e en Chromium seulement.
- Accueil visiteur (PR #51, `feat/accueil-visiteur`, conception `docs/superpowers/specs/2026-12-05-accueil-visiteur-design.md`, plan `docs/superpowers/plans/2026-12-05-accueil-visiteur.md`) : sans session, `views/Visitor.tsx` remplace la page de connexion (aperçu de trois rubriques, bandeau fermable ; « Tout » ouvert avec tous les tris et filtres sauf ceux du compte : ni « Recommandé », ni À offrir/Suivis/Liste de souhaits ; pays et langue dans la barre du haut ; Historique ouvert : `views/VisitorHistory.tsx`, semaines passées et courbe de prix) ; le serveur lit `GET /api/public/home`, `/api/public/games`, `/api/public/tags`, `/api/public/weeks` et `/api/public/games/:appid/history` (`routes/public.ts`, validation partagée `parseListQuery`/`weekTags` de `routes/weeks.ts`) avec `listCatalog` (`routes/weeks.ts`, lecteur `visitor`). Réglages du visiteur sous `visiteur:*` (hors `soldes:*`, effacé au démarrage). Essayé en Chromium avec une base locale ; reste l'essai d'Antoine sur le serveur de test.
- Les plans de notifications et de finition (annoncés comme 4 et 5 avant les catégories) ne sont pas écrits. Les rédiger avec `superpowers:writing-plans`, un à la fois, après la réussite de l'étape précédente.
- L'ancien code Python (abandonné pour le tout TypeScript) reste dans l'historique : commit `f292c1c`.

## Git

- Dépôt : `git@github.com:AtiCommunity/application_steampromotracker.git` (anciennement `application_SteamPromotion`)
- Ne pas développer sur `main`. Une branche par sujet : `feat/…`, `fix/…`, `docs/…`, `chore/…`, `test/…`, `refactor/…`, en minuscules avec des tirets.
- Messages de commit au format Conventional Commits (`feat:`, `fix:`, `docs:`…).

## Règles

- Communiquer en français.
- Ne jamais écrire une clé d'API, un mot de passe ou un identifiant d'accès dans un fichier versionné, une fixture, un journal ou la conversation. Les clés passent par des variables d'environnement, définies par l'utilisateur.
- SteamDB n'est jamais utilisé.
- Seul `server/src/steam/` définit les appels à l'API de données Steam.
- La génération de texte par IA dans l'application a été retirée du projet.
- Compatibilité : versions à jour des navigateurs courants ; détecter les capacités, pas le nom du navigateur.
- Développement piloté par les tests.
- Sur le VPS, rien ne s'installe en dehors de Docker et Docker Compose : tout s'exécute en conteneur, y compris l'essai Steam (`docker compose run --rm steam`). Serveur : `docker compose up -d --build` ; tests avec base : `docker compose run --rm tests` (voir `docs/serveur.md`).
- Vérifications automatiques (MegaLinter, tests, e2e) et versions (release-please) : `docs/ci.md`.
- Commandes de développement : `npm test` (sans base), `npm run test:all` (exige `TEST_DATABASE_URL`), `npm run typecheck`, `npm run build -w @soldes/web` (construit et vérifie la politique de contenu), `npm run e2e -w @soldes/web` (`E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=…` pour un Chromium déjà installé).

## Atelier web (`web/`)

- Tout texte visible vient de `web/src/i18n/` (français et anglais).
- Politique de contenu (`server/src/content-policy.ts`) : aucun script ni style en ligne, aucun `data:`, aucune police ni feuille d'un autre site ; seules les images des jeux viennent d'ailleurs. Pas de `dangerouslySetInnerHTML`.
- `web/public/sw.js` n'intercepte jamais `/api/` ; garder son adresse et ses gestionnaires de notification (les abonnements en dépendent).
- Les types de l'API viennent de `server/src/api.ts`, qui reste sans import.
- La clé personnelle n'est ni gardée sur l'appareil ni journalisée.
- Les tests du web se lancent avec `--configLoader runner` : dans l'image, `node` ne peut pas écrire à côté de la configuration.
- Style inspiré de l'ambiance de Steam sans le copier (ni logo, ni police, ni images de Valve) ; la mention « non affilié à Valve » reste visible.
