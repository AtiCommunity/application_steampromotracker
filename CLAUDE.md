# Steam Promo Tracker

Application web installable (PWA, PC et mobile) : un serveur sur VPS collecte les soldes Steam de la semaine et leur historique, le site les présente (« Accueil » par rubriques, « Tout », fiche du jeu, historique, « Pour vous »). Répondre en français, messages courts. Lire ce fichier avant d'explorer, puis ne lire que les fichiers utiles (pas de brainstorming ni de plan pour un bug ou un petit ajustement).

## Architecture

Monorepo npm (`server/` = `@soldes/server`, `web/` = `@soldes/web`), Node ≥ 26, TypeScript partout.

- **Serveur** (`server/src/`) : Fastify 5 + PostgreSQL (`pg`), sans ORM. Points d'entrée : `main.ts` (démarrage), `app.ts` (routes, plugins), `admin.ts` (commandes d'administration). Dossiers : `routes/` (API, dont `public.ts` pour les visiteurs), `collect/` (collecteur de catalogue `catalog-collector.ts`, `classify.ts` = classement d'un compte, `alerts.ts`, `scheduler.ts`), `selection/` (« Pour vous » : `rank.ts`, `references.ts`, `similarity.ts`, `diversify.ts`), `steam/` (**seul** endroit qui appelle l'API Steam), `push/` (notifications web push et résumé quotidien), `events/` (flux SSE), `auth/`, `accounts/`, `security/`, `db/` (pool, migrations), `demo/` (données fictives).
- **Types de l'API** : `server/src/api.ts`, sans import ; le web les réutilise.
- **Collecte** : le serveur collecte seul le catalogue (toutes les promos dès 1 %), par pays/devise (9 devises), planifiée à 5 h (heure de Paris) par `Scheduler` ; le classement des comptes vient ensuite.
- **Temps réel** : `GET /api/events` (SSE, `events/hub.ts`, en-tête `X-Live-Id`) annonce `collected` et `account` ; côté web `data/useLive.ts` + `LiveBanner`.
- **Web** (`web/src/`) : React + Vite. `views/` (écrans), `components/`, `data/` (lecture API, `useList.ts`, `clock.ts`), `device/` (stockage local), `i18n/` (FR/EN + `langs/`), `session/`. `web/public/sw.js` = service worker. Hors connexion : coquille + listes gardées sur l'appareil.
- **Mode démo** : `DEMO_DATA=1` (seulement dans `compose.test.yaml`) remplace Steam par `server/src/demo/` (catalogue fictif, 52 semaines). Marqueur `settings.demo-data` contre tout mélange avec de vraies données.
- **Déploiement** : Docker Compose (`compose.yaml` prod avec Caddy, `compose.test.yaml` test privé via Tailscale, dossier `deploy/`). Rien ne s'installe sur le VPS hors Docker.

## Commandes

- `npm run typecheck` ; `npm test` (sans base) ; `npm run test:all` (exige `TEST_DATABASE_URL`, PostgreSQL) ; `npm run test:db -w @soldes/server` (essais avec base seulement).
- Un seul fichier : `npx vitest run chemin/fichier.test.ts` dans `server/` ; dans `web/` ajouter `--configLoader runner` (obligatoire dans l'image).
- `npm run build -w @soldes/web` (construit et vérifie la politique de contenu).
- e2e : `E2E_BROWSERS=chromium [E2E_CHROMIUM_PATH=…] npm run e2e -w @soldes/web` (Chromium seulement ; faux serveur dans `web/e2e/fake-server.ts`). Passer `--trace off` sauf besoin.
- Administration (dans le conteneur) : `node src/admin.ts account:list | account:disable <id> | push:test <id> | diagnose:foryou [id]` (`diagnose:foryou <id>` détaille le score de « Pour vous »). Sur le VPS, `spt aide` liste les mêmes commandes sous un nom court (`spt lien` = lien d'accès à la page `/admin` des statistiques ; voir `docs/serveur.md`).
- Sur le VPS : `docker compose up -d --build` ; tests avec base : `docker compose run --rm tests`. Détails : `docs/serveur.md`.

## Conventions

- Branche `type/description-courte` (`feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`, `ci/`), jamais `claude/…`, jamais de travail sur `main`.
- Commits et titres de PR en Conventional Commits **en français** (ex. `feat(web): agrandir les images sur téléphone`) ; release-please déduit les versions (`docs/ci.md`).
- Ouvrir la PR **en brouillon** dès le début ; la passer « prête » quand la CI est verte ; la remettre en brouillon si on la retravaille. **Jamais** de fusion dans `main`, d'étiquette ni de suppression de branche sans demande explicite d'Antoine (jamais la PR release-please sans demande à elle).
- Développement piloté par les tests. **Les tests n'appellent jamais Steam** ; les commandes qui appellent Steam (serveur réel, relevé du catalogue, `docs/essai-steam.md`) sont lancées par Antoine seul, avec ses clés.
- Aucune clé d'API, mot de passe ou identifiant dans un fichier, une fixture, un journal ou la conversation. SteamDB n'est jamais utilisé.
- Compatibilité : navigateurs courants à jour ; détecter les capacités, pas le nom du navigateur. Style inspiré de Steam sans copier (ni logo, ni police, ni images de Valve) ; mention « non affilié à Valve » visible.
- Langues : les 30 langues du magasin Steam (`server/src/locales.ts`, sans import, partagé avec le web) ; FR et EN sont la référence (`web/src/i18n/fr.ts`, `en.ts`), les autres sont un fichier par langue dans `web/src/i18n/langs/<code>.ts` (chargé à la demande, texte manquant = anglais, `admin.*` non traduit). Tout texte visible vient de `web/src/i18n/` ; une nouvelle phrase s'écrit en FR et EN. La langue par défaut suit le navigateur, sinon EN.
- Notifications : abonnement par appareil, sur action de l'utilisateur seulement (jamais d'invite automatique ni de réabonnement silencieux).

## Pièges connus

- **Migrations** (`server/src/db/migrations/NNN_nom.sql`, appliquées dans l'ordre) : avant d'en créer une, vérifier le prochain numéro **y compris dans les PR ouvertes** (collisions déjà arrivées) ; ne jamais modifier une migration déjà fusionnée.
- **Noms « soldes »** : dossiers, paquets, base, volumes Docker, adresses et clés de stockage gardent « soldes » (les renommer ferait perdre des données).
- **Stockage local** : `soldes:*` est effacé à la déconnexion ; les réglages visiteur vivent sous `visiteur:*` (effacés au démarrage de la session visiteur) ; le volume vidéo sous `lecteur:*` (conservé). Ne pas mélanger.
- **Visiteur** : routes `/api/public/*` (`routes/public.ts`), sans compte ; partager la validation (`parseListQuery`, `weekTags`) avec `routes/weeks.ts`, et ne jamais y exposer de donnée de compte.
- **Politique de contenu** (`server/src/content-policy.ts`) : pas de script/style en ligne, pas de `data:`, pas de police ni feuille externe, pas de `dangerouslySetInnerHTML` ; seules les images des jeux viennent d'ailleurs (médias : hôte vidéo Steam, `blob:`).
- **`sw.js`** n'intercepte jamais `/api/` ; garder son adresse et ses gestionnaires de notification (les abonnements en dépendent).
- **Caddy / Tailscale** : le flux SSE exige `flush_interval -1` ; l'instance de test (Tailscale seulement) ne reçoit pas les aperçus de lien Discord ni les vrais médias Steam ; elle peut suivre une branche de fonctionnalité.
- **Pagination serveur** : listes de 50 par page (`GET /api/weeks/:semaine/games`) ; `GET /api/weeks/:semaine` ne rend que l'accueil (`leads`). Le web garde 6 listes de 10 pages hors connexion.
- **Lectures limitées** : 60 par minute et par session et par route.
- **Responsive** : `e2e/responsive.spec.ts` balaie 320 à 1920 px et échoue au moindre débordement de la barre ; vérifier aussi mobile (< 700 px) et 700–1099 px.
- **Volume de la base** : `account_scores` et le catalogue grossissent ; un `DELETE` ne réduit pas le disque (voir `docs/serveur.md`, « Surveiller le volume »).

## Où sont les docs

- `docs/serveur.md` : installation, mise à jour, test privé, données fictives, essais à faire, sauvegarde, surveillance.
- `docs/ci.md` : CI commune de l'organisation (tests, e2e, MegaLinter) et release-please. `docs/essai-steam.md` : commandes Steam lancées par Antoine.
- `docs/superpowers/specs/` (conceptions, font foi) et `docs/superpowers/plans/` : historique des décisions par sujet, à lire seulement pour la zone touchée (ex. `…pour-vous-precis-design.md`, `…site-temps-reel-design.md`, `…accueil-visiteur-design.md`, `…serveur-test-donnees-fictives-design.md`).
- Conception d'origine : `docs/superpowers/specs/2026-11-30-soldes-steam-web-design.md`.
- Ancien code Python (abandonné) : commit `f292c1c`.
