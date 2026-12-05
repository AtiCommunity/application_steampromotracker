# Filtres de Tout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer la barre de filtres et le menu d'étiquettes de « Tout » par une barre latérale (PC) et une feuille du bas (téléphone).

**Architecture:** `FilterPanel` rend les sections ; `ListView` le place en aside (≥ 900 px) ou derrière un bouton « Filtres (n) » ouvrant un `role="dialog"` (< 900 px, via `useMediaQuery`). `TagFilter` devient `TagPicker` (toujours visible dans le panneau).

**Tech Stack:** React, Vitest + Testing Library, Playwright e2e, CSS (`web/src/styles/app.css`).

**Spec:** `docs/superpowers/specs/2026-12-05-filtres-tout-design.md`

## Global Constraints
- Tout texte visible vient de `web/src/i18n/` (fr et en, test de parité).
- Politique de contenu : aucun style en ligne, pas de `dangerouslySetInnerHTML`.
- Ne pas changer les paramètres d'adresse ni l'API ; `ListQuery` inchangé.
- Cibles tactiles ≥ 2,75 rem ; respecter `prefers-reduced-motion` ; contraste vérifié par `web/test/contrast.test.ts` (jetons seulement).
- Tests : `npm test -w @soldes/web -- --configLoader runner`.

## Review Focus
- Hors connexion / liste figée (`frozen`) : toutes les commandes désactivées, bouton « Filtres » aussi.
- Étiquettes : 3 choisies, les autres désactivées ; la recherche d'étiquette ne perd pas les choisies.
- Remise « occupée » : le choix s'affiche, les suivants sont ignorés.
- Feuille ouverte : Échap et « Voir N jeux » la ferment, le focus revient au bouton.
- Aucune étiquette / erreur de lecture / chargement : message dans la section.

---

### Task 1: TagPicker (remplace TagFilter)
**Files:** Create `web/src/components/TagPicker.tsx` ; delete `web/src/components/TagFilter.tsx` ; rename test `web/test/tagfilter.test.tsx` → `web/test/filter-panel.test.tsx` (PriceFilter y reste testé) ; i18n `filters.tags.search`, `filters.tags.chosen`.
**Interfaces:**
- Produces: `export const MAX_TAGS = 3` ; `TagPicker({ tags: TagsResponse["tags"]; selected: number[]; disabled: boolean; loading?: boolean; error?: ClientError | null; t: Translate; onChange(ids: number[]): void })`.
- [ ] Step 1: tests : (a) les boutons « Étiquette 9 (39) » (`aria-pressed`) appellent `onChange([9,7])` puis `[]` ; (b) avec 3 choisies les autres sont `disabled`, les choisies non ; (c) saisir « 11 » dans le champ « Chercher une étiquette » ne laisse que les étiquettes correspondantes dans la liste mais les choisies restent dans la rangée « choisies » ; (d) `disabled` désactive champ et boutons ; (e) `loading`, `error`, liste vide montrent leur message.
- [ ] Step 2: lancer, constater l'échec (module absent).
- [ ] Step 3: implémenter `TagPicker` : champ de recherche (filtre insensible à la casse), rangée des choisies (boutons « nom ✕ » retirant l'étiquette), liste `ul.tag-options` défilante ; reprendre la logique et les messages de `TagFilter`.
- [ ] Step 4: tests au vert. Step 5: commit `refactor(web): le choix d'étiquettes devient un sélecteur toujours visible`.

### Task 2: FilterPanel (sections)
**Files:** Create `web/src/components/FilterPanel.tsx` ; modify i18n (`filters.clear`, `filters.apply`, `filters.open`, `filters.section.*`) ; test in `web/test/filter-panel.test.tsx`.
**Interfaces:**
- Consumes: `TagPicker`, `PriceFilter`, `Discount` (DiscountFilter.tsx), `ListQuery`, `Show`.
- Produces: `FilterPanel({ query: ListQuery; show: Show | "all" | null; shows: readonly (Show | "all")[]; sorts: ListSort[]; discount: Discount | null; currency: string; tags: WeekTags; disabled: boolean; t: Translate; onQuery(q: ListQuery): void; onShow(s: Show | "all"): void; onTagsWanted(): void })` ; `activeFilters(query, show): number` exporté (Afficher ≠ « all » + `tags.length` + prix non nul).
- [ ] Step 1: tests : `activeFilters` compte ; chaque section est un `<details open>` avec résumé nommé (Afficher, Trier, Remise minimale, Prix maximum, Étiquettes) ; pastille de remise : clic → `discount.onChange(50)`, ignorée si `busy` ; choisir un tri applique `NATURAL_DIRECTION` ; « Effacer les filtres » appelle `onShow("all")` et `onQuery` avec tags `[]` et prix `null` sans toucher recherche, lettre, remise ; `discount = null` : pas de section remise ; `show = null` : pas de section Afficher ; `onTagsWanted` appelé au montage.
- [ ] Step 2: échec. Step 3: implémenter ; sens = deux boutons `aria-pressed` ; tri = select ; Afficher = boutons `aria-pressed` (valeurs de `shows`). Step 4: vert. Step 5: commit `feat(web): panneau de filtres par sections`.

### Task 3: Mise en page dans ListView (barre latérale / feuille)
**Files:** Modify `web/src/views/week/ListView.tsx` ; add `web/src/components/FilterSheet.tsx` (`FilterSheet({ open: boolean; total: number | null; t; onClose(): void; children })`, `role="dialog"`, `aria-modal`, Échap, rend le focus) ; test `web/test/list.test.tsx` (adapter les helpers `tagsButton`/`tagBox` : en largeur étroite par défaut (jsdom : `matchMedia` absent = étroit) ouvrir « Filtres (n) » ; ajouter un test large avec `matchMedia` simulé : panneau visible sans bouton).
**Interfaces:** Consumes `FilterPanel`, `activeFilters`, `useMediaQuery("(min-width: 900px)")`. Produces : la barre d'outils ne garde que recherche (+ bouton « Filtres (n) » en étroit) ; `onTagsWanted` conservé.
- [ ] Step 1: adapter les tests existants (étiquettes, prix, Afficher, tri) au nouveau parcours ; ajouter : bouton désactivé si `frozen` ; Échap ferme et ramène le focus ; « Voir 4 jeux » (`list.total`) ferme.
- [ ] Step 2: échec. Step 3: implémenter ; recherche : en large, en tête de la barre latérale, en étroit au-dessus de la liste. Step 4: `npm test -w @soldes/web` vert. Step 5: commit `feat(web): barre latérale sur ordinateur, feuille sur téléphone`.

### Task 4: Style et aperçu
**Files:** Modify `web/src/styles/app.css` (retirer `.tag-filter`/`.tag-panel`, adapter `.toolbar`), `web/src/views/Week.tsx:67` (seuil d'aperçu 1400 px quand `category === "all"`, 1100 sinon).
- [ ] Step 1: styles : aside 15 rem collant, sections repliables, pastilles, liste d'étiquettes `max-height` ~12 rem défilante, feuille (`position: fixed`, coins hauts arrondis, `animation` courte, pied collant avec « Voir N jeux ») ; aucun style en ligne.
- [ ] Step 2: captures Chromium (1440, 1100, 800, 390 px) avec le serveur factice de `web/e2e`, comparées aux maquettes ; vérifier fiche ouverte à 1100–1399 px ; sauvegarder dans `/mnt/project-files/captures/filtres-tout/`.
- [ ] Step 3: `contrast.test.ts` vert. Step 4: commit `style(web): mise en page des filtres de Tout`.

### Task 5: e2e, docs, finition
**Files:** `web/e2e/app.spec.ts:145-147` (ouvrir « Filtres » avant « Étiquettes »), `README`/docs si les filtres y sont décrits.
- [ ] Step 1: e2e Chromium vert (`E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=… npm run e2e -w @soldes/web`) ; `npm run typecheck` ; `npm run build -w @soldes/web`.
- [ ] Step 2: rebaser sur `main` (et sur #51/#53 si fusionnées), PR passée « prête » une fois la CI verte ; pas de fusion.
