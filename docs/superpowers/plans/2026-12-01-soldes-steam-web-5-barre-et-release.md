# Barre de navigation et release 1.0 – Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (exécution directe déjà choisie).

**Goal:** Barre en haut avec le logo Prisme et le nom « Steam Promo Tracker », puis version 1.0.0.

**Architecture:** `Shell` rend une seule barre en haut (marque et navigation), mise en forme selon la largeur. L'écran Semaine place les onglets au-dessus du titre dès 700 px, dans une bande pleine largeur, et sous le titre en dessous. Le logo est le fichier `web/public/icon.svg`, affiché par `<img>`.

**Tech Stack:** inchangée (React, Vite, Vitest, Playwright).

**Spec:** `docs/superpowers/specs/2026-12-01-soldes-steam-barre-navigation-design.md` ; logo `docs/superpowers/specs/2026-12-01-logo-prisme.svg`.

## Global Constraints

- Nom : « Steam Promo Tracker » ; nom court « Promo Tracker ».
- Ne pas renommer : dossiers, paquets `@soldes/*` et `soldes-steam`, base, volumes et projet Docker, adresses, clés de stockage de l'appareil, préfixe de cache `soldes-coquille-`.
- Politique de contenu inchangée : aucun style en ligne, aucun `data:`, pas de `dangerouslySetInnerHTML`. Texte visible dans les dictionnaires fr et en.
- Seuil téléphone : 700 px. Largeur du contenu : 1200 px au plus. Zones à toucher : 44 px au moins. Aucun défilement horizontal dès 320 px.
- La mention « non affiliée à Valve » reste visible sur chaque écran.
- Aucun élément du logo, de la police ou des images de Valve. `sw.js` : adresse et gestionnaires de notification inchangés.
- Aucune clé dans le code, les fichiers versionnés, les fixtures ou les journaux. Les essais n'appellent jamais Steam.

## Review Focus

1. 320 px, français et anglais : le nom et les trois liens tiennent, sans coupure ni défilement.
2. Au clavier après défilement : l'élément qui reçoit le focus n'est pas caché sous la barre fixée.
3. Application installée sur un appareil à encoche : rien sous l'encoche, avant et après défilement.
4. Redimensionnement autour de 700 px : une seule rangée de catégories, recherche et jeu ouvert conservés.
5. Retour de la 1.0 à la version précédente : les données et la session restent utilisables.

---

### Task 1: Nom « Steam Promo Tracker »

**Files:** Modify `web/src/i18n/{fr,en}.ts`, `web/index.html`, `web/public/manifest.webmanifest`, `web/public/sw.js`, `server/src/push/message.ts` ; Test `web/test/{shell,sw}.test.ts`, `server/test/push.db.test.ts`

- [ ] **Step 1:** Essais : titres de notification `"Steam Promo Tracker"` (les deux fichiers existants) ; manifeste `name === "Steam Promo Tracker"`, `short_name === "Promo Tracker"` ; aucun de ces six fichiers sources ne contient « Soldes Steam ».
- [ ] **Step 2:** `npm run test:all` → FAIL sur ces essais
- [ ] **Step 3:** Remplacer (dont `<noscript>` et `app.name`).
- [ ] **Step 4:** `npm run test:all` → PASS
- [ ] **Step 5:** commit `feat: nom Steam Promo Tracker`

### Task 2: Logo Prisme, icônes et marque

**Files:** Modify `web/public/{icon.svg,icon-192.png,icon-512.png,apple-touch-icon.png}` ; Create `web/src/components/Brand.tsx` ; Modify `web/src/App.tsx`, `web/src/views/SignedOut.tsx` ; Test `web/test/{shell.test.ts,app.test.tsx}`

**Interfaces:** Produces `Brand({ t }: { t: Translate })` : image `/icon.svg` avec `alt=""`, puis `<span>` du nom. Sans lien ; l'appelant l'entoure.

- [ ] **Step 1:** Essais : `icon.svg` identique au logo de la conception ; sur « connexion » et « serveur injoignable », un titre de niveau 1 nommé « Steam Promo Tracker » contient `img[src="/icon.svg"][alt=""]`. Les essais de tailles PNG existants restent.
- [ ] **Step 2:** `npm test -w @soldes/web` → FAIL
- [ ] **Step 3:** Copier le SVG. PNG 192, 512, 180 : Prisme centré sur fond opaque `#18212d`, à environ 78 % de la largeur, rendus une fois avec Chrome. Écrire `Brand` ; l'utiliser dans les deux `<h1>`.
- [ ] **Step 4:** PASS ; lire les trois PNG.
- [ ] **Step 5:** commit `feat: logo Prisme et icônes`

### Task 3: Barre en haut

**Files:** Modify `web/src/components/Shell.tsx`, `web/src/views/Settings.tsx`, `web/src/styles/{app,tokens}.css` ; Test `web/test/app.test.tsx`, `web/e2e/app.spec.ts`

**Interfaces:** `Shell` garde ses propriétés. Structure : `header.topbar > .topbar-in > (Link.brand > Brand) + nav.nav` ; puis `main.main` ; puis `footer.footer` (mention). La marque mène à `{ name: "week", weekStart: null, category: null, game: null }`. Variable CSS `--haut-fixe` : hauteur occupée par ce qui reste collé en haut.

- [ ] **Step 1:** Essais unitaires : lien nommé « Steam Promo Tracker » vers `/` ; navigation « Navigation principale » avec `aria-current` ; mention présente une seule fois sur Semaine, Historique et Paramètres.
  Essais navigateur, aux tailles existantes : la navigation est en haut (`y < 120`), plus rien de collé en bas ; ≥700 : marque et liens sur la même ligne ; <700 : liens sous la marque, trois largeurs égales, hauteur ≥ 44 ; après défilement au bas de la page à 390 px, la navigation est à `y` entre 0 et 1 et la marque hors écran ; à 320 px en français et en anglais, aucun libellé coupé (`scrollWidth <= clientWidth` pour chaque lien et la marque) ni défilement horizontal.
- [ ] **Step 2:** unitaires puis e2e → FAIL
- [ ] **Step 3:** Écrire. <700 : `header` collant avec un `top` négatif égal à la rangée de la marque, pour que seuls les liens restent. `env(safe-area-inset-top)` : un fond opaque couvre l'encoche et rien d'utile n'y passe, avant et après défilement. `env(safe-area-inset-bottom)` passe au pied de page. Retirer la colonne, la barre du bas et `.settings-notice`. `html { scroll-padding-top: var(--haut-fixe) }`.
- [ ] **Step 4:** PASS
- [ ] **Step 5:** commit `feat: barre de navigation en haut`

### Task 4: Barre des catégories et mise en page

**Files:** Modify `web/src/views/Week.tsx`, `web/src/styles/app.css` ; Test `web/test/week.test.tsx`, `web/e2e/app.spec.ts`

**Interfaces:** Consumes `--haut-fixe`. `Week` rend `.tabs-bar > CategoryTabs` avant le titre si `min-width: 700px`, sinon après ; le reste de l'écran est dans `.page` (1200 px au plus, centré). Les autres écrans utilisent aussi `.page`.

- [ ] **Step 1:** Essais unitaires (avec le faux `matchMedia` de `category.test.tsx`) : à 900, la navigation « Catégories » précède le `h1` ; à 390, elle le suit ; il n'y en a qu'une.
  Essais navigateur : à 900 et 1440, la bande fait la largeur de la fenêtre, ses liens sont alignés à gauche avec le titre, et après défilement elle est à `y` = 0 ; à 1440, l'aperçu défilé commence sous elle ; à 390, les onglets défilent avec la page ; en tabulant en arrière après défilement, le haut de l'élément actif est ≥ au bas de ce qui est collé (900 et 390) ; la fiche et son bouton « Fermer » passent au-dessus des barres (`elementFromPoint` sur le bouton) ; à 900 → 600 → 900, la recherche saisie et `?jeu=` sont conservés ; contenu ≤ 1200 px à 1920.
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Écrire. Le déplacement des onglets ne doit pas remonter `CategoryView`. Garder les essais « grand jeu sans vide » et proportions ; s'ils échouent, réajuster les seuils de l'accueil. Captures à 320, 390, 900, 1100, 1440, 1920 : les lire.
- [ ] **Step 4:** unitaires, types, construction, e2e complets → PASS
- [ ] **Step 5:** commit `feat: barre des catégories sur grand écran`

### Task 5: Préparer la version 1.0.0

**Files:** Modify `package.json`, `server/package.json`, `web/package.json`, `package-lock.json`, `docs/serveur.md`, `CLAUDE.md` ; Create `README.md`, `CHANGELOG.md` ; Test `server/test/deploy.test.ts`

- [ ] **Step 1:** Essais : les trois `package.json` portent `1.0.0` ; `CHANGELOG.md` contient `## 1.0.0` ; le guide a une section « Passer à la version 1.0 » où la sauvegarde `(umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-avant-1.0.sql)` précède `docker compose up -d --build`, avec `git switch main`, la note de la branche de départ et un retour arrière ; `README.md` renvoie à `docs/serveur.md` et dit « non affiliée à Valve ».
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Rédiger. Le guide : retour par `git switch --detach <commit ou étiquette notée avant la mise à jour>` ; application déjà installée : nom et icône peuvent tarder ou demander une réinstallation, qui oblige à réactiver les notifications ; « Mettre à jour » suit `main`. README et CHANGELOG disent ce qui n'a pas été essayé. Aucun fichier de licence (choix de l'utilisateur). `npm install --package-lock-only` pour le verrou.
- [ ] **Step 4:** `npm run test:all && npm run typecheck && npm run build -w @soldes/web`, e2e Chrome, `docker compose config --quiet`, `npm audit` → PASS, puis de même sur un clone neuf. Essayer le retour arrière : tests de `082bd8f` sur une base écrite par la 1.0 → PASS.
- [ ] **Step 5:** commit `chore: préparer la version 1.0.0` ; pousser la branche.

---

## Après la relecture finale : publier la 1.0

**Attend l'accord de l'utilisateur sur le moment (après ses essais sur le VPS, conseillé, ou tout de suite).**

1. Vérifier que `origin/main` est un ancêtre de la branche ; sinon s'arrêter.
2. `git switch main && git merge --no-ff feat/barre-navigation -m "chore: version 1.0.0"` ; tests complets sur le résultat.
3. `git tag -a v1.0.0 -m "Steam Promo Tracker 1.0.0"` ; `git push origin main v1.0.0` (jamais de push forcé).
4. Créer la « Release » GitHub avec les notes du CHANGELOG si l'accès le permet ; sinon donner à l'utilisateur le lien de création.
5. Ne supprimer aucune branche.
