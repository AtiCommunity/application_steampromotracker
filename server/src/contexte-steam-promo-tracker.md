# Steam Promo Tracker — contexte de reprise (état au 2026-12-02, 12 h 50)

À donner au projet Claude comme document de connaissance. Il résume tout ce qui a été fait, décidé et reste à faire. Aucune clé, aucun mot de passe n'y figure, et il ne faut jamais en ajouter.

## 1. L'utilisateur et la façon de travailler

- Antoine Robin, professeur d'électronique ; **écrit en français : répondre en français**. Fuseau Europe/Paris.
- Projet : site web React + serveur Node.js/Fastify + PostgreSQL, hébergé sur son VPS (Docker Compose + Caddy). Domaine de production : https://steampromotracker.fr.
- Dépôt : https://github.com/AtiCommunity/application_steampromotracker. Branche de travail : `feat/pour-vous-gouts`. **Pull Request #2 « 1.0 » vers `main`, ouverte.**
- **Jamais de fusion, d'étiquette de version ni de suppression de branche sans demande explicite de l'utilisateur.** Il teste et valide lui-même avant.
- Il valide les cadrages par « go ». Il aime les maquettes avant les choix visuels. Il laisse carte blanche sur le style (ambiance Steam sans copier : ni logo, ni police, ni images de Valve ; mention « non affiliée à Valve » visible).
- Commits : Conventional Commits **en français**, terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` et une ligne `Claude-Session: …`. Texte de Pull Request terminé par la ligne « Generated with Claude Code » et le lien de session.

## 2. Règles à ne jamais enfreindre

- **Aucune clé d'API, aucun mot de passe, aucun identifiant d'accès** dans un fichier versionné, une fixture, un journal, un message d'erreur ou la conversation. Les clés passent par des variables d'environnement définies par l'utilisateur. Une tâche planifiée de l'utilisateur (« Promos Steam ») contient une clé Steam en clair : ne jamais la répéter, la copier ni l'utiliser.
- Les essais automatiques n'appellent jamais Steam ni un vrai service de notification. **Les commandes qui appellent Steam sont lancées par l'utilisateur.**
- Seul `server/src/steam/` fait des appels de données à Steam. SteamDB n'est jamais utilisé. Aucune génération de texte par IA dans l'appli.
- Toute requête portant sur un compte est filtrée par l'identifiant du compte connecté.
- Tout texte visible vient de `web/src/i18n/fr.ts` et `en.ts` (mêmes clés).
- Politique de contenu (CSP) inchangée : pas de script ni style en ligne, pas de `data:`, pas de police externe. `deploy/Caddyfile` et le service worker `web/public/sw.js` ne changent pas.
- Pas de rafraîchissement automatique de page. Pas de page imitant la connexion de Steam (une page de connexion à l'identité de l'appli).
- Développement piloté par les tests. Sur le VPS, rien ne s'installe hors Docker.
- Les noms de dossiers, paquets, base, volumes Docker et clés de stockage gardent « soldes ».

## 3. Architecture

- Le serveur collecte seul, toutes les 5 h, le catalogue des promos (de -1 % à -100 %) **par pays** (FR, US), rangé par semaine (lundi). Chaque compte est ensuite « classé » à partir de ce catalogue partagé.
- Tables principales (`server/src/db/migrations/001_init.sql`) : `accounts`, `sessions`, `libraries`, `catalog_runs`, `catalog_games` (un jeu par pays et semaine, avec `search_name`, `final_cents`, `discount_pct`), `game_infos` (étiquettes `tag_ids`, avis, `quality` = borne de Wilson), `tags`, `collections`, `account_scores` (score « Pour vous »), `collection_failures`, `push_subscriptions`, `settings`.
- Collecte : `server/src/collect/` (`catalog-collector.ts`, `classify.ts`, `scheduler.ts`). Classement et goûts : `server/src/selection/` (`rank.ts`, `ranking-rules.ts`, `week.ts`, `search-text.ts`). Notifications : `server/src/push/` (`send.ts` avec `PushSender`, `message.ts` ; **les envois automatiques n'existent pas encore**, seule la notification de test).
- Politique de la 1.0 : on **réécrit `001_init.sql`** (pas de migration) ; une base d'un ancien schéma doit être recréée. Après la sortie de la 1.0, les changements de structure passeront par `002_…sql`.
- API (`server/src/api.ts`, types seuls, partagés avec le web) :
  - `GET /api/weeks`, `GET /api/weeks/:semaine` (accueil : `leads` de tailles 6/5/5/10, `total`, `hidden`, `taste`).
  - `GET /api/weeks/:semaine/games?category&search&letter&sort&dir&offset` → `{ total, games }`, 50 par page, 60 lectures par minute par route et par session. Catégories : `forYou`, `topRated`, `discounts`, `news`, `gifts` (« À offrir » : ses jeux possédés en promo), `all`. Tris : `recommended` (ordre propre à la catégorie, promos finies à la fin, sans sens), `discount`, `price`, `reviews`, `name` ; sens `asc`/`desc` (naturel : remise et avis décroissant, prix et nom croissant). `letter` : `A`–`Z`, `0-9` ou `#`.
  - `/api/me` (profil, remise minimale enregistrée sur le compte), `/api/push/*`, authentification Steam OpenID. Inscription libre (les codes d'invitation ont été retirés).
- Web (`web/src/`) : `data/useList.ts` (liste paginée, recherche différée de 300 ms, repli sur la copie gardée), `views/week/ListView.tsx`, `Home.tsx`, `Week.tsx`, `components/` (`Pagination.tsx`, `Alphabet.tsx`, `Tags.tsx`, `GameRow.tsx`, `GameTile.tsx`, `DiscountFilter.tsx`…), `device/store.ts` (stockage local, préfixe `soldes:`).
- Hors connexion : 12 semaines gardées ; par liste (6 listes au plus) **10 pages au plus** de 50 jeux, enregistrées seulement pour la requête par défaut (sans recherche, lettre ni tri). Une page jamais lue hors connexion affiche l'erreur « Pas de connexion au réseau. » et garde la page affichée.

## 4. Ce qui a été fait (1.0 en préparation)

- Site React TypeScript remplaçant les applications séparées ; style inspiré de Steam ; barre de navigation en haut avec logo « Prisme » ; bouton « Se déconnecter » dans la barre.
- Catalogue partagé par pays, collecté par le serveur seul ; inscription libre ; base repliée dans `001_init.sql`.
- **Toutes les catégories sont des listes du catalogue entier de la semaine**, classées, avec recherche (sans casse ni accents), tri et sens, **pagination par pages de 50** (Précédent, numéros, Suivant, « Page X sur Y » centrée sous la liste) et **alphabet** (une seule ligne : Tous, 0-9, A–Z, #). « Pour vous » = 90 % goûts (temps de jeu et étiquettes rares de la bibliothèque) / 10 % qualité ; sans temps de jeu elle suit les avis.
- Étiquettes de la boutique sur chaque jeu : 5 au plus dans les lignes et tuiles, deux rangées au plus (hauteur fixe, rien coupé en deux), toutes dans la fiche.
- Remise minimale : un filtre des listes, enregistré sur le compte.
- Dernier commit poussé : `5c1ed66` (pagination centrée sous la liste, alphabet sur une ligne). Tests au dernier passage : 504 serveur, 322 web, 51 e2e (Chrome), construction de l'image Docker de test réussie.

## 5. En attente et ouvert

1. **Production en erreur 500** sur `GET /api/weeks/2026-11-30` : diagnostic probable, base de l'ancien schéma (tables `account_scores`, colonne `game_infos.quality` absentes). Procédure proposée : sauvegarde `pg_dump`, `docker compose down`, suppression du **seul** volume `pgdata` (jamais `down -v`), puis `docker compose up -d --build`. Ou une migration `002` pour garder les comptes. **L'utilisateur n'a pas répondu.**
2. Non vérifié : la forme réelle de la liste d'étiquettes de Steam ; la première collecte du catalogue sera plus longue (≈ 15 000 jeux par pays) ; Firefox, Safari, vrais appareils.
3. Propositions non lancées : zone DNS OVH via le connecteur ; redirection de l'ancien nom de domaine dans Caddy.
4. **Plan 7 « version 1.1 » écrit, non exécuté** : `docs/superpowers/plans/2026-12-02-soldes-steam-1-1-ameliorations.md` (dans le dépôt, branche `feat/pour-vous-gouts`, à commiter). Il reprend 5 améliorations, en 12 tâches sur une branche `feat/1-1-ameliorations` coupée de `main` après la sortie de la 1.0 :
   - A. Filtres par étiquettes (3 au plus, toutes requises) et prix maximum (`tags`, `maxPrice`, route `/tags`).
   - B. Suivre / masquer un jeu (table `game_marks`, catégorie « Suivis », jeux masqués dans les réglages).
   - C. Historique de prix d'un jeu (courbe, « plus bas relevé depuis le … », pas « de l'histoire de Steam »).
   - D. Catégorie « Mes envies » (liste de souhaits Steam, lecture non fatale ; **point d'accès Steam non vérifié : l'utilisateur lance la commande de contrôle**).
   - E. Alertes automatiques : table `alerts`, **un résumé par jour** à l'heure choisie (`notify_hour`, 18 h par défaut, heure de Paris), types suivis / souhaits / goûts, réglages dans les paramètres.
   - Décisions prises à sa place, à lui faire relire : migration `002` ; « masquer » n'influence pas « Pour vous » ; une alerte par jeu et par semaine.
   - Exécution : sous-agents recommandés (la tâche 9 dépend des 3 et 7) ; **choix de l'utilisateur en attente**.

## 6. Environnement de test de l'atelier (peut changer)

- Préfixe : `cd /home/claude/soldes-steam && export PATH=/tmp/essai-outils.oVUECA/node_modules/node/bin:$PATH TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/soldes_test`.
- La base de test (port 5433) s'arrête entre deux appels : lancer `sh /tmp/pg.sh` d'abord. Suites serveur + web + types : `sh .superpowers/run.sh`. E2E (51 tests Chrome, construit aussi le site et vérifie la CSP) : `(timeout 580 sh /tmp/e2e.sh 25)`. Image Docker de test : `timeout 500 sh /tmp/image.sh` (après `git add -A` si des fichiers sont supprimés).
- Commandes du dépôt : `npm test`, `npm run test:all` (exige `TEST_DATABASE_URL`), `npm run typecheck`, `npm run build -w @soldes/web`, `npm run e2e -w @soldes/web`. Tests web : `--configLoader runner`.
- Journal d'avancement : `.superpowers/sdd/2026-12-02-soldes-steam-web-6-catalogue-partage/progress.md`. Documents à tenir à jour à chaque évolution : `README.md`, `CHANGELOG.md`, `CLAUDE.md` (section « État »), `docs/serveur.md`.
- Cette atelier ne sait pas créer de Pull Request avec `gh pr` : utiliser l'API REST de GitHub.

## 7. Pour reprendre

Dans le projet : relire ce fichier, puis demander à l'utilisateur (a) sa décision sur la base de production, (b) son choix d'exécution du plan 1.1. Si le dépôt n'est pas accessible dans le projet, le rattacher d'abord (`feat/pour-vous-gouts`, PR #2).
