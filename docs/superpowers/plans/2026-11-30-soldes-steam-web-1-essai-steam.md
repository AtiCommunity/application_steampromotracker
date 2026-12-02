# Soldes Steam (web), plan 1 : essai Steam en TypeScript

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prouver avec de vraies réponses que Steam fournit les données nécessaires, et livrer le module TypeScript qui les lit.

**Architecture:** Le dossier `server/src/steam/`, sans base ni API web, isole tous les appels à Steam derrière des fonctions typées. Un script de capture enregistre de vraies réponses, qui servent ensuite de tests de contrat. Le serveur du plan 2 réutilisera ce module.

**Tech Stack:** Node.js 26, TypeScript 7 (vérification des types seule : Node exécute les `.ts` directement), `fetch` intégré à Node, Vitest 5, espaces de travail npm. Aucune dépendance à l'exécution.

**Spec:** `docs/superpowers/specs/2026-11-30-soldes-steam-web-design.md`

## Suite des plans

| Plan | Contenu | Condition de départ |
|---|---|---|
| **1 (ce plan)** | Essai Steam | Conception validée |
| 2 | Serveur : connexion Steam, invitations, comptes, clés, collecte, historique, première notification de test | Plan 1 concluant |
| 3 | Application web React | API du plan 2 |
| 4 | Notifications | Plans 2 et 3 |
| 5 | Finition, installation, déploiement VPS, sauvegarde | Plan 4 |

La compatibilité entre navigateurs (essais Playwright, détection des capacités) relève des plans 2 à 5. Ce plan ne contient aucun code exécuté dans un navigateur.

## Global Constraints

- SteamDB n'est jamais utilisé.
- Seul `server/src/steam/` définit les appels à l'API de données Steam ; le script de capture passe par son client HTTP.
- Remise égale ou supérieure au seuil choisi ; 50 % par défaut et au minimum (le minimum est une proposition de la spec).
- Jeux seuls, sans extensions ni logiciels.
- La collecte des promos utilise uniquement la clé du serveur.
- Bibliothèque : la clé personnelle sert si elle est présente ; si elle est invalide, le signaler puis essayer la clé du serveur.
- Une bibliothèque inaccessible n'est jamais traitée comme une bibliothèque vide.
- Prix régionaux de Steam, sans conversion ; euro (`FR`) par défaut.
- Aucune clé dans le code, les fichiers versionnés, les fixtures, les messages d'erreur ou les journaux.
- Node.js 26 au minimum (`"engines": {"node": ">=26"}`). Modules ES. Les imports relatifs gardent l'extension `.ts`. Pas de syntaxe TypeScript à transformer (`enum`, propriétés déclarées dans un constructeur) : `erasableSyntaxOnly`.
- Commits au format Conventional Commits, jamais sur `main`.
- Sur le VPS, rien ne s'installe en dehors de Docker et Docker Compose (demande du 2026-11-30) : l'essai Steam s'exécute avec le service `steam` de `compose.yaml` (profil `essai`). Les clés sont transmises au lancement par leurs noms de variables, jamais écrites dans l'image, `compose.yaml` ou un fichier. Cela remplace, dans la tâche 2, la partie du mode d'emploi qui installe Node.js.

## Ce qui n'est pas vérifié

`IStoreQueryService/Query` n'est pas officiellement documentée. La [documentation communautaire](https://github.com/benhurk/IStoreQueryService-Query-v1-Documentation/blob/main/README.md) nomme le filtre `filter` et ne décrit ni la réponse ni le filtre de remise. Les [protobufs suivis](https://raw.githubusercontent.com/SteamDatabase/Protobufs/master/webui/service_storequery.proto) indiquent un filtre de remise minimale. **Les noms de champs des tâches 2 à 5 sont donc des hypothèses.** La tâche 2 les confronte à de vraies réponses. En cas d'écart, corriger les interfaces, les tests et ce plan avant de continuer.

## Vérifié le 2026-11-30 (essai jetable, Node 26.13.1)

- TypeScript 7.0.2, Vitest 5.1.2 et l'exécution directe d'un `.ts` par Node fonctionnent ensemble.
- Avec `NODE_DEBUG=fetch` ou `NODE_DEBUG=undici`, Node écrit le chemin complet des requêtes, paramètres compris. Définir la variable après le démarrage n'a pas cet effet.
- L'erreur de `fetch` pour une adresse invalide recopie l'adresse, paramètres compris.

## Ajustements après les captures (2026-11-30)

- Faute de second compte, la capture a été faite avec le compte de l'utilisateur, en mode `public` seul : cinq fichiers au lieu de sept. La tâche 4 n'a pas de capture réelle privée ; ses cas « inaccessible » reposent sur des réponses simulées, non vérifiées. À vérifier avant d'ouvrir l'application à d'autres.
- Tâche 3 : `best_purchase_option` peut être un lot. `parseDeal` retient alors l'offre de `purchase_options` la moins chère qui a un `packageid`, une remise et `included_game_count` égal à 1 ; sans elle, l'article est écarté. Le seuil local porte sur l'offre retenue.
- Tâche 5 : `type` 0 désigne un jeu, 4 une extension.
- Constats détaillés : `docs/essai-steam.md`.

## Review Focus

1. `NODE_DEBUG` est défini dans le terminal : le client refuse de démarrer au lieu d'afficher la clé (tâche 1).
2. Clé ou SteamID collés avec des espaces ou un retour à la ligne, ou SteamID mal copié : les espaces sont retirés ; un SteamID qui n'a pas 17 chiffres est refusé avant tout appel, avec un message clair (tâche 2).
3. Steam ignore le filtre de remise : aucun jeu sous le seuil ne sort du module (tâche 3).
4. Réponse au format inconnu : une erreur, jamais une liste vide qui ferait croire qu'il n'y a pas de soldes ; un article illisible est écarté sans perdre les autres (tâche 3).
5. Bibliothèque privée, comparée à une bibliothèque publique vide : `null` pour la première, tableau vide pour la seconde (tâche 4).

## Fichiers

```
.gitignore
CLAUDE.md
package.json                     espaces de travail npm
package-lock.json
server/package.json
server/tsconfig.json
server/src/steam/errors.ts       erreurs du module
server/src/steam/http.ts         requêtes, essais, protection des clés
server/src/steam/models.ts       types de données
server/src/steam/deals.ts        promos
server/src/steam/library.ts      bibliothèque et choix de la clé
server/src/steam/details.ts      étiquettes, avis, images
server/scripts/capture-steam.ts  capture de vraies réponses
server/scripts/check-steam.ts    rapport de l'essai
server/test/                     un fichier de test par module
server/test/fixtures/real/       captures nettoyées
docs/essai-steam.md              mode d'emploi, résultat et décision
```

Les commandes `npm` se lancent depuis la racine du dépôt, les commandes `node scripts/…` depuis `server/`. `node --version` doit afficher 26 ou plus.

## Code Python à porter

Il reste lisible dans l'historique : `git show f292c1c:<chemin>` (`server/src/soldes/steam/http.py`, `server/scripts/capture_steam.py`, `docs/essai-steam.md`). Il sert de référence de comportement ; les tests ci-dessous font foi. Un dossier `server/` non suivi (`.venv`, caches) peut subsister d'une session précédente : il est ignoré par Git et ne se commite pas.

---

### Task 1: Socle TypeScript et client HTTP sûr

**Files:**
- Create: `package.json`, `package-lock.json`, `server/package.json`, `server/tsconfig.json`, `server/src/steam/errors.ts`, `server/src/steam/http.ts`
- Test: `server/test/http.test.ts`

**Interfaces:**
- Produces: `SteamError extends Error` et ses sous-classes `SteamUnavailable`, `SteamKeyRejected`, `SteamFormatError`, chacune avec `name` égal au nom de sa classe
- Produces: `type FetchLike = (url: string, init: RequestInit) => Promise<Response>`
- Produces: `interface JsonGetter { getJson(url: string, params: Record<string, string>): Promise<Record<string, unknown>> }`
- Produces: `class SteamHttp implements JsonGetter`, constructeur `(options?: { fetch?: FetchLike; attempts?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void>; env?: Record<string, string | undefined> })`, défauts : `fetch` global, 3, 20000, `setTimeout`, `process.env`

- [ ] **Step 1: Préparer le projet**

Racine : `{"name": "soldes-steam", "private": true, "type": "module", "workspaces": ["server"], "engines": {"node": ">=26"}}`, scripts `test` et `typecheck` qui appellent ceux de chaque espace de travail (`npm run test --workspaces`, `npm run typecheck --workspaces`).
`server/package.json` : nom `@soldes/server`, `private`, `type: module`, scripts `"test": "vitest run"` et `"typecheck": "tsc -p tsconfig.json"`.
`server/tsconfig.json`, `compilerOptions` : `target: es2024`, `module: nodenext`, `strict`, `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `types: ["node"]` ; `include: ["src", "scripts", "test"]`.

Run: `npm install -D -w @soldes/server typescript@7 vitest@5 @types/node@26`
Expected: installation sans erreur, `package-lock.json` créé

- [ ] **Step 2: Écrire les tests**

```ts
import { describe, expect, test, vi } from "vitest";
import { inspect } from "node:util";
import { SteamError, SteamFormatError, SteamKeyRejected, SteamUnavailable } from "../src/steam/errors.ts";
import { SteamHttp, type FetchLike } from "../src/steam/http.ts";

const URL_ = "https://api.steampowered.com/x";
const KEY = "SECRET123";

function client(fetch: FetchLike, waits: number[] = []) {
  return new SteamHttp({ fetch, env: {}, sleep: async (ms) => void waits.push(ms) });
}
async function failure(promise: Promise<unknown>): Promise<Error> {
  return promise.then(() => { throw new Error("aucune erreur"); }, (e: Error) => e);
}
function assertSafe(error: Error) {
  expect(inspect(error, { depth: 10 })).not.toContain(KEY);
  expect(inspect(error, { depth: 10 })).not.toContain("api.steampowered.com");
  expect(error.cause).toBeUndefined();
}

test.each([429, 500, 503])("statut %i : trois essais puis SteamUnavailable", async (status) => {
  const waits: number[] = [];
  const fetch = vi.fn(async () => new Response("", { status }));
  const error = await failure(client(fetch, waits).getJson(URL_, { key: KEY }));
  expect(error).toBeInstanceOf(SteamUnavailable);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(waits).toEqual([1000, 2000]);
  assertSafe(error);
});

test.each(["TypeError", "TimeoutError"])("%s puis succès", async (name) => {
  const fetch = vi.fn()
    .mockRejectedValueOnce(Object.assign(new Error(`${URL_}?key=${KEY}`), { name }))
    .mockResolvedValueOnce(Response.json({ ok: 1 }));
  expect(await client(fetch).getJson(URL_, { key: KEY })).toEqual({ ok: 1 });
});

test("coupure pendant la lecture du corps : nouvel essai, erreur sans clé", async () => {
  const fetch = vi.fn(async () => new Response(new ReadableStream({
    start(c) { c.error(new TypeError(`${URL_}?key=${KEY}`)); },
  })));
  const error = await failure(client(fetch).getJson(URL_, { key: KEY }));
  expect(error).toBeInstanceOf(SteamUnavailable);
  expect(fetch).toHaveBeenCalledTimes(3);
  assertSafe(error);
});

test("toute autre erreur devient SteamError, sans nouvel essai ni URL", async () => {
  const fetch = vi.fn().mockRejectedValue(new RangeError(`${URL_}?key=${KEY}`));
  const error = await failure(client(fetch).getJson(URL_, { key: KEY }));
  expect(error.constructor).toBe(SteamError);
  expect(fetch).toHaveBeenCalledTimes(1);
  assertSafe(error);
});

test("adresse invalide : SteamError sans l'adresse", async () => {
  const error = await failure(client(vi.fn()).getJson(`http://[mauvais?key=${KEY}`, {}));
  expect(error).toBeInstanceOf(SteamError);
  assertSafe(error);
});

test.each([401, 403])("statut %i : clé refusée, sans nouvel essai", async (status) => {
  const fetch = vi.fn(async () => new Response("", { status }));
  await expect(client(fetch).getJson(URL_, { key: KEY })).rejects.toBeInstanceOf(SteamKeyRejected);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([302, 404])("statut %i : SteamError sans nouvel essai", async (status) => {
  const fetch = vi.fn(async () => new Response(null, { status }));
  const error = await failure(client(fetch).getJson(URL_, { key: KEY }));
  expect(error.constructor).toBe(SteamError);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("les redirections ne sont pas suivies, le délai est posé, les paramètres sont encodés", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({}));
  await client(fetch).getJson(URL_, { key: KEY, input_json: '{"a":"&"}' });
  const [url, init] = fetch.mock.calls[0]!;
  expect(new URL(url).searchParams.get("input_json")).toBe('{"a":"&"}');
  expect(init.redirect).toBe("manual");
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

test.each(["<html>SECRET123", "[1]", "null"])("corps inattendu %s", async (body) => {
  const error = await failure(client(async () => new Response(body)).getJson(URL_, { key: KEY }));
  expect(error).toBeInstanceOf(SteamFormatError);
  assertSafe(error);
});

describe("NODE_DEBUG afficherait la clé", () => {
  test.each(["fetch", "undici", "*", "http"])("NODE_DEBUG=%s : refus de démarrer", (value) => {
    expect(() => new SteamHttp({ env: { NODE_DEBUG: value } })).toThrow(/NODE_DEBUG/);
  });
  test("NODE_DEBUG vide : accepté", () => {
    expect(() => new SteamHttp({ env: { NODE_DEBUG: "" } })).not.toThrow();
  });
});
```

- [ ] **Step 3: Vérifier l'échec**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/steam/errors.ts'`)

- [ ] **Step 4: Implémenter `errors.ts` et `http.ts`**

- Refuser tout `NODE_DEBUG` non vide (une liste de noms permis serait à contourner par les jokers), avec une `SteamError` qui nomme la variable et demande de la supprimer.
- `new URL(url)` puis les paramètres, dans un `try` qui rend une `SteamError` neuve.
- La lecture `await response.text()` est dans le même `try` que l'appel. `TypeError`, `TimeoutError` et `AbortError` sont retentées, avec 1000 puis 2000 ms d'attente ; 429 et 5xx aussi.
- `JSON.parse` à part ; seul un objet non nul qui n'est pas un tableau est accepté.
- Chaque erreur levée est neuve : sans `cause`, sans message d'origine, sans URL. Le motif se limite au statut ou au `name` de l'erreur.

- [ ] **Step 5: Vérifier la réussite**

Run: `npm test && npm run typecheck`
Expected: tous les tests PASS, aucune erreur de types

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json server/package.json server/tsconfig.json server/src server/test
git commit -m "feat: client HTTP Steam avec essais et protection des cles"
```

---

### Task 2: Capture de vraies réponses (point d'arrêt)

**Files:**
- Create: `server/scripts/capture-steam.ts`, `docs/essai-steam.md`, `server/test/fixtures/real/*.json`
- Test: `server/test/capture.test.ts`

**Interfaces:**
- Consumes: `SteamHttp`, `JsonGetter`, `SteamError`
- Produces: `anonymize(data: Record<string, unknown>): Record<string, unknown>`
- Produces: `save(path: string, data: unknown, secrets: string[]): void` (JSON indenté de 2 espaces, retour à la ligne final)
- Produces: `runCapture(options: { argv: string[]; env: Record<string, string | undefined>; http: JsonGetter; outDir: string; log: (line: string) => void }): Promise<number>` (0 réussite, 1 au moins une capture en échec, 2 saisie incomplète ou invalide) ; le script ne l'appelle que si `import.meta.main`
- Produces: les fichiers `deals_FR.json`, `deals_US.json`, `deals_FR_70.json`, `library_public.json`, `library_private_server_key.json`, `library_private_own_key.json`, `items_FR.json`

**Prérequis, à fournir par la personne** (jamais dans la conversation) :
- Une **nouvelle** clé du serveur. L'ancienne, écrite en clair dans la tâche planifiée, est à remplacer.
- Un second compte Steam, avec l'accord de son titulaire : d'abord public, puis privé, et sa propre clé pour le cas privé.
- Variables d'environnement : `STEAM_SERVER_KEY`, `STEAM_TEST_ID`, `STEAM_TEST_KEY`.

La capture exige un accès à `api.steampowered.com`.

- [ ] **Step 1: Écrire les tests**

```ts
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { anonymize, runCapture, save } from "../scripts/capture-steam.ts";
import { SteamUnavailable } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";

const ID = "76500000000000001"; // faux SteamID
const ENV = { STEAM_SERVER_KEY: "FAKESERVERKEY", STEAM_TEST_ID: ID, STEAM_TEST_KEY: "FAKETESTKEY" };
const tmp = () => mkdtempSync(join(tmpdir(), "capture-"));
const PUBLIC = ["--case", "public", "--dlc-appid", "99"];

function fake(calls: { url: string; params: Record<string, string> }[] = []): JsonGetter {
  return { async getJson(url, params) {
    calls.push({ url, params });
    if (url.includes("IStoreQueryService")) {
      return { response: { store_items: [1, 2, 3, 4, 5, 6].map((appid) => ({ appid })) } };
    }
    return { response: {} };
  } };
}
const run = (argv: string[], env: Record<string, string | undefined>, http: JsonGetter, outDir: string, lines: string[] = []) =>
  runCapture({ argv, env, http, outDir, log: (l) => lines.push(l) });

test("la bibliothèque est réduite à cinq jeux et trois champs", () => {
  const game = { appid: 620, name: "Portal 2", playtime_forever: 5, rtime_last_played: 1700000000 };
  const out = anonymize({ response: { game_count: 9, games: Array(9).fill(game) } }) as any;
  expect(out.response.game_count).toBe(5);
  expect(out.response.games).toHaveLength(5);
  expect(Object.keys(out.response.games[0])).toEqual(["appid", "name", "playtime_forever"]);
});

test("une réponse sans bibliothèque reste telle quelle", () => {
  expect(anonymize({ response: {} })).toEqual({ response: {} });
});

test.each([
  ["texte", { a: ID }],
  ["nombre arrondi par JavaScript", { a: Number(ID) }],
  ["clé", { a: "FAKESERVERKEY" }],
])("save refuse un secret (%s)", (_label, data) => {
  const path = join(tmp(), "x.json");
  expect(() => save(path, data, ["FAKESERVERKEY", ID, ""])).toThrow(/rien n'est écrit/);
  expect(existsSync(path)).toBe(false);
});

test("cas public : cinq fichiers, cinq jeux et l'extension demandée", async () => {
  const dir = tmp(), calls: { url: string; params: Record<string, string> }[] = [];
  expect(await run(PUBLIC, ENV, fake(calls), dir)).toBe(0);
  expect(readdirSync(dir).sort()).toEqual(
    ["deals_FR.json", "deals_FR_70.json", "deals_US.json", "items_FR.json", "library_public.json"]);
  const items = JSON.parse(calls.at(-1)!.params.input_json!);
  expect(items.ids.map((i: { appid: number }) => i.appid)).toEqual([1, 2, 3, 4, 5, 99]);
  const deals70 = JSON.parse(calls[2]!.params.input_json!);
  expect(deals70.query.filters.price_filters.min_discount_percent).toBe(70);
});

test("cas privé : une lecture avec chaque clé", async () => {
  const dir = tmp(), calls: { url: string; params: Record<string, string> }[] = [];
  expect(await run(["--case", "private", "--dlc-appid", "99"], ENV, fake(calls), dir)).toBe(0);
  expect(readdirSync(dir).sort()).toEqual(["library_private_own_key.json", "library_private_server_key.json"]);
  expect(calls.map((c) => c.params.key)).toEqual(["FAKESERVERKEY", "FAKETESTKEY"]);
});

test("les espaces collés autour des valeurs sont retirés", async () => {
  const calls: { url: string; params: Record<string, string> }[] = [];
  const env = { STEAM_SERVER_KEY: " FAKESERVERKEY\r\n", STEAM_TEST_ID: `\t${ID} ` };
  expect(await run(PUBLIC, env, fake(calls), tmp())).toBe(0);
  const library = calls.find((c) => c.url.includes("GetOwnedGames"))!;
  expect([library.params.key, library.params.steamid]).toEqual(["FAKESERVERKEY", ID]);
});

test.each(["7650000000000000", "765000000000000012", "monpseudo", "   "])(
  "SteamID « %s » refusé avant tout appel", async (id) => {
    const calls: { url: string; params: Record<string, string> }[] = [], lines: string[] = [];
    expect(await run(PUBLIC, { ...ENV, STEAM_TEST_ID: id }, fake(calls), tmp(), lines)).toBe(2);
    expect(calls).toHaveLength(0);
    expect(lines.join("\n")).toContain("STEAM_TEST_ID");
    if (id.trim()) expect(lines.join("\n")).not.toContain(id);
  });

test.each([[["--case", "public"]], [["--case", "autre", "--dlc-appid", "9"]], [["--case", "public", "--dlc-appid", "abc"]]])(
  "options invalides %j", async (argv) => {
    expect(await run(argv, ENV, fake(), tmp())).toBe(2);
  });

test("variable manquante : son nom est affiché", async () => {
  const lines: string[] = [];
  expect(await run(["--case", "private", "--dlc-appid", "9"], { ...ENV, STEAM_TEST_KEY: undefined }, fake(), tmp(), lines)).toBe(2);
  expect(lines.join("\n")).toContain("STEAM_TEST_KEY");
});

test("une capture en échec n'arrête pas les autres", async () => {
  const dir = tmp(), lines: string[] = [], ok = fake();
  const http: JsonGetter = { async getJson(url, params) {
    if (url.includes("GetOwnedGames")) throw new SteamUnavailable("Steam indisponible");
    return ok.getJson(url, params);
  } };
  expect(await run(PUBLIC, ENV, http, dir, lines)).toBe(1);
  expect(readdirSync(dir)).toHaveLength(4);
  expect(lines).toContain("ÉCHEC library_public.json : Steam indisponible");
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test`
Expected: FAIL (`Cannot find module '../scripts/capture-steam.ts'`)

- [ ] **Step 3: Implémenter `capture-steam.ts` et écrire `docs/essai-steam.md`**

Options `--case public|private` et `--dlc-appid <entier positif>`, lues avec `node:util` `parseArgs`. Variables : `STEAM_SERVER_KEY` et `STEAM_TEST_ID` (17 chiffres), plus `STEAM_TEST_KEY` pour le cas privé ; toutes passées par `trim()`. Aucun message ne recopie une valeur. `save` compare le texte à écrire à chaque secret non vide et, pour un secret fait de chiffres, à `String(Number(secret))`. Le client `SteamHttp` du lancement réel est créé dans le bloc `import.meta.main` ; s'il refuse de démarrer, afficher son message et sortir avec le code 2. Dossier de sortie : `server/test/fixtures/real/`, créé au besoin.

Requêtes :
- Promos : `https://api.steampowered.com/IStoreQueryService/Query/v1/`, paramètres `key` et `input_json` : `{"query":{"start":0,"count":50,"sort":21,"filters":{"released_only":true,"type_filters":{"include_games":true},"price_filters":{"min_discount_percent":50}}},"context":{"language":"french","country_code":"FR"},"data_request":{"include_assets":true,"include_reviews":true,"include_tag_count":20,"include_basic_info":true,"include_all_purchase_options":true}}` ; fichiers FR à 50, US à 50, FR à 70
- Bibliothèque : `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/`, paramètres `key`, `steamid`, `include_appinfo=1`, `include_played_free_games=1`, `format=json`
- Détails : `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/`, paramètres `key` et `input_json` avec `ids: [{"appid": …}]` et les mêmes `context` et `data_request`

`items_FR.json` contient les cinq premiers jeux des promos (`response.store_items`, sinon `response.ids`) et l'extension de `--dlc-appid`. Moins de cinq identifiants : capture en échec. Les réponses des bibliothèques privées ou cachées sont conservées telles quelles.

`docs/essai-steam.md` reprend celui de `f292c1c` (valeurs à préparer, saisie masquée sous Linux avec `read -rs` et sous PowerShell avec `SecureString`, ordre public puis privé, accord du titulaire) avec ces changements : Node.js 26 au lieu de Python (téléchargement sur https://nodejs.org ; sous Omarchy, `mise use -g node@26` si `mise` est présent) ; installation par `git clone`, `git switch` sur la branche en cours, puis `npm ci` et `npm test` à la racine ; sous PowerShell, si `npm` est bloqué, `Set-ExecutionPolicy -Scope Process RemoteSigned` ; commandes `node scripts/capture-steam.ts --case public --dlc-appid <id>` puis `--case private`, depuis `server/` ; fichiers attendus dans `server/test/fixtures/real/`.

- [ ] **Step 4: Vérifier la réussite, committer le script, puis demander les captures**

Run: `npm test && npm run typecheck`
Expected: tous les tests PASS, aucune erreur de types

```bash
git add server/scripts server/test/capture.test.ts docs/essai-steam.md
git commit -m "feat: script de capture des reponses Steam"
```

Pousser la branche, puis **s'arrêter** : la personne lance les deux captures (`--case public`, rendre le compte privé, `--case private`).
Expected: sept fichiers JSON dans `server/test/fixtures/real/`

- [ ] **Step 5: Contrôler les captures**

Répondre à chaque question dans `docs/essai-steam.md`, avec le nom exact du champ :
1. Avec un seuil de 70, toutes les remises sont-elles d'au moins 70 ? Le filtre s'appelle-t-il `filters` ou `filter` ?
2. Où sont le total, les articles, le prix final, le prix initial, la remise, la fin de promo et le prix formaté ?
3. FR donne-t-il des euros et US des dollars ?
4. Où sont l'identifiant, le nom, le type, les étiquettes, le pourcentage et le nombre d'avis, l'image ? Quelle adresse de base donne une image qui s'ouvre ?
5. Quelle réponse donnent la bibliothèque publique, la privée avec la clé du serveur, et la privée avec sa propre clé ?

Rechercher les clés et le SteamID dans `server/test/fixtures/real/` sans les écrire sur la ligne de commande.
Expected: aucune occurrence

- [ ] **Step 6: Décider, puis commit**

**S'arrêter et prévenir la personne** si les promos filtrées, les prix en euros ou la bibliothèque publique manquent : la spec demande alors de revoir la source. Si seuls des noms diffèrent, corriger les tâches 3 à 5.

```bash
git add server/test/fixtures docs
git commit -m "test: captures Steam reelles et constats"
```

---

### Task 3: Lecture des promos

**Files:**
- Create: `server/src/steam/models.ts`, `server/src/steam/deals.ts`
- Test: `server/test/deals.test.ts`

**Interfaces:**
- Consumes: `JsonGetter`, `SteamFormatError`, `deals_*.json`
- Produces: `interface Deal { readonly appid: number; readonly name: string; readonly discountPct: number; readonly finalCents: number; readonly originalCents: number; readonly formattedPrice: string; readonly endsAt: Date | null }`
- Produces: `parseDeal(item: unknown): Deal | null`
- Produces: `fetchDeals(http: JsonGetter, key: string, options?: { country?: string; language?: string; minDiscount?: number; pageSize?: number; maxItems?: number }): Promise<Deal[]>`, défauts `"FR"`, `"french"`, 50, 500, 2000

- [ ] **Step 1: Écrire les tests**

```ts
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { fetchDeals, parseDeal } from "../src/steam/deals.ts";
import { SteamFormatError } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";

const item = (appid: number, pct = 75) => ({ appid, name: `Jeu ${appid}`, best_purchase_option: {
  final_price_in_cents: "999", original_price_in_cents: "3999", discount_pct: pct,
  formatted_final_price: "9,99€", active_discounts: [{ discount_end_date: 1796000000 }] } });

function pages(total: number, ...list: unknown[][]) {
  const http = { calls: 0, async getJson() {
    const page = list[http.calls++] ?? [];
    return { response: { metadata: { total_matching_records: total }, store_items: page } };
  } };
  return http;
}
const ids = async (p: ReturnType<typeof fetchDeals>) => (await p).map((d) => d.appid);

test("lecture d'un article", () => {
  const deal = parseDeal(item(1))!;
  expect([deal.finalCents, deal.originalCents, deal.discountPct]).toEqual([999, 3999, 75]);
  expect(deal.endsAt?.getTime()).toBe(1796000000 * 1000);
});

test.each([null, 3, {}, { appid: 1, name: "x" }, item(1, 0),
  { ...item(1), best_purchase_option: { discount_pct: 80 } },
  { ...item(1), best_purchase_option: { ...item(1).best_purchase_option, final_price_in_cents: "abc" } },
])("article illisible écarté sans perdre les autres : %j", async (bad) => {
  expect(parseDeal(bad)).toBeNull();
  expect(await ids(fetchDeals(pages(2, [bad, item(2)]), "k"))).toEqual([2]);
});

test("le seuil est appliqué même si Steam l'ignore", async () => {
  expect(await ids(fetchDeals(pages(2, [item(1, 69), item(2, 70)]), "k", { minDiscount: 70 }))).toEqual([2]);
});

test.each([49, 101, 50.5])("seuil %d refusé", async (minDiscount) => {
  await expect(fetchDeals(pages(0), "k", { minDiscount })).rejects.toBeInstanceOf(RangeError);
});

test("pages qui se chevauchent : aucun doublon", async () => {
  const http = pages(4, [item(1), item(2)], [item(2), item(3)]);
  expect(await ids(fetchDeals(http, "k", { pageSize: 2 }))).toEqual([1, 2, 3]);
});

test("arrêt sur une page vide même si le total ment", async () => {
  const http = pages(999999, [item(1)]);
  await fetchDeals(http, "k", { pageSize: 1 });
  expect(http.calls).toBe(2);
});

test("maxItems", async () => {
  expect(await fetchDeals(pages(3, [item(1), item(2), item(3)]), "k", { maxItems: 2 })).toHaveLength(2);
});

test("aucun résultat annoncé : liste vide", async () => {
  const http: JsonGetter = { getJson: async () => ({ response: { metadata: { total_matching_records: 0 } } }) };
  expect(await fetchDeals(http, "k")).toEqual([]);
});

test.each([{}, { response: {} }, { response: { metadata: { total_matching_records: 5 } } }])(
  "format inconnu : erreur, jamais une liste vide (%j)", async (body) => {
    await expect(fetchDeals({ getJson: async () => body }, "k")).rejects.toBeInstanceOf(SteamFormatError);
  });

test("tous les articles illisibles : erreur", async () => {
  await expect(fetchDeals(pages(1, [{ appid: 1 }]), "k")).rejects.toBeInstanceOf(SteamFormatError);
});

test.each(["deals_FR.json", "deals_US.json", "deals_FR_70.json"])("capture réelle %s", (name) => {
  const body = JSON.parse(readFileSync(new URL(`fixtures/real/${name}`, import.meta.url), "utf8"));
  const items: unknown[] = body.response.store_items;
  expect(items.length).toBeGreaterThan(0);
  expect(items.every((i) => parseDeal(i) !== null)).toBe(true);
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/steam/deals.ts'`)

- [ ] **Step 3: Implémenter `Deal`, `parseDeal` et `fetchDeals`**

Requête de la tâche 2, avec les noms constatés. `start` avance de `pageSize`. Arrêt sur page vide, `start >= total` ou `maxItems` atteint.

- [ ] **Step 4: Vérifier la réussite**

Run: `npm test && npm run typecheck`
Expected: tous les tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/src server/test/deals.test.ts
git commit -m "feat: lecture des promos Steam"
```

---

### Task 4: Bibliothèque et choix de la clé

**Files:**
- Create: `server/src/steam/library.ts`
- Modify: `server/src/steam/models.ts`
- Test: `server/test/library.test.ts`

**Interfaces:**
- Consumes: `JsonGetter`, `SteamKeyRejected`, `SteamUnavailable`, `SteamFormatError`
- Produces: `interface OwnedGame { readonly appid: number; readonly name: string; readonly playtimeMinutes: number }`
- Produces: `interface LibraryResult { readonly games: readonly OwnedGame[] | null; readonly source: "personal" | "server" | null; readonly personalKeyInvalid: boolean }`
- Produces: `fetchLibrary(http: JsonGetter, key: string, steamid: string): Promise<OwnedGame[] | null>` (`null` = inaccessible)
- Produces: `resolveLibrary(http: JsonGetter, serverKey: string, personalKey: string | null, steamid: string): Promise<LibraryResult>`

- [ ] **Step 1: Écrire les tests**

```ts
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SteamFormatError, SteamKeyRejected, SteamUnavailable } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";
import { fetchLibrary, resolveLibrary } from "../src/steam/library.ts";

const PUBLIC = { response: { game_count: 1, games: [{ appid: 620, name: "Portal 2", playtime_forever: 90 }] } };
const HIDDEN = { response: {} };

function byKey(answers: Record<string, Record<string, unknown> | Error>) {
  const used: string[] = [];
  const http: JsonGetter = { async getJson(_url, params) {
    used.push(params.key!);
    const answer = answers[params.key!]!;
    if (answer instanceof Error) throw answer;
    return answer;
  } };
  return { ...http, used };
}

test("privée donne null, publique et vide donne un tableau vide", async () => {
  expect(await fetchLibrary(byKey({ s: HIDDEN }), "s", "1")).toBeNull();
  expect(await fetchLibrary(byKey({ s: { response: { game_count: 0 } } }), "s", "1")).toEqual([]);
});

test.each([{}, { response: { game_count: 2 } }, { response: { games: [{ name: "sans appid" }] } }])(
  "format inconnu %j", async (body) => {
    await expect(fetchLibrary(byKey({ s: body }), "s", "1")).rejects.toBeInstanceOf(SteamFormatError);
  });

test("clé du serveur par défaut", async () => {
  const r = await resolveLibrary(byKey({ s: PUBLIC }), "s", null, "1");
  expect([r.source, r.games![0]!.playtimeMinutes, r.personalKeyInvalid]).toEqual(["server", 90, false]);
});

test("la clé personnelle sert d'abord", async () => {
  const http = byKey({ p: PUBLIC });
  expect((await resolveLibrary(http, "s", "p", "1")).source).toBe("personal");
  expect(http.used).toEqual(["p"]);
});

test("clé personnelle refusée : signalée, puis clé du serveur", async () => {
  const r = await resolveLibrary(byKey({ p: new SteamKeyRejected("refus"), s: PUBLIC }), "s", "p", "1");
  expect([r.source, r.personalKeyInvalid]).toEqual(["server", true]);
});

test("clé personnelle sans accès : la clé du serveur est essayée", async () => {
  const r = await resolveLibrary(byKey({ p: HIDDEN, s: PUBLIC }), "s", "p", "1");
  expect([r.source, r.personalKeyInvalid]).toEqual(["server", false]);
});

test("bibliothèque inaccessible", async () => {
  const r = await resolveLibrary(byKey({ s: HIDDEN }), "s", null, "1");
  expect([r.games, r.source]).toEqual([null, null]);
});

test("une panne ne rend pas la clé invalide", async () => {
  await expect(resolveLibrary(byKey({ p: new SteamUnavailable("panne") }), "s", "p", "1"))
    .rejects.toBeInstanceOf(SteamUnavailable);
});

test("le rejet de la clé du serveur remonte", async () => {
  await expect(resolveLibrary(byKey({ s: new SteamKeyRejected("refus") }), "s", null, "1"))
    .rejects.toBeInstanceOf(SteamKeyRejected);
});

test.each([["library_public.json", true], ["library_private_own_key.json", true],
  ["library_private_server_key.json", false]])("capture réelle %s", async (name, readable) => {
  const body = JSON.parse(readFileSync(new URL(`fixtures/real/${name}`, import.meta.url), "utf8"));
  const games = await fetchLibrary(byKey({ s: body }), "s", "1");
  if (readable) expect(games!.length).toBeGreaterThan(0);
  else expect(games).toBeNull();
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/steam/library.ts'`)

- [ ] **Step 3: Implémenter les types et les deux fonctions**

Adapter la détection de l'inaccessibilité à la réponse capturée. Requête de la tâche 2.

- [ ] **Step 4: Vérifier la réussite**

Run: `npm test && npm run typecheck`
Expected: tous les tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/src server/test/library.test.ts
git commit -m "feat: lecture de la bibliotheque avec choix de la cle"
```

---

### Task 5: Étiquettes, avis et images

**Files:**
- Create: `server/src/steam/details.ts`
- Modify: `server/src/steam/models.ts`
- Test: `server/test/details.test.ts`

**Interfaces:**
- Consumes: `JsonGetter`, `items_FR.json`
- Produces: `interface GameInfo { readonly appid: number; readonly tagIds: readonly number[]; readonly reviewPercent: number | null; readonly reviewCount: number; readonly imageUrl: string | null; readonly isGame: boolean }`
- Produces: `parseGameInfo(item: unknown): GameInfo | null`
- Produces: `fetchGameInfo(http: JsonGetter, key: string, appids: readonly number[], options?: { country?: string; language?: string; batchSize?: number }): Promise<Map<number, GameInfo>>`, défauts `"FR"`, `"french"`, 100

- [ ] **Step 1: Écrire les tests**

Les objets d'entrée reprennent la forme exacte d'un article de `items_FR.json`, relevée à la tâche 2.

| Test | Assertion |
|---|---|
| `capture réelle` | chaque jeu a des `tagIds` non vides ; `imageUrl` commence par `https://` |
| `sans avis` | `reviewPercent === null`, `reviewCount === 0` |
| `sans image` | `imageUrl === null` |
| `une extension n'est pas un jeu` | `isGame === false` pour l'article de l'extension |
| `article illisible` | `parseGameInfo(null)`, `({})` rendent `null` |
| `lots` | 250 identifiants donnent 3 appels de 100, 100 et 50 |
| `doublons` | `[1, 1, 2]` demande 1 et 2 une seule fois chacun |
| `entrée vide` | `Map` vide et aucun appel |
| `article absent` | un identifiant absent de la réponse est absent du résultat, sans erreur |
| `format inconnu` | une réponse sans `response.store_items` lève `SteamFormatError` |

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/steam/details.ts'`)

- [ ] **Step 3: Implémenter `GameInfo`, `parseGameInfo` et `fetchGameInfo`**

Utiliser les champs et l'adresse d'image relevés à la tâche 2 ; requête « Détails » de la même tâche.

- [ ] **Step 4: Vérifier la réussite**

Run: `npm test && npm run typecheck`
Expected: toute la suite PASS

- [ ] **Step 5: Commit**

```bash
git add server/src server/test/details.test.ts
git commit -m "feat: etiquettes, avis et images des jeux"
```

---

### Task 6: Rapport de l'essai

**Files:**
- Create: `server/scripts/check-steam.ts`
- Modify: `docs/essai-steam.md`, `CLAUDE.md`
- Test: `server/test/check.test.ts`

**Interfaces:**
- Consumes: `SteamHttp`, `fetchDeals`, `resolveLibrary`, `fetchGameInfo`, `Deal`, `LibraryResult`, `GameInfo`
- Produces: `summarize(deals: readonly Deal[], library: LibraryResult, infos: ReadonlyMap<number, GameInfo>, minDiscount: number): Summary`, avec `type Summary = Record<"deals" | "belowThreshold" | "ownedInDeals" | "candidates" | "withTags" | "withReviews" | "withImage", number>`

- [ ] **Step 1: Écrire le test**

Avec trois promos (appid 1, 2, 3 à 75 %), l'appid 1 possédé, des informations complètes pour 2 et une extension en 3, attendre `{ deals: 3, belowThreshold: 0, ownedInDeals: 1, candidates: 1, withTags: 1, withReviews: 1, withImage: 1 }`. Avec `library.games === null`, attendre `candidates: 0`. `withTags`, `withReviews` et `withImage` comptent parmi les candidats.

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test`
Expected: FAIL (`Cannot find module '../scripts/check-steam.ts'`)

- [ ] **Step 3: Implémenter `check-steam.ts`**

Un candidat est un jeu non possédé dont `isGame` est vrai. Le script lit les variables de la tâche 2 avec les mêmes contrôles, accepte `--country` (défaut `FR`) et `--min-discount` (défaut 50), et affiche le résumé, le nombre de jeux possédés pour lesquels des étiquettes sont obtenues, trois exemples de prix et la durée. Il n'affiche ni clé ni SteamID. Il ne lance rien quand il est importé (`import.meta.main`).

- [ ] **Step 4: Vérifier avec les vraies données (par la personne)**

Run: `docker compose build steam`, `docker compose run --rm steam`, puis `docker compose run --rm steam node scripts/check-steam.ts`, la même commande avec `--min-discount 70`, puis avec `--country US` (variables saisies comme pour la capture)
Expected: tests PASS ; `belowThreshold` à 0 ; au moins 50 `candidates` à 50 % ; prix en € pour FR et en $ pour US

- [ ] **Step 5: Comparer et conclure**

Ouvrir cinq jeux sur la boutique Steam et comparer prix, remise et image. Compléter `docs/essai-steam.md` : résultats, devises vérifiées avec leur pays (essayer aussi `GB`, `CH`, `CA`), volume total de promos et plafond `maxItems` à retenir, conditions et limites d'usage de l'API à vérifier avant ouverture, puis la décision **continuer** ou **revoir la source**. Mettre à jour la section « État » de `CLAUDE.md`.

- [ ] **Step 6: Commit**

```bash
git add server docs CLAUDE.md
git commit -m "docs: resultat de l'essai Steam"
```
