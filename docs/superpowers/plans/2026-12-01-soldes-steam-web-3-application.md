# Soldes Steam – Plan 3 : application web

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer la page d'essai par l'application React : connexion, semaine, historique, fiche d'un jeu, paramètres, installable et consultable hors connexion.

**Architecture:** Un nouvel atelier `web/` (React, construit par Vite) produit des fichiers statiques que le serveur Fastify sert sur la même adresse que l'API. Les types des réponses de l'API sont partagés avec le serveur. Les règles (session, stockage, filtres, notifications) sont dans des modules testés sans affichage ; les écrans les assemblent. Un service worker écrit à la main garde l'application disponible hors connexion et reçoit les notifications ; il ne touche jamais à l'API.

**Tech Stack:** Node.js 26, TypeScript 7.0.2, @types/node ^26.6.11, React et react-dom 19.3.1 (@types/react 19.3.3, @types/react-dom 19.3.0), Vite 8.4.0, @vitejs/plugin-react 6.3.0, Vitest 5.1.2, jsdom 31.0.1, @testing-library/react 16.3.3, @testing-library/dom 10.4.2, @testing-library/user-event 14.6.13, @playwright/test 1.65.1, @fontsource-variable/figtree 5.3.0 (licence OFL-1.1). Cet ensemble s'installe sans conflit et `npm audit` y annonçait 0 vulnérabilité le 2026-12-01. Aucune autre dépendance (ni routeur, ni bibliothèque de traduction ou de composants).

**Spec:** `docs/superpowers/specs/2026-11-30-soldes-steam-web-design.md`

## Global Constraints

- « Aucune clé dans le code, les fichiers versionnés, les fixtures, les messages d'erreur ou les journaux. » Jamais de clé, de mot de passe ou d'identifiant d'accès dans la conversation. La clé personnelle saisie dans l'application n'est ni gardée sur l'appareil, ni écrite dans la console.
- Sur le VPS, rien ne s'installe en dehors de Docker et Docker Compose, tests compris.
- Aucun test n'appelle Steam ni un service de notification réel. SteamDB n'est jamais utilisé.
- Langue : `fr` (défaut) ou `en`. Pays : `FR` (euro, défaut) ou `US` (dollar). Seuil de remise : entier de 50 à 100, 50 par défaut. Un changement de pays ou de seuil « s'applique aux collectes suivantes ».
- « La disponibilité des fonctions est détectée sur l'appareil (et non d'après le nom du navigateur) ; quand une fonction manque, l'application l'explique et le reste fonctionne. » Navigateurs visés : versions actuelles de Chrome, Edge, Firefox, Safari, Brave, Opera, Samsung Internet.
- Hors connexion, les données déjà chargées restent consultables. La déconnexion les efface de l'appareil et met fin à ses alertes.
- Bibliothèque inaccessible : l'expliquer, sans jamais présenter les jeux comme non possédés. Collecte en échec : garder l'ancienne liste avec la date de la dernière réussite.
- Politique de contenu du serveur inchangée : `default-src 'self'; img-src 'self' https://shared.akamai.steamstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`. Donc ni script ou style en ligne, ni ressource `data:`, ni police ou fichier d'un autre site.
- Tout texte reçu est affiché comme texte : `dangerouslySetInnerHTML` est interdit.
- Tout texte visible vient des dictionnaires `fr` et `en`.
- Développement piloté par les tests. Commits au format Conventional Commits, branche `feat/application-web` (créée depuis `feat/serveur`, que le VPS suit et qui ne bouge pas).
- Aucune migration de base : revenir à `feat/serveur` suffit pour annuler.

## Choix de ce plan (proposés, à valider à la relecture)

- **Images hors connexion :** les listes et les fiches restent lisibles ; les images ne sont pas mises en réserve par l'application. Hors connexion, elles ne s'affichent que si le navigateur les a encore ; sinon le nom du jeu les remplace. Les garder demanderait d'élargir la politique de contenu.
- Les données hors connexion sont dans le stockage local du navigateur : profil, résumé et 12 semaines consultées au plus. S'il est indisponible, l'application marche, sans lecture hors connexion.
- Déconnexion sans réseau : données effacées et alertes coupées tout de suite ; la session est fermée sur le serveur au prochain contact.
- Les notifications gardent ce que fait la page d'essai (activer, tester) et gagnent « Désactiver sur cet appareil ». Heure, jours et envois automatiques : plan 4. L'écran le dit.
- Écran déconnecté en français ; la langue choisie s'applique après connexion.
- Pendant la première collecte, l'application revérifie toutes les 5 secondes, 3 minutes au plus.
- Recherche, filtres (nouveaux seulement, masquer les terminées) et tri (conseillé, remise, prix, avis). Le tri par prix disparaît si la semaine mêle deux devises.
- L'enregistrement d'une clé personnelle est limité à 5 par minute (réserve laissée au plan 2).
- Tests Playwright : sur le VPS dans Docker pour les trois moteurs ; dans l'atelier de développement, seul Chromium est disponible (le téléchargement de Firefox et WebKit y est bloqué).

## Direction visuelle

Demande du 2026-12-01 : se rapprocher du style de l'interface de Steam. On en reprend **l'ambiance** (bleu ardoise sombre, remise en bloc vert accolé au prix, panneaux compacts aux angles presque droits), avec une identité propre. L'application demande une connexion avec Steam : elle ne doit pas pouvoir passer pour un site de Valve.

- Ni logo, ni nom de Valve comme signature, ni police, ni images d'interface de Steam ; les couleurs et les pages ne sont pas relevées sur Steam ni copiées. Seuls les visuels des jeux, déjà fournis par l'API, et le texte « Se connecter avec Steam » nomment la plateforme (avec le nom actuel du projet).
- L'écran de connexion et les paramètres portent : « Application indépendante, non affiliée à Valve. » ; elle figure aussi au bas de la barre latérale quand ses libellés sont affichés.

| Jeton | Valeur | Emploi |
| --- | --- | --- |
| `--fond` | `#18212d` | page, fond du prix |
| `--surface` | `#212d3c` | barre, cartes, fiche, barre de recherche |
| `--surface-haute` | `#2c3d52` | élément actif, survolé ou choisi |
| `--texte` | `#e3e9f0` | texte |
| `--texte-doux` | `#a9b8c9` | texte secondaire, prix barré |
| `--accent` | `#6cc4f5` | action principale, focus, sélection, « Nouveau » |
| `--sur-accent` | `#06202f` | texte sur l'accent |
| `--remise-fond` | `#3d5a22` | bloc de remise |
| `--remise-texte` | `#d2f07c` | pourcentage et prix final |
| `--alerte` | `#ff9d8a` | échec ou avertissement, toujours avec un texte |

- La conception proposait une seule couleur d'accent : le vert s'ajoute au bleu, réservé aux remises et aux prix, à la suite de cette demande.
- Typographie, servie par le site : Figtree pour tout. Échelle 12 (badges), 14, 16, 20, 25 px. Texte aligné à gauche, 70 caractères au plus par ligne.
- **L'élément qu'on retient :** le bloc de prix, en bas à droite de chaque carte et dans la fiche : la remise en grand sur vert, accolée au prix d'origine barré et au prix final. Une promo terminée a un bloc éteint (`--surface-haute` et `--texte-doux`) et le badge « Terminée ».
- Carte : panneau `--surface`, angles de 3 px, visuel en haut, puis nom, avis et badge, puis bloc de prix. La carte ouverte a un contour d'accent. Barre latérale et barre du bas : l'élément actif a un fond `--surface-haute` et un trait d'accent.
- Pas d'ombres ni de dégradés décoratifs. Seule l'ouverture de la fiche glisse ; supprimé si `prefers-reduced-motion`.

```
Large (≥ 1100 px), fiche ouverte           Téléphone (< 700 px)
┌──────┬───────────────────┬──────────┐    ┌──────────────────┐
│Semai.│ Semaine du 30 nov │  visuel  │    │ Semaine du 30 nov│
│Histo.│ [recherche] [tri] │  Nom     │    │ [recherche][tri] │
│Param.│ ▭▭▭▭▭▭   ▭▭▭▭▭▭   │  avis    │    │ ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭ │
│      │ Nom      Nom      │ [-75|€]  │    │ Nom, avis        │
│      │  [-75|€]  [-60|€] │  dates   │    │         [-75| €] │
│      │                   │  [Steam] │    ├──────────────────┤
└──────┴───────────────────┴──────────┘    │Semaine Histo. Par│
                                           └──────────────────┘
De 700 à 1099 px : barre latérale réduite aux icônes avec infobulle et nom
accessible ; la fiche se superpose à droite.
```

## Review Focus

1. Déconnexion sans réseau : rien ne reste sur l'appareil, les alertes cessent, et le retour du réseau ne rouvre pas la session (tâche 5).
2. Un second compte sur le même appareil, ou une session expirée : jamais les données du compte précédent à l'écran (tâches 4 et 5).
3. Mise à jour d'un appareil qui utilisait la page d'essai : même adresse `/sw.js`, abonnement conservé et rattaché, notifications toujours affichées (tâches 4 et 10).
4. La version construite viole la politique de contenu (police ou petite image changée en `data:`, script en ligne) : écran nu ou sans style en production seulement (tâches 11 et 12).
5. Appareil à l'ouest de Greenwich : « Semaine du 30 novembre » ne doit pas devenir « 29 novembre » (tâche 3).

## Fichiers

```
server/src/api.ts            types des réponses, partagés (aucun code)
web/
  index.html  package.json  tsconfig.json  vite.config.ts  playwright.config.ts
  build/                     liste de la coquille, contrôle du résultat
  public/                    sw.js, manifest.webmanifest, icônes
  src/main.tsx  App.tsx  router.ts  format.ts
  src/i18n/                  fr.ts, en.ts, index.ts
  src/api/client.ts
  src/device/                store.ts, push.ts, install.ts
  src/session/session.ts
  src/data/                  load.ts, notices.ts, view-games.ts
  src/components/            Shell, GameTile, GameSheet, Toolbar, Notices
  src/views/                 SignedOut, Week, History, Settings
  src/styles/                tokens.css, app.css
  test/                      tests Vitest (jsdom ; node pour sw et build)
  e2e/                       tests Playwright et faux serveur
```

Dans les tâches, `npm` désigne la commande lancée à la racine du dépôt.

---

### Task 1: Droits des fichiers sur le VPS

Le guide actuel lance `umask 077` dans le terminal : le réglage y reste, et un `git pull` suivi d'une construction dans ce même terminal peut produire des fichiers que l'utilisateur `node` de l'image ne sait pas lire (déduit du fonctionnement de `COPY`, non reproduit).

**Files:**
- Modify: `docs/serveur.md` (sections 3 et « Arrêter, sauvegarder »), `Dockerfile`, `server/test/deploy.test.ts`

**Interfaces:**
- Produces: chaque étape du `Dockerfile` qui copie du code se termine, avant tout `USER node`, par un `chmod -R a+rX` sur ce qu'elle a copié.

- [ ] **Step 1: Write the failing tests** dans `server/test/deploy.test.ts`

```ts
test("le guide ne laisse jamais le terminal en umask 077", () => {
  const lines = read("docs/serveur.md").split("\n").map((l) => l.trim());
  expect(lines.filter((l) => l.startsWith("umask"))).toEqual([]);
  expect(lines.filter((l) => l.startsWith("(umask 077;"))).toHaveLength(2);
});

test("les images restent lisibles même si les fichiers de la machine ne le sont que par leur propriétaire", () => {
  const stages = read("Dockerfile").split(/^FROM /m).filter((s) => /^(\S+) AS (server|test)$/m.test(s.split("\n")[0]!));
  expect(stages).toHaveLength(2);
  for (const stage of stages) {
    expect(stage).toMatch(/^RUN chmod -R a\+rX /m);
    expect(stage.indexOf("chmod -R a+rX")).toBeLessThan(stage.indexOf("\nUSER node"));
  }
});
```

- [ ] **Step 2:** `npm test -w @soldes/server` → les deux nouveaux tests échouent.
- [ ] **Step 3:** Dans le guide, remplacer chaque couple `umask 077` + commande par une seule ligne entre parenthèses : `(umask 077; … >> .env)` et `(umask 077; docker compose exec -T db pg_dump -U soldes soldes > ~/soldes-sauvegarde.sql)`. Ajouter, pour un terminal où l'ancienne commande a déjà servi : `chmod -R a+rX server deploy package.json package-lock.json` puis fermer ce terminal. Ajouter le `chmod` aux deux étapes du `Dockerfile` (il porte aussi sur `/app/package.json` et `/app/package-lock.json`).
- [ ] **Step 4:** `npm test` → tout passe ; `docker compose config --quiet` → aucune sortie.
- [ ] **Step 5: Commit** — `fix: garder les fichiers lisibles dans les images`

---

### Task 2: Contrat de l'API partagé

**Files:**
- Create: `server/src/api.ts`, `server/test/contract.db.test.ts`
- Modify: `server/src/collect/collect.ts` (importe et réexporte `FailureReason`), `server/src/collect/catalog-cache.ts` (`COUNTRIES` vérifié par `satisfies Record<Country, string>`), `server/src/routes/me.ts`, `server/test/me.db.test.ts`

**Interfaces:**
- Produces, dans `server/src/api.ts` (types seuls, aucun import ni code, pour que le navigateur n'embarque rien du serveur) :

```ts
export type Country = "FR" | "US";
export type Locale = "fr" | "en";
export type FailureReason =
  "steam_unavailable" | "steam_key_rejected" | "steam_format" | "library_inaccessible" | "internal";
export interface Profile {
  steamid: string; personaName: string | null; country: Country; minDiscount: number;
  locale: Locale; hasPersonalKey: boolean; personalKeyInvalid: boolean;
}
export interface WeekSummary { weekStart: string; count: number }
export interface WeeksResponse {
  weeks: WeekSummary[]; lastSuccessAt: string | null;
  lastFailure: { at: string; reason: FailureReason } | null;
  libraryWarning: { readAt: string } | null;
}
export interface Game {
  appid: number; name: string; discountPct: number; finalCents: number; originalCents: number;
  formattedPrice: string; country: Country; imageUrl: string | null; reviewPercent: number | null;
  reviewCount: number; isNew: boolean; endedAt: string | null; endsAt: string | null;
  collectedAt: string; storeUrl: string;
}
export interface WeekResponse { weekStart: string; games: Game[] }
export type PushTestResult = { result: "sent" | "gone" | "failed" };
export type ApiErrorCode =
  | "invalid_request" | "too_many_requests" | "internal" | "not_signed_in" | "bad_origin" | "not_found"
  | "signup_expired" | "invalid_code" | "invalid_key_format" | "unsupported_push_service" | "unknown_subscription";
```

- [ ] **Step 1: Write the tests.** `contract.db.test.ts` prépare un compte avec une collecte d'un jeu et un échec plus récent, puis compare les réponses réelles de `/api/me`, `/api/weeks` et `/api/weeks/:weekStart` aux types. Pour chaque type, la liste des clés est écrite sous la forme `const GAME_KEYS: Record<keyof Game, true> = {…}` (la vérification de types refuse une clé oubliée ou en trop) ; assertions : `expect(Object.keys(body.games[0]).sort()).toEqual(Object.keys(GAME_KEYS).sort())`, de même pour `Profile`, `WeeksResponse`, `WeekSummary`, `WeekResponse` ; `typeof body.weeks[0].count === "number"` ; `typeof body.games[0].collectedAt === "string"`. Dans `me.db.test.ts` : six `PUT /api/me/steam-key` valides en moins d'une minute → les cinq premiers 200, le sixième 429 `{ error: "too_many_requests" }`.
- [ ] **Step 2:** `npm run test:db && npm run typecheck` → échec (module `../src/api.ts` absent ; sixième clé acceptée).
- [ ] **Step 3:** Créer `api.ts`, brancher les deux imports, ajouter `config: { rateLimit: { max: 5, timeWindow: "1 minute" } }` à la route de la clé.
- [ ] **Step 4:** `npm run test:all && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: partager le contrat de l'API`

---

### Task 3: Atelier web, langues et formats

**Files:**
- Create: `web/package.json` (`@soldes/web`, **toutes les dépendances en `devDependencies`** : elles sont intégrées à la construction), `web/tsconfig.json` (`"jsx": "react-jsx"`, `"moduleResolution": "bundler"`, `"lib": ["es2023","dom","dom.iterable"]`, strict, `noEmit`, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `types: ["vite/client", "node"]` pour couvrir `build/` et `e2e/` ; `include` : `src`, `test`, `build`, `e2e` et les deux fichiers de configuration), `web/vite.config.ts` (plugin React ; configuration de Vitest avec `environment: "jsdom"` et `include: ["test/**/*.test.{ts,tsx}"]`), `web/src/i18n/{fr,en,index}.ts`, `web/src/format.ts`, `web/test/{i18n,format}.test.ts`
- Modify: `package.json` (workspaces `["server","web"]` ; `test:all` lance le serveur puis le web), `package-lock.json`

**Interfaces:**
- Produces:
  - `i18n/fr.ts` : `export const fr = { … } as const;` ; `export type MessageKey = keyof typeof fr;` ; `en.ts` : `export const en: Record<MessageKey, string>`.
  - `i18n/index.ts` : `type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;` ; `translator(locale: Locale): Translate` (remplace `{nom}`).
  - Convention de clés : `error.<ApiErrorCode | "offline" | "unreachable">`, `failure.<FailureReason>` ; les autres sont ajoutées par la tâche qui les affiche.
  - Les types partagés s'importent par `import type … from "../../../server/src/api.ts"` depuis `web/src/<dossier>/` (un niveau de moins depuis `web/src/`).
  - `format.ts`, avec les paramètres régionaux `fr-FR` et `en-US` : `formatWeek(weekStart: string, locale: Locale): string` ; `formatDate(iso: string, locale: Locale): string` (jour, mois, heure et minute, fuseau de l'appareil) ; `formatPrice(cents: number, country: Country, locale: Locale): string` (`FR` → EUR, `US` → USD, par `Intl.NumberFormat`).

- [ ] **Step 1: Write the failing tests**

```ts
// i18n.test.ts
test("les deux dictionnaires ont les mêmes clés, sans texte vide, avec les mêmes paramètres", () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(fr) as MessageKey[]) {
    expect(en[key].trim(), key).not.toBe("");
    expect(holes(en[key]), key).toEqual(holes(fr[key]));
  }
});
// un message pour chaque code d'erreur et chaque raison d'échec : deux listes
// `Record<ApiErrorCode | "offline" | "unreachable", true>` et `Record<FailureReason, true>` parcourues.

// format.test.ts, exécuté avec process.env.TZ = "America/Los_Angeles" posé en tête de fichier
test("la date d'une semaine ne recule pas à l'ouest de Greenwich", () => {
  expect(formatWeek("2026-11-30", "fr")).toBe("Semaine du 30 novembre 2026");
  expect(formatWeek("2026-11-30", "en")).toBe("Week of November 30, 2026");
});
test("prix d'origine dans la devise du pays du relevé", () => {
  expect(formatPrice(1999, "FR", "fr").replace(/\s/g, " ")).toBe("19,99 €");
  expect(formatPrice(1999, "US", "en")).toBe("$19.99");
});
```

- [ ] **Step 2:** Écrire les `package.json`, `npm install`, puis `npm test -w @soldes/web` → échec (modules absents). Vérifier que `npm audit` annonce 0 vulnérabilité ; sinon, s'arrêter et le signaler.
- [ ] **Step 3:** Implémenter ; `formatWeek` lit la date à minuit UTC et la formate avec `timeZone: "UTC"`.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe (scripts `test` et `typecheck` définis dans `web/package.json`).
- [ ] **Step 5: Commit** — `feat: creer l'atelier web avec les deux langues`

---

### Task 4: L'appareil : stockage et notifications

**Files:**
- Create: `web/src/device/store.ts`, `web/src/device/push.ts`, `web/test/{store,push}.test.ts`, `web/test/helpers/push-env.ts`

**Interfaces:**
- Consumes: types de `server/src/api.ts` (importés par `import type`).
- Produces:

```ts
export interface Saved<T> { data: T; savedAt: string }
export interface DeviceStore {
  profile(): Profile | null;
  saveProfile(profile: Profile): void;        // autre steamid que celui gardé : tout est effacé d'abord
  weeks(): Saved<WeeksResponse> | null;
  saveWeeks(data: WeeksResponse, savedAt: string): void;
  week(weekStart: string): Saved<WeekResponse> | null;
  saveWeek(data: WeekResponse, savedAt: string): void;  // 12 semaines au plus, la plus ancienne enregistrée part
  wipe(): void;                               // toutes les clés « soldes: », sauf la déconnexion en attente
  logoutPending(): boolean;
  setLogoutPending(pending: boolean): void;
}
export function createStore(storage: Storage | null): DeviceStore;  // ne lève jamais
export function browserStorage(): Storage | null;

export type PushSupport = "ok" | "insecure" | "unsupported" | "denied";
export interface PushEnv {
  isSecureContext: boolean;
  serviceWorker: ServiceWorkerContainer | null;
  hasPushManager: boolean;
  notification: { readonly permission: NotificationPermission; requestPermission(): Promise<NotificationPermission> } | null;
}
export type EnableResult =
  { ok: true; endpoint: string } | { ok: false; reason: "permission" | "unsupported_push_service" | "failed" };
export interface PushDevice {
  support(): PushSupport;
  sync(api: Api): Promise<string | null>;     // abonnement existant et autorisé : le rattache à la session
  enable(api: Api): Promise<EnableResult>;
  disable(api: Api): Promise<boolean>;        // DELETE sur le serveur, puis désabonnement local
  forget(): Promise<void>;                    // désabonnement local seul ; ne lève jamais
}
export function createPushDevice(env: PushEnv): PushDevice;
export function browserPushEnv(): PushEnv;
```

  `Api` est le type produit par la tâche 5 ; dans cette tâche, déclarer ce type seul dans `web/src/api/client.ts` (signature donnée en tâche 5).

- [ ] **Step 1: Write the failing tests** (le faux stockage est une `Map` à l'interface `Storage` ; `push-env.ts` fournit un faux `PushEnv` qui journalise les appels dans l'ordre)
  - `un autre compte n'hérite de rien` : profil A, semaines et une semaine gardés ; `saveProfile(B)` → `weeks()` et `week(...)` valent `null`.
  - `effacer ne laisse aucune clé « soldes: » sauf la déconnexion en attente`, et laisse une clé étrangère.
  - `au-delà de 12 semaines, la plus ancienne enregistrée disparaît`.
  - `stockage absent, plein, illisible ou qui lève : rien ne casse` (`null` ; `setItem` qui lève ; valeur `"{"` → `null`).
  - `support` : contexte non sûr → `insecure` ; sans `serviceWorker`, `PushManager` ou `Notification` → `unsupported` ; permission `denied` → `denied` ; sinon `ok`.
  - `l'autorisation est demandée avant tout autre appel` : premier élément du journal de `enable` = `requestPermission`.
  - `un abonnement créé avec une autre clé de serveur est remplacé` (premier `subscribe` lève, `unsubscribe` puis second `subscribe`).
  - `le corps envoyé ne contient que endpoint, p256dh et auth` (le faux abonnement porte aussi `expirationTime`).
  - `un abonnement déjà présent sur l'appareil (page d'essai) est rattaché sans nouvelle demande` : `sync` fait un `PUT` et n'appelle ni `requestPermission` ni `subscribe`.
  - `sync ne fait rien sans autorisation`, `forget ne lève pas quand tout échoue`.
- [ ] **Step 2:** `npm test -w @soldes/web` → échec (modules absents).
- [ ] **Step 3:** Implémenter. La logique d'abonnement reprend celle de `server/public/app.js` ; `enable` enregistre `/sw.js` puis attend `serviceWorker.ready`.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: stockage de l'appareil et abonnement aux notifications`

---

### Task 5: Client de l'API, session et chargement

**Files:**
- Create: `web/src/api/client.ts` (complété), `web/src/session/session.ts`, `web/src/data/load.ts`, `web/test/{client,session,load}.test.ts`, `web/test/helpers/fake-api.ts`

**Interfaces:**
- Consumes: `DeviceStore`, `PushDevice`.
- Produces:

```ts
export type ClientError = ApiErrorCode | "offline" | "unreachable";
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ClientError; status: number };
export type Api = <T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown) => Promise<ApiResult<T>>;
export function createApi(fetchFn: typeof fetch): Api;

export type SignedOutNotice = "steam_failed" | "account_disabled" | "expired" | "logout_pending" | "account_deleted";
export type SessionState =
  | { kind: "signedOut"; signup: boolean; notice: SignedOutNotice | null }
  | { kind: "signedIn"; profile: Profile; offline: boolean }
  | { kind: "unreachable" };                  // pas de réponse et rien sur l'appareil
export interface SessionDeps { api: Api; store: DeviceStore; push: PushDevice }
export function startSession(deps: SessionDeps, search: string): Promise<SessionState>;
export function signOut(deps: SessionDeps): Promise<SessionState>;
export function deleteOwnAccount(deps: SessionDeps): Promise<SessionState | ClientError>;
export function expireSession(deps: SessionDeps): SessionState;
export function flushPendingLogout(deps: SessionDeps): Promise<boolean>;  // vrai s'il ne reste rien en attente

export type Loaded<T> =
  | { kind: "fresh"; data: T }
  | { kind: "saved"; data: T; savedAt: string }
  | { kind: "expired" }
  | { kind: "missing"; error: ClientError };
export function loadWeeks(deps: { api: Api; store: DeviceStore; now(): Date }): Promise<Loaded<WeeksResponse>>;
export function loadWeek(deps: { api: Api; store: DeviceStore; now(): Date }, weekStart: string): Promise<Loaded<WeekResponse>>;
```

`fake-api.ts` : `fakeApi(routes: Record<string, ApiResult<unknown> | ApiResult<unknown>[]>)` rend `{ api, calls }` ; les clés sont `"GET /api/me"` ; une liste est consommée dans l'ordre ; une route non prévue fait échouer le test.

Règles de session :

| Situation | Résultat |
| --- | --- |
| Déconnexion en attente | `POST /api/logout` d'abord ; s'il échoue, `signedOut`/`logout_pending`, sans appeler `/api/me` ni lire le stockage |
| `/api/me` réussit | `saveProfile`, `push.sync`, `signedIn` |
| `/api/me` répond 401 | `wipe` ; `signedOut` ; `signup` si `?inscription=1` ; l'abonnement de l'appareil n'est pas touché |
| `offline` ou `unreachable`, profil gardé | `signedIn`, `offline: true` |
| `offline` ou `unreachable`, rien de gardé | `unreachable` |
| Autre erreur de `/api/me` (`internal`, `too_many_requests`…) | comme `unreachable`, selon ce qui est gardé |
| `?erreur=connexion` / `?erreur=compte`, non connecté | notice `steam_failed` / `account_disabled` |

`signOut` : poser « en attente », `wipe`, `push.forget()`, puis `POST /api/logout` ; retirer « en attente » s'il réussit. `deleteOwnAccount` : `DELETE /api/me` ; en cas d'échec rien n'est effacé et le code d'erreur est rendu ; sinon `wipe`, `forget`, `account_deleted`. `load*` : succès → enregistre puis `fresh` ; 401 → `wipe`, `expired` ; `offline`/`unreachable` → `saved` si présent, sinon `missing` ; autre erreur → `missing`.

- [ ] **Step 1: Write the failing tests**
  - client : pas d'en-tête `content-type` sans corps (Fastify refuse un corps JSON vide) ; `fetch` qui lève → `offline`, statut 0 ; réponse 502 en HTML → `unreachable` ; réponse 200 non JSON → `unreachable` ; 400 `{error:"invalid_code"}` → ce code ; aucun appel à `console`.
  - session : un test par ligne du tableau, avec le contenu du stockage et les appels vérifiés.
  - `déconnexion sans réseau : appareil vidé, alertes coupées, session fermée au retour sans rouvrir l'application` : `signOut` avec `offline` → stockage sans donnée, `forget` appelé, notice `logout_pending` ; puis `startSession` avec `POST /api/logout` réussi et `/api/me` en 401 → `signedOut`, plus rien en attente ; puis cas où `logout` échoue encore → `/api/me` n'est jamais appelé.
  - `une session expirée n'affiche plus rien de l'appareil` : données gardées, 401 → `weeks()` vaut `null`.
  - `supprimer son compte sans réseau ne supprime rien`.
  - load : les quatre issues.
- [ ] **Step 2:** `npm test -w @soldes/web` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: session, client de l'API et lecture hors connexion`

---

### Task 6: Navigation, coquille, style et connexion

**Files:**
- Create: `web/index.html` (`lang="fr"`, `viewport-fit=cover`, manifeste, icônes, `<noscript>`), `web/src/{main.tsx,App.tsx,router.ts}`, `web/src/components/Shell.tsx`, `web/src/views/SignedOut.tsx`, `web/src/styles/{tokens.css,app.css}`, `web/test/{router.test.ts,app.test.tsx,contrast.test.ts}`

**Interfaces:**
- Consumes: tâches 3 à 5.
- Produces:

```ts
export type Route =
  | { name: "week"; weekStart: string | null; game: number | null }   // null : la plus récente
  | { name: "history" } | { name: "settings" };
export function parseRoute(path: string, search: string): Route;      // adresse inconnue → semaine
export function routeUrl(route: Route): string;
export function useRoute(): { route: Route; go(route: Route, options?: { replace?: boolean }): void; closeGame(): void };

export interface AppDeps extends SessionDeps { installer: Installer | null; now(): Date; assign(url: string): void }
export function App(props: { deps: AppDeps }): JSX.Element;
export interface ViewProps { deps: AppDeps; profile: Profile; t: Translate; offline: boolean;
  onExpired(): void;                          // l'application appelle expireSession puis affiche son résultat
  onProfile(profile: Profile): void;          // enregistre sur l'appareil et réaffiche
  onSession(state: SessionState): void }      // après signOut ou deleteOwnAccount
```

  Adresses : `/`, `/semaines/AAAA-MM-JJ`, `?jeu=<appid>`, `/historique`, `/parametres`. `closeGame` revient en arrière si la fiche a été ouverte depuis l'application (marque dans `history.state`), sinon remplace l'adresse. `Installer` est produit par la tâche 9 : déclarer ici `export interface Installer { available(): boolean; prompt(): Promise<void>; subscribe(listener: () => void): () => void }` dans `device/install.ts` et passer `null`.

- [ ] **Step 1: Write the failing tests**
  - router : aller-retour `parseRoute(routeUrl(r))` pour chaque forme ; `/semaines/abc` et `/x` → semaine courante ; `?jeu=abc` → `game: null`.
  - app : `déconnecté : un lien « Se connecter avec Steam » vers /api/auth/steam/start` ; `?inscription=1` → champ « Code d'invitation » ; code refusé → message `error.invalid_code`, champ conservé ; succès → `POST /api/signup`, puis `/api/me`, adresse ramenée à `/` ; l'écran déconnecté porte « Application indépendante, non affiliée à Valve. » ; chaque `SignedOutNotice` a son message ; `unreachable` → message et bouton « Réessayer » ; connecté → navigation avec trois liens, `aria-current="page"` sur l'actif, `document.documentElement.lang` égal à la langue du profil ; `avec une déconnexion en attente, le bouton Steam ferme d'abord l'ancienne session` : l'appui appelle `POST /api/logout` avant `deps.assign`, et n'appelle pas `assign` s'il échoue (sinon la nouvelle session serait fermée au chargement suivant) ; hors connexion → bandeau « Hors connexion ».
  - contrast : lit les jetons dans `tokens.css`, vérifie les valeurs du tableau « Direction visuelle » et un rapport WCAG ≥ 4,5 pour `texte` et `texte-doux` sur `fond`, `surface` et `surface-haute`, `alerte` sur `fond` et `surface`, `sur-accent` sur `accent`, `accent` sur `fond`, `surface` et `surface-haute` (badge « Nouveau »), `remise-texte` sur `remise-fond` et sur `fond`.
- [ ] **Step 2:** `npm test -w @soldes/web` → échec.
- [ ] **Step 3:** Implémenter. Police importée depuis le paquet `@fontsource-variable/figtree`. Mise en page selon « Direction visuelle » : barre en bas sous 700 px (avec `env(safe-area-inset-bottom)`), icônes seules de 700 à 1099 px, libellés au-delà ; icônes en SVG dans le JSX. `100vh` en repli avant `100dvh`. Focus visible partout, cibles tactiles de 44 px au moins. Les trois vues connectées sont des titres provisoires remplacés aux tâches 7 à 9.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: coquille adaptative et connexion`

---

### Task 7: Semaine et historique

**Files:**
- Create: `web/src/views/{Week,History}.tsx`, `web/src/components/{GameTile,Toolbar,Notices}.tsx`, `web/src/data/{notices,view-games}.ts`, `web/test/{view-games,notices}.test.ts`, `web/test/{week,history}.test.tsx`, `web/test/helpers/games.ts` (`game(over: Partial<Game>): Game`)

**Interfaces:**
- Consumes: `ViewProps`, `loadWeeks`, `loadWeek`, `useRoute`, formats.
- Produces:

```ts
export interface GameQuery { search: string; onlyNew: boolean; hideEnded: boolean;
  sort: "recommended" | "discount" | "price" | "reviews" }
export const DEFAULT_QUERY: GameQuery;                    // "", false, false, "recommended"
export function viewGames(games: readonly Game[], query: GameQuery): Game[];  // ne modifie pas l'entrée
export function canSortByPrice(games: readonly Game[]): boolean;              // un seul pays

export type WeekNotice =
  | { kind: "pending" }
  | { kind: "failed"; reason: FailureReason; lastSuccessAt: string | null }
  | { kind: "library_stale"; readAt: string }
  | { kind: "personal_key_invalid" };
export function weekNotices(weeks: WeeksResponse, profile: Profile): WeekNotice[];

export function GameTile(props: { game: Game; locale: Locale; t: Translate; onOpen(appid: number): void }): JSX.Element;
```

- [ ] **Step 1: Write the failing tests**
  - view-games : recherche insensible à la casse et aux accents (`"elan"` trouve `"Élan"`) ; chaque filtre ; `recommended` garde l'ordre du serveur ; `discount` décroissant ; `price` croissant ; `reviews` : pourcentage décroissant, sans avis en dernier, puis nombre d'avis ; ordre du serveur en cas d'égalité ; `canSortByPrice` faux pour un mélange FR et US.
  - notices : un test par sorte ; `library_inaccessible` sans liste donne `failed` et jamais `pending`.
  - week : liste de la semaine la plus récente, titre `formatWeek` ; une tuile montre nom, avis, `-75 %`, le prix d'origine (`formatPrice`, dans un élément `<s>`), `formattedPrice`, « Nouveau » ou « Terminée » ; échec avec liste : la liste reste et la date de la dernière réussite est affichée ; `library_inaccessible` : explication (rendre « Détails des jeux » public dans Steam, ou ajouter sa clé dans les paramètres, avec le lien) ; filtres sans résultat → message et « Effacer les filtres » ; semaine vide → message ; image absente ou en erreur (`fireEvent.error`) → le nom à la place ; données de l'appareil → « Hors connexion : données du … » ; `expired` → `onExpired` ; tri par prix absent si deux devises, et retour à « conseillé » s'il était choisi ; bouton « Actualiser » qui recharge la liste et le profil.
  - week, horloge simulée : `première collecte : revérification toutes les 5 s, arrêtée à l'arrivée de la liste, abandonnée après 3 minutes avec le bouton Actualiser` ; aucune minuterie après démontage ; retour au premier plan (`visibilitychange`) plus de 5 minutes après le dernier chargement → un rechargement.
  - history : une ligne par semaine avec date et nombre de jeux, liens vers `/semaines/…` ; aucune semaine → message.
- [ ] **Step 2:** `npm test -w @soldes/web` → échec.
- [ ] **Step 3:** Implémenter. Grille `repeat(auto-fill, minmax(min(100%, 17rem), 1fr))` ; visuels en ratio 460×215, `loading="lazy"`, `alt=""` ; chaque tuile est un lien vers l'adresse de sa fiche (ouvrable dans un nouvel onglet). Le bloc de prix est un composant `PriceBlock` (`web/src/components/PriceBlock.tsx`, mêmes propriétés `game`, `locale`, `t`), repris par la fiche à la tâche 8.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: semaine, historique, recherche et filtres`

---

### Task 8: Fiche d'un jeu

**Files:**
- Create: `web/src/components/GameSheet.tsx`, `web/src/useMediaQuery.ts`, `web/test/sheet.test.tsx`
- Modify: `web/src/views/Week.tsx`, `web/src/styles/app.css`

**Interfaces:**
- Consumes: `useRoute().closeGame`, `Game`, formats.
- Produces: `GameSheet(props: { game: Game; locale: Locale; t: Translate; modal: boolean; onClose(): void }): JSX.Element` ; `useMediaQuery(query: string): boolean`.

- [ ] **Step 1: Write the failing tests** : l'adresse `?jeu=<appid>` ouvre la fiche, y compris au premier chargement ; contenu : nom, visuel, remise, prix final, prix d'origine, avis (« Aucun avis » si `reviewPercent` vaut `null`), fin prévue si `endsAt`, « Terminée » avec sa date si `endedAt`, « Nouveau », date du relevé, lien « Voir sur Steam » avec `href` = `storeUrl`, `target="_blank"`, `rel="noopener noreferrer"` ; Échap et le bouton « Fermer » ferment ; le retour du navigateur (`popstate`) ferme sans quitter la semaine ; en mode `modal` (< 700 px) : `role="dialog"`, `aria-modal="true"`, focus placé dans la fiche, liste `inert` ; sinon panneau `complementary`, liste utilisable ; dans les deux cas, le focus revient à la tuile à la fermeture ; `appid` absent de la semaine → aucune fiche et paramètre retiré.
- [ ] **Step 2:** `npm test -w @soldes/web` → échec.
- [ ] **Step 3:** Implémenter ; panneau fixé à droite à partir de 1100 px (la grille se resserre), superposé de 700 à 1099 px, plein écran en dessous.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: fiche d'un jeu`

---

### Task 9: Paramètres, notifications et installation

**Files:**
- Create: `web/src/views/Settings.tsx`, `web/src/device/install.ts` (complété), `web/test/{settings.test.tsx,install.test.ts}`
- Modify: `web/src/main.tsx` (capture `beforeinstallprompt` dès le démarrage)

**Interfaces:**
- Consumes: `ViewProps`, `PushDevice`, `signOut`, `deleteOwnAccount`, `Installer` (tâche 6).
- Produces: `createInstaller(target: EventTarget, standalone: () => boolean): Installer` ; `available()` n'est vrai qu'après `beforeinstallprompt`, hors mode installé, et jusqu'à l'usage ou `appinstalled`.

La page se termine par « Application indépendante, non affiliée à Valve. » (test à ajouter à ceux de l'étape 1).

Rubriques, dans l'ordre : Compte Steam (nom, identifiant, « Se déconnecter ») ; Clé d'API personnelle ; Notifications sur cet appareil ; Préférences (langue, pays et devise « Euro (France) » / « Dollar (États-Unis) », remise minimale) ; Installer l'application ; Supprimer mon compte.

Textes imposés (français ; l'anglais en donne l'équivalent) :
- clé : « Facultative. Elle sert à lire votre bibliothèque si votre profil la cache. Elle est chiffrée sur le serveur, mais la personne qui administre ce serveur peut techniquement la déchiffrer. »
- préférences : « Le pays et la remise minimale s'appliquent aux collectes suivantes. Les listes déjà reçues ne changent pas. »
- notifications : « Les envois automatiques de la semaine arriveront dans une prochaine version. »
- notifications, `unsupported` : « Ce navigateur ne propose pas les notifications web. Sur iPhone ou iPad, ajoutez d'abord le site à l'écran d'accueil. »
- installation sans invite : « Si votre navigateur le permet, installez l'application depuis son menu (« Installer » ou « Ajouter à l'écran d'accueil »). Elle fonctionne aussi dans un onglet. »

- [ ] **Step 1: Write the failing tests** : chaque préférence envoie `PATCH /api/me` avec cette seule propriété, appelle `onProfile`, et la langue change à l'écran ; remise `49` ou `101` ou `55.5` → aucun appel et message ; échec d'une préférence → message et ancienne valeur ; clé : champ `type="password"`, `autocomplete="off"`, `spellcheck="false"` ; succès → champ vidé, « Clé enregistrée » ; refus de format → message ; `après enregistrement, la clé n'est ni dans le stockage de l'appareil ni dans la page` ; « Retirer la clé » si `hasPersonalKey` ; avertissement si `personalKeyInvalid` ; notifications : un message distinct pour `insecure`, `unsupported`, `denied`, sans bouton ; non abonné → « Activer les notifications » ; abonné → « Envoyer une notification de test » et « Désactiver sur cet appareil » ; résultats `sent`, `gone` (retour à « Activer »), `failed`, refus d'autorisation, `unsupported_push_service` ; déconnexion → `signOut` ; suppression : le premier appui ouvre une confirmation dans la page (aucune boîte `confirm`) qui dit que compte, historique et alertes seront effacés et que c'est irréversible ; « Annuler » n'appelle rien ; la confirmation appelle `DELETE /api/me` ; hors connexion, les actions qui demandent le serveur sont désactivées avec une explication, sauf la déconnexion ; installer : bouton si `available()`, sinon le texte imposé ; tests de `createInstaller` pour les trois fins de disponibilité (`preventDefault` appelé sur l'invite).
- [ ] **Step 2:** `npm test -w @soldes/web` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: parametres, notifications et installation`

---

### Task 10: Service worker, manifeste et hors connexion

**Files:**
- Create: `web/public/{sw.js,manifest.webmanifest,icon.svg,icon-192.png,icon-512.png,apple-touch-icon.png}`, `web/build/shell.ts`, `web/test/{sw,shell}.test.ts` (environnement `node`)
- Modify: `web/vite.config.ts`, `web/src/main.tsx` (enregistre `/sw.js` au démarrage si `serviceWorker` existe)

**Interfaces:**
- Produces: `injectShell(source: string, files: { path: string; content: Uint8Array | string }[]): string` — remplace l'unique `__SHELL__` de `sw.js` par `{"version":"<12 caractères de SHA-256 des chemins et contenus>","files":["/index.html",…]}` ; `shellPlugin(): Plugin` l'applique à `dist/sw.js` après la construction.

Règles du service worker :
- il garde les gestionnaires `push` et `notificationclick` de `server/public/sw.js`, à l'identique ;
- installation : met la liste en réserve dans `soldes-coquille-<version>`, puis `skipWaiting` ; activation : supprime les autres réserves `soldes-coquille-*`, puis `clients.claim` ;
- requêtes : ne répond pas (`respondWith` non appelé) à une requête non `GET`, d'un autre site, ou dont le chemin commence par `/api/` ; navigation : réseau d'abord, `/index.html` en réserve si le réseau échoue ou si la réponse est ≥ 500 ; fichier de la liste : réserve d'abord ; le reste : réseau.

Manifeste : `id` et `scope` `/`, `start_url` `/`, `display` `standalone`, `lang` `fr`, couleurs `#18212d`, icônes 192 et 512 (PNG) et SVG. Les PNG sont produits une fois depuis `icon.svg` avec le Chromium de l'atelier et versionnés.

- [ ] **Step 1: Write the failing tests** : `sw.test.ts` exécute `public/sw.js` (après `injectShell`) dans `node:vm` avec de faux `self`, `caches` et `fetch`.
  - `l'API n'est jamais interceptée ni mise en réserve` : `/api/weeks` et la navigation `/api/auth/steam/start` → `respondWith` non appelé.
  - image d'un autre site et `POST` → non interceptés.
  - navigation hors réseau ou réponse 502 → la page en réserve ; en ligne → la réponse du réseau.
  - activation : une ancienne réserve disparaît, une réserve étrangère reste.
  - `une notification s'affiche toujours`, même avec une charge illisible ; l'appui ouvre une adresse du site seulement.
  - `shell.test.ts` : la version change si un contenu change ; source sans `__SHELL__` ou avec deux → erreur.
  - manifeste : champs ci-dessus ; chaque icône annoncée existe, et les dimensions lues dans l'en-tête PNG correspondent.
- [ ] **Step 2:** `npm test -w @soldes/web` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test && npm run typecheck` → tout passe.
- [ ] **Step 5: Commit** — `feat: application installable et disponible hors connexion`

---

### Task 11: Servir l'application, Docker et retrait de la page d'essai

**Files:**
- Create: `web/build/check-dist.ts`, `web/test/check-dist.test.ts`, `server/test/web.db.test.ts`, `server/test/helpers/web-root.ts`
- Modify: `server/src/app.ts`, `server/test/helpers/app.ts`, `server/test/push.db.test.ts` (retirer le test de la page d'essai ; garder `cache-control: no-store`), `server/test/deploy.test.ts`, `Dockerfile`, `.dockerignore`, `.gitignore` (`test-results/`, `playwright-report/`), `compose.yaml` (service `tests` : `working_dir: /app`), `web/package.json` (`build` = `vite build && node build/check-dist.ts dist`)
- Delete: `server/public/`

**Interfaces:**
- Produces: `Deps.webRoot?: string` (défaut : `web/dist` à côté de `server`) ; `webRootFixture(): { path: string; remove(): void }` (dossier temporaire avec `index.html`, `sw.js`, `manifest.webmanifest`, `assets/app-abc.js`) utilisé par `testApp` ; `checkDist(files: Record<string, string>): string[]` — liste des violations : `<script>` sans `src`, `<style>`, attribut `style=` ou `on…=` dans le HTML ; `url(data:` dans le CSS ; `src` ou `href` de `<script>` et `<link>`, ou `url(http`, vers un autre site.

- [ ] **Step 1: Write the failing tests**
  - `web.db.test.ts` : `/`, `/historique`, `/parametres`, `/semaines/2026-11-30` → 200 avec le contenu d'`index.html` ; `/inconnu` et `/api/inconnu` → 404 JSON ; `cache-control` vaut `public, max-age=31536000, immutable` sous `/assets/`, `no-cache` pour `/`, `/historique`, `/sw.js` et le manifeste, `no-store` sous `/api/` ; la politique de contenu est exactement celle des Global Constraints ; `/assets/../../package.json` ne sort pas du dossier.
  - `check-dist.test.ts` : un cas par violation, et une version propre sans violation.
  - `deploy.test.ts` : une étape `web-build` lance `npm run build -w @soldes/web` ; l'étape `server` copie `--from=web-build /app/web/dist web/dist`, ne contient ni `web/src` ni `server/public`, garde `--omit=dev` et `USER node` ; `.dockerignore` admet `!web` et exclut `web/dist`.
- [ ] **Step 2:** `npm run test:all` → échec.
- [ ] **Step 3:** Implémenter : `@fastify/static` avec `cacheControl: false`, en-têtes posés dans `onSend` ; trois routes explicites pour les adresses de l'application (pas de repli général). Le `Dockerfile` copie `web/package.json` dans `base` ; `web-build` copie `web` et `server/src/api.ts` ; l'étape `test` copie aussi `web` et lance les tests des deux ateliers. Appliquer à `web` la règle de droits de la tâche 1.
- [ ] **Step 4:** `npm run build -w @soldes/web` → construction réussie, aucune violation (réglage Vite `build.assetsInlineLimit: 0`). `npm run test:all && npm run typecheck` → tout passe. `docker compose config --quiet` → aucune sortie. Dans une copie du dépôt dont les fichiers sont lisibles par tous, rejouer les commandes de l'étape `test` avec l'utilisateur `nobody` → elles réussissent (les images ne peuvent pas être construites dans l'atelier : le dire).
- [ ] **Step 5:** Démarrer le serveur sur la base locale avec des secrets jetables (générés par `admin.ts secrets` dans un fichier temporaire, jamais affichés) ; `curl` de `/`, `/historique`, `/sw.js` → 200.
- [ ] **Step 6: Commit** — `feat: servir l'application a la place de la page d'essai`

---

### Task 12: Essais dans les navigateurs (Playwright)

**Files:**
- Create: `web/playwright.config.ts`, `web/e2e/{fake-server.ts,data.ts,app.spec.ts,offline.spec.ts,notifications.spec.ts}`
- Modify: `web/package.json` (`e2e`), `Dockerfile` (étape `e2e`, `FROM mcr.microsoft.com/playwright:v1.65.1-noble`), `compose.yaml` (service `e2e`, profil `e2e`, `init: true`, `ipc: host`, sans port publié), `server/src/app.ts` (exporte `CONTENT_POLICY`), `server/test/deploy.test.ts`

**Interfaces:**
- Produces: `fake-server.ts` sert `web/dist` avec `CONTENT_POLICY` et une fausse API en mémoire typée par `server/src/api.ts` (état choisi par le cookie `scenario` : `deconnecte`, `inscription`, `connecte`) ; aucune connexion à Steam. Variables : `E2E_BROWSERS` (défaut `chromium,firefox,webkit`), `E2E_CHROMIUM_PATH` (Chromium déjà installé).

Chaque scénario d'`app.spec.ts` passe dans les trois tailles 1440×900, 640×900 et 390×844. Les images de Steam sont remplacées par une image locale grâce à l'interception de Playwright.

- [ ] **Step 1: Write the tests**
  - app : parcours connexion → inscription → semaine → fiche → retour arrière → historique → paramètres → déconnexion ; `aucune violation de la politique de contenu` (écouteur `securitypolicyviolation` posé avant chargement, et aucune erreur en console) ; les polices chargées sont celles du site (`document.fonts.check`) ; pas de défilement horizontal (`scrollWidth <= clientWidth`) ; barre en bas sous 700 px, à gauche au-delà ; parcours au clavier jusqu'à l'ouverture et la fermeture d'une fiche.
  - offline : après une visite et le service worker actif, réseau coupé, rechargement → la semaine s'affiche avec « Hors connexion » ; déconnexion hors réseau puis rechargement → aucun nom de jeu à l'écran ni dans `localStorage`. Si un moteur de Playwright ne gère pas le service worker hors réseau, le scénario y est ignoré **avec sa raison**, jamais retiré en silence.
  - notifications, « avec » : `PushManager`, abonnement et permission simulés par `addInitScript` → activer, tester, désactiver ; « sans » : `PushManager` supprimé → le message d'explication, et le reste de l'application fonctionne. Ces essais ne prouvent pas la réception réelle, qui reste un essai à la main.
  - `deploy.test.ts` : le service `e2e` a un profil, aucun port, et l'étiquette de son image porte la même version que `@playwright/test`.
- [ ] **Step 2:** Écrire d'abord la configuration et les scénarios ; `E2E_BROWSERS=chromium E2E_CHROMIUM_PATH=/usr/bin/google-chrome npm run e2e -w @soldes/web` → échec (faux serveur absent). Écrire le faux serveur, puis corriger ce que les essais révèlent (chaque défaut de l'application reçoit d'abord un test Vitest qui échoue, quand c'est possible).
- [ ] **Step 3:** Même commande → tout passe ; `npm test && npm run typecheck && docker compose config --quiet` → tout passe. Noter que Firefox, WebKit et l'image Docker restent **à lancer sur le VPS**.
- [ ] **Step 4: Commit** — `test: essais dans les navigateurs avec Playwright`

---

### Task 13: Contrôle visuel, guide et état du projet

**Files:**
- Modify: `web/src/styles/app.css` (retouches), `docs/serveur.md`, `CLAUDE.md`, `server/test/deploy.test.ts` si le guide change une commande vérifiée

- [ ] **Step 1:** Avec le faux serveur, capturer semaine, fiche, historique, paramètres, connexion et états d'échec en 1440×900, 900×900, 640×900 et 390×844 ; regarder chaque capture ; corriger débordements, textes coupés, alignements, contrastes et focus invisibles ; comparer à « Direction visuelle ». Joindre quatre captures au compte rendu.
- [ ] **Step 2:** Guide : passer le VPS sur la branche (`git fetch && git switch feat/application-web`), reconstruire, retour en arrière (`git switch feat/serveur && docker compose up -d --build`) ; lancer les essais navigateurs (`docker compose --profile e2e run --rm --build e2e`) ; sur un appareil qui utilisait la page d'essai, recharger deux fois puis envoyer une notification de test sans réactiver ; liste d'essais à faire (Android, Windows, Omarchy : affichage, installation, **connexion Steam dans l'application installée**, hors connexion, notification ; Safari et Samsung Internet si disponibles) et tableau « navigateur — essayé / non essayé », rempli seulement avec des essais réels. Retirer les mentions de la page d'essai.
- [ ] **Step 3:** `CLAUDE.md` : état, règles de l'atelier web (textes dans les dictionnaires, politique de contenu, service worker qui n'intercepte pas l'API), commandes.
- [ ] **Step 4:** `npm run test:all && npm run typecheck && npm run build -w @soldes/web && npm audit` → tout passe, 0 vulnérabilité ; sur un clone neuf, `npm ci` puis les mêmes commandes → mêmes résultats.
- [ ] **Step 5: Commit** — `docs: guide et etat du projet pour l'application web`

---

## Hors de ce plan

Réglages d'heure et de jours, envoi planifié, résumé ou aperçu des notifications et leur traduction (plan 4 ; la notification de test reste en français). Sauvegardes, durée de conservation, politique de confidentialité et finition (plan 5). Réserves mineures du plan 2 non reprises ici : limite partagée entre visiteurs IPv6, cohérence `SITE_ADDRESS`/`BASE_URL`, en-tête HSTS, format de `STEAM_SERVER_KEY`, cause des envois ratés absente du journal.

## Hypothèses non vérifiées

| Hypothèse | Si elle est fausse |
| --- | --- |
| L'image `mcr.microsoft.com/playwright:v1.65.1-noble` existe et son Node exécute les fichiers `.ts` (la page de documentation n'a pas pu être consultée) | La construction du service `e2e` échoue ; l'application n'est pas touchée. Corriger l'étiquette ou partir de `node:26-slim` |
| Le navigateur conserve l'abonnement quand `/sw.js` change de contenu à la même adresse | L'appareil doit toucher de nouveau « Activer les notifications » |
| Firefox et WebKit de Playwright passent les mêmes scénarios que Chromium | Défauts découverts au premier lancement sur le VPS, à corriger avant de déclarer ces moteurs vérifiés |
| `npm ci` des deux ateliers réussit dans les images (non constructibles dans l'atelier) | La construction échoue sur le VPS, l'ancienne version continue de tourner |
