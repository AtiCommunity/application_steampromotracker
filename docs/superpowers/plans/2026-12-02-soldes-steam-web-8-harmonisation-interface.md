# Harmonisation de l'interface : plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendre l'interface cohérente et plus « premium » : textes corrigés, réglages regroupés avec déconnexion confirmée, boutons pleins, pied de page simple, ambiance « Nuit lumineuse » animée.

**Architecture:** Changements dans `web/` seulement (React, CSS, i18n). Aucune API, aucune base, aucune migration. Les couleurs nouvelles deviennent des jetons de `tokens.css`, vérifiés par `test/contrast.test.ts` ; tout le reste du style vit dans `app.css`.

**Tech Stack:** React, Vite, Vitest + Testing Library (jsdom), Playwright (e2e, Chromium).

**Spec:** `docs/superpowers/specs/2026-12-02-harmonisation-interface-design.md` (maquettes : https://claude.ai/artifact/PvnJHPpKpkidYDy6zV5CzZ). Branche : `feat/harmoniser-interface`.

## Global Constraints

- Répondre et commenter en français ; commits en Conventional Commits français, avec les deux lignes d'attribution demandées par la session.
- Tout texte visible vient de `web/src/i18n/` (fr et en, mêmes clés, mêmes paramètres : `test/i18n.test.ts`).
- Politique de contenu : aucun style ni script en ligne, aucun `data:`, aucune police ni feuille d'un autre site. Pas de `dangerouslySetInnerHTML`.
- Le nom visible est « Steam Promo Tracker » ; « soldes » reste réservé aux noms internes (dossiers, clés, adresses).
- La mention « non affiliée à Valve » reste visible sur toutes les pages (pied de page et écran de connexion).
- Style inspiré de Steam sans le copier : ni logo, ni police, ni image de Valve.
- Détecter les capacités, pas le navigateur (`@supports`, pas de test du nom).
- `web/public/sw.js` ne bouge pas.
- Tests du web : `npm test -w @soldes/web` (le script ajoute `--configLoader runner`) ; contrôle de types : `npm run typecheck` ; e2e : `E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=… npm run e2e -w @soldes/web`.
- Ne jamais lancer de commande qui appelle Steam. Jamais de fusion, d'étiquette ni de suppression de branche.

## Review Focus

1. **Hors connexion** : « Se déconnecter » et sa confirmation restent utilisables (l'appareil est vidé d'abord), alors que « Supprimer mes données du site » est désactivé.
2. **Écran de 320 px** : la barre à trois entrées et le pied de page ne font pas déborder la page horizontalement.
3. **Mouvements réduits** : avec `prefers-reduced-motion: reduce`, aucune animation ni transition ne s'exécute.
4. **Navigateur sans `backdrop-filter`** : la barre du haut reste opaque et lisible.
5. **Anglais** : groupes, déconnexion, zone sensible et pied de page sont traduits, sans « app » restant dans les textes.

---

### Task 1: Textes (« le site », préférences, suppression expliquée)

**Files:**
- Modify: `web/src/i18n/fr.ts`, `web/src/i18n/en.ts`
- Test: `web/test/i18n.test.ts`, `web/test/settings.test.tsx`

**Interfaces:**
- Produces: clés fr et en (mêmes noms des deux côtés) : `settings.group.account` « Compte », `settings.group.display` « Affichage », `settings.group.notifications` « Notifications », `settings.group.site` « Site », `settings.danger` « Zone sensible », `settings.deleteIntro`, `settings.signOutWarning`, `app.dataOrigin`, `app.version` (paramètre `{version}`). Textes modifiés : `app.unaffiliated`, `signedout.noPassword`, `settings.preferences`, `settings.preferencesIntro`, `settings.install`, `install.manual`, `settings.delete`, `settings.deleteWarning`, `error.bad_origin`.

- [ ] **Step 1: Écrire les tests qui échouent** dans `test/i18n.test.ts` : `test("aucun texte ne parle de « l'application » ni de « the app »")` parcourt `fr` et `en` et vérifie que ni `/l'application/i` ni `/\bthe app\b/i` n'apparaît ; `test("le texte des préférences ne parle que du pays et de la devise")` vérifie que `fr["settings.preferencesIntro"]` ne contient ni « collectes » ni « remise » ; `test("la suppression dit que Steam n'est pas touché")` vérifie que `fr["settings.deleteIntro"]` et `fr["settings.deleteWarning"]` contiennent « Steam n'est pas touché » (anglais : « Steam account is not affected »).
- [ ] **Step 2: Lancer** `npm test -w @soldes/web -- i18n` : attendu, les trois tests échouent.
- [ ] **Step 3: Mettre à jour les deux dictionnaires**, avec ces valeurs fixées : `app.unaffiliated` « Site indépendant, non affilié à Valve. » (en : « Independent site, not affiliated with Valve. ») ; `app.dataOrigin` « Prix, images et noms de jeux : © Valve et leurs éditeurs. » ; `app.version` « Version {version} » ; `signedout.noPassword` et `error.bad_origin` : « le site » à la place de « l'application » ; `settings.install` « Installer sur cet appareil » ; `install.manual` : « installez ce site depuis son menu … » ; `settings.preferences` « Langue et pays » ; `settings.preferencesIntro` « Le pays choisit la devise des prix du site. La remise minimale se règle directement dans les listes. » ; `settings.delete` « Supprimer mes données du site » (la clé ne change pas) ; `settings.deleteIntro` : supprime le compte sur ce site et les données associées (réglages, alertes, jeux suivis ou masqués), « Votre compte Steam n'est pas touché. » ; `settings.deleteWarning` : mêmes données, « Votre compte Steam n'est pas touché. Cette action est irréversible. » ; `settings.signOutWarning` « Vous serez déconnecté et les données gardées sur cet appareil seront effacées. Vos listes et vos réglages restent sur votre compte. » Vérifier dans `server/src/` (suppression de compte) la liste réelle des données effacées avant de figer le texte. Anglais : équivalents, « the site » partout.
- [ ] **Step 4: Adapter les assertions existantes** de `test/settings.test.tsx` sur les anciens textes (« Le pays s'applique aux collectes suivantes. », mention d'indépendance du pied de page, nom du bouton de suppression) ; ne pas encore toucher à l'ordre des rubriques (Task 3).
- [ ] **Step 5: Lancer** `npm test -w @soldes/web` et `npm run typecheck` : attendu, tout passe sauf les tests de Task 3 qu'on n'a pas touchés (aucun ne doit casser à ce stade).
- [ ] **Step 6: Commit** `feat(web): textes du site harmonisés (le site, préférences, suppression expliquée)`.

---

### Task 2: Boutons pleins (option A) et jetons de couleur

**Files:**
- Modify: `web/src/styles/tokens.css`, `web/src/styles/app.css` (règles `.button`, `.button-quiet`, `.button-danger`, `.alphabet .button`, `.pagination .button`)
- Test: `web/test/contrast.test.ts`

**Interfaces:**
- Produces: jetons hex ajoutés à `tokens.css`, utilisés par les tâches 4 et 5 : `accent-survol` `#8fd3fa`, `bleu-vif` `#4aa8ee`, `halo-haut` `#25406a`, `fond-bas` `#0d131c`, `vert-vif` `#a6e04a`, `vert-franc` `#6fb92a`, `sur-vert` `#10230a`.
- Contrat des classes (les 25 usages gardent leur balisage) : `.button` = principal plein (fond `accent`, texte `sur-accent`, rayon 6 px) ; `.button-quiet` = secondaire plein (fond `surface-haute`, texte `texte`) ; `.button-danger` = destructif (fond `alerte` à 14 % d'opacité, texte `alerte`). Survol : éclaircissement, léger soulèvement du principal ; clic : `translateY(1px)` ; focus visible conservé ; `:disabled` garde l'opacité 0,55. Les états `aria-pressed="true"` et `aria-current="page"` (alphabet, pagination, filtres) gardent le fond `accent`.

- [ ] **Step 1: Étendre `test/contrast.test.ts`** : l'attendu de `tokens` contient les sept nouveaux jetons ; ajouter les paires `["sur-accent","accent-survol"]`, `["sur-accent","bleu-vif"]`, `["sur-vert","vert-vif"]`, `["sur-vert","vert-franc"]`, et `texte` et `texte-doux` sur `halo-haut` et sur `fond-bas` (≥ 4,5).
- [ ] **Step 2: Lancer** `npm test -w @soldes/web -- contrast` : attendu, échec (jetons absents).
- [ ] **Step 3: Ajouter les jetons** dans `tokens.css` (commentaire de tête : valeurs vérifiées par le test). Si une paire tombe sous 4,5, ajuster la valeur du jeton, pas le seuil.
- [ ] **Step 4: Refaire les règles de boutons** dans `app.css` selon le contrat ci-dessus, avec `transition` de 150 ms sur fond, ombre et transform.
- [ ] **Step 5: Vérification visuelle** : lancer l'application de développement avec l'API factice des e2e (voir `e2e/fake-server.ts`), ouvrir Réglages et la Semaine dans Chromium, vérifier principal, secondaire, destructif, alphabet et pagination. Noter le résultat dans le message de commit.
- [ ] **Step 6: Lancer** `npm test -w @soldes/web` et `npm run typecheck` : attendu, tout passe.
- [ ] **Step 7: Commit** `feat(web): boutons pleins (principal, secondaire, destructif) et nouveaux jetons de couleur`.

---

### Task 3: Réglages regroupés, déconnexion confirmée, suppression isolée

**Files:**
- Modify: `web/src/components/Shell.tsx`, `web/src/App.tsx`, `web/src/views/Settings.tsx`, `web/src/views/settings/Account.tsx`, `web/src/views/settings/Preferences.tsx` (titre seulement), `web/src/styles/app.css` (`.nav-out` supprimée, styles des groupes et de la zone sensible)
- Test: `web/test/settings.test.tsx`, `web/test/app.test.tsx`, `web/e2e/app.spec.ts`, `web/e2e/offline.spec.ts`

**Interfaces:**
- Consumes: `signOut(deps, onSession)` de `session/session.ts` (inchangé) ; clés de la Task 1.
- Produces: `Shell` perd la prop `onSignOut` et le bouton. `Section({ title, children })` rend désormais le titre en `h3`. Nouveau composant `SignOutBlock(props: ViewProps & { onSignOut(): void })` dans `Account.tsx`, rendu à l'intérieur du panneau « Compte Steam ». `Settings` reçoit `onSignOut` depuis `App` (même appel qu'avant : `() => void signOut(deps, onSession).then(onSession)`).
- Structure de `Settings` : `h1`, puis quatre groupes (`h2` de groupe) : Compte (Compte Steam, Clé d'API personnelle), Affichage (Langue et pays, Jeux masqués), Notifications (Notifications sur cet appareil), Site (Installer sur cet appareil) ; puis la zone sensible (`h2` « Zone sensible ») contenant la section de suppression avec `settings.deleteIntro` visible avant tout clic.

- [ ] **Step 1: Écrire / adapter les tests qui échouent** dans `test/settings.test.tsx` : (a) `les groupes et rubriques dans l'ordre` : les `h2` valent « Compte », « Affichage », « Notifications », « Site », « Zone sensible » et les `h3` « Compte Steam », « Clé d'API personnelle », « Langue et pays », « Jeux masqués », « Notifications sur cet appareil », « Installer sur cet appareil », « Supprimer mes données du site » dans cet ordre ; (b) `se déconnecter : confirmation sur place, annulable` : un clic sur « Se déconnecter » dans la région « Compte Steam » affiche `settings.signOutWarning`, le focus est sur « Annuler », « Annuler » rend le focus au bouton « Se déconnecter », et `POST /api/logout` n'est pas appelé ; (c) `se déconnecter : la confirmation déconnecte` : un clic sur le bouton de confirmation appelle `POST /api/logout` et affiche l'écran de connexion ; (d) `hors connexion : se déconnecter reste possible` : bouton non désactivé (remplace l'assertion actuelle de fin de test « hors connexion »), « Supprimer mes données du site » désactivé ; (e) `la suppression dit d'avance que Steam n'est pas touché` : `settings.deleteIntro` visible avant le clic. Dans `test/app.test.tsx`, remplacer le test « est dans la barre, une seule fois » par `la barre n'a que Semaine, Historique, Réglages` (aucun bouton dans `navigation`) et adapter les tests de déconnexion (lignes ~93 à 131) à la séquence « Réglages → Se déconnecter → confirmer ». Supprimer le test « les paramètres n'ont plus de bouton « Se déconnecter » ».
- [ ] **Step 2: Lancer** `npm test -w @soldes/web -- settings app` : attendu, échecs.
- [ ] **Step 3: Implémenter** : retirer bouton et prop de `Shell`/`App` ; `Section` en `h3` (adapter `.settings-section h2` en `h3`) ; `SignOutBlock` avec le même schéma que `DeleteSection` (état `asking`, focus sur « Annuler » à l'ouverture, retour du focus au déclencheur à l'annulation) ; regrouper dans `Settings.tsx` ; la zone sensible a un cadre en pointillés (`--alerte` à 35 %). Passer `Section` de la suppression dans la zone sensible sans changer son comportement (confirmation, `DELETE /api/me`).
- [ ] **Step 4: Adapter les e2e** : dans `e2e/app.spec.ts` (ligne ~66) et `e2e/offline.spec.ts` (ligne ~77), aller d'abord sur Réglages, cliquer « Se déconnecter » puis le bouton de confirmation. Ajouter dans `app.spec.ts` un test de largeur : à 320 px, `document.documentElement.scrollWidth <= innerWidth` sur Semaine, Historique et Réglages.
- [ ] **Step 5: Lancer** `npm test -w @soldes/web`, `npm run typecheck`, puis `npm run e2e -w @soldes/web` (Chromium) : attendu, tout passe.
- [ ] **Step 6: Commit** `feat(web): réglages en quatre groupes, déconnexion confirmée dans Compte, suppression isolée`.

---

### Task 4: Pied de page simple

**Files:**
- Modify: `web/src/components/Shell.tsx` (pied de page), `web/vite.config.ts` (constante de version), `web/src/styles/app.css` (`.footer`)
- Create: `web/src/env.d.ts` si absent (déclaration de la constante)
- Test: `web/test/settings.test.tsx` (ou un nouveau `web/test/footer.test.tsx` si plus clair)

**Interfaces:**
- Produces: constante globale `__APP_VERSION__: string`, définie dans `vite.config.ts` (`define`) à partir de `version` de `web/package.json` ; elle sert aussi sous Vitest (même fichier de configuration).
- Contenu du `contentinfo`, sans aucun lien : le composant `Brand` existant (logo Prisme décoratif + `t("app.name")`, comme dans la barre du haut ; réduit à 1,9 rem dans le pied de page), `t("app.unaffiliated")`, `t("app.dataOrigin")`, `t("app.version", { version: __APP_VERSION__ })`.

- [ ] **Step 1: Écrire le test qui échoue** : `le pied de page porte le nom, la mention Valve, l'origine des données et la version, sans lien` : le `contentinfo` contient « Steam Promo Tracker » (précédé de l'image du logo, `alt=""`), « non affilié à Valve », « © Valve et leurs éditeurs » et « Version 1.0.0 » (valeur de `web/package.json`, lue dans le test) ; `within(contentinfo).queryAllByRole("link")` est vide. Remplacer l'ancienne assertion d'égalité exacte du texte du pied de page.
- [ ] **Step 2: Lancer** le test : attendu, échec.
- [ ] **Step 3: Implémenter** la constante, sa déclaration de type, le pied de page (une colonne ; sur écran ≥ 700 px, nom à gauche et le reste à droite) et son style : filet fin en haut, texte `texte-doux`, marge basse `env(safe-area-inset-bottom)` conservée.
- [ ] **Step 4: Lancer** `npm test -w @soldes/web`, `npm run typecheck`, `npm run build -w @soldes/web` (la politique de contenu doit passer).
- [ ] **Step 5: Commit** `feat(web): pied de page simple avec la mention Valve et la version`.

---

### Task 5: Ambiance « Nuit lumineuse » et animations

**Files:**
- Modify: `web/src/styles/app.css` (fond, barre, tuiles et lignes de jeux, pastille de remise, onglets et catégories, transitions, cascade)
- Test: `web/test/style.test.ts` (nouveau, environnement `node`, lit `app.css`), `web/e2e/app.spec.ts`

**Interfaces:**
- Consumes: jetons de la Task 2.
- Règles de style à respecter (valeurs proches de la maquette, le réalisateur ajuste le détail) : fond de page en dégradé radial de `halo-haut` vers `fond-bas`, avec `fond` en repli ; cartes de jeu (`.tile`, `.tile-row`) en fond translucide clair avec filet intérieur, **sans** `backdrop-filter` ; barre du haut translucide, `backdrop-filter: blur(10px)` **uniquement** dans un bloc `@supports (backdrop-filter: blur(1px))`, fond opaque `barre` hors de ce bloc ; `.price strong` en dégradé `vert-vif` → `vert-franc` avec texte `sur-vert` ; onglet ou catégorie actif en dégradé `accent-survol` → `bleu-vif` ; survol d'une carte : soulèvement de 3 px, halo bleu, 200 ms ; transitions de 150 à 250 ms sur boutons, onglets et catégories.
- Cascade : animation `monte` (opacité 0→1, translation 10 px→0, 550 ms) sur les 6 premières cartes d'une liste (`:nth-child(-n+6)`), délai de 40 ms par carte ; aucune animation sur les suivantes ; jamais d'état de repos à `opacity: 0` sans animation. Le bloc `@media (prefers-reduced-motion: reduce)` existant reste en dernier et coupe tout.

- [ ] **Step 1: Écrire les tests qui échouent** dans `test/style.test.ts` : (a) `la cascade ne touche que les six premières cartes` : toute règle utilisant `animation: monte` a un sélecteur `:nth-child(-n+6)` ; (b) `backdrop-filter n'apparaît que dans un bloc @supports` ; (c) `le bloc prefers-reduced-motion existe et coupe animation et transition` ; (d) `aucun url( ni data: dans la feuille` ; (e) `les cartes de jeux n'ont pas de backdrop-filter`.
- [ ] **Step 2: Lancer** `npm test -w @soldes/web -- style` : attendu, échec (a, b).
- [ ] **Step 3: Implémenter** les règles ci-dessus dans `app.css`.
- [ ] **Step 4: Test e2e** dans `app.spec.ts` : avec `reducedMotion: "reduce"` dans le contexte Playwright, le `animation-name` calculé d'une carte de la liste vaut `none` ; sans, il vaut `monte` pour la première carte.
- [ ] **Step 5: Vérification visuelle** (Chromium, API factice) : écran Semaine à 400 px et à 1200 px, avec capture ; contrôler lisibilité du texte sur le dégradé et absence de défilement horizontal. Noter le résultat dans le message de commit.
- [ ] **Step 6: Lancer** `npm test -w @soldes/web`, `npm run typecheck`, `npm run build -w @soldes/web`, `npm run e2e -w @soldes/web` : attendu, tout passe.
- [ ] **Step 7: Commit** `feat(web): ambiance Nuit lumineuse, cascade d'apparition et transitions`.

---

### Task 6: Clôture

**Files:**
- Modify: `CLAUDE.md` (section État : une ligne), `docs/serveur.md` seulement si une consigne y cite « l'application » ou la déconnexion dans la barre.

- [ ] **Step 1: Chercher** dans `docs/` et `CLAUDE.md` les mentions de la déconnexion « dans la barre » et corriger.
- [ ] **Step 2: Ajouter à `CLAUDE.md`** une ligne d'état : harmonisation de l'interface (plan 8) exécutée sur `feat/harmoniser-interface`, restent Firefox, WebKit et vrais appareils pour les effets visuels (dégradés, `backdrop-filter`).
- [ ] **Step 3: Lancer toute la vérification** : `npm test`, `npm run typecheck`, `npm run build -w @soldes/web`, `npm run e2e -w @soldes/web` (Chromium). Rapporter les sorties telles quelles.
- [ ] **Step 4: Pousser** la branche et ouvrir la Pull Request « feat(web): harmoniser l'interface du site » vers `main` avec l'attribution exigée (assigné `Atineon`, relecture demandée, deux appels séparés). Ni fusion ni étiquette.
- [ ] **Step 5: Commit** `docs: état après l'harmonisation de l'interface`.
