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
const PRIVATE = ["--case", "private", "--dlc-appid", "99"];

const GAMES = { response: { game_count: 1, games: [{ appid: 620, name: "Portal 2", playtime_forever: 5 }] } };

// « readableBy » : les clés qui voient la bibliothèque du second compte.
function fake(calls: { url: string; params: Record<string, string> }[] = [], readableBy = ["FAKESERVERKEY"]): JsonGetter {
  return { async getJson(url, params) {
    calls.push({ url, params });
    if (url.includes("IStoreQueryService")) {
      return { response: { store_items: [1, 2, 3, 4, 5, 6].map((appid) => ({ appid })) } };
    }
    return readableBy.includes(params.key!) ? GAMES : { response: {} };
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
  expect(await run(PRIVATE, ENV, fake(calls, ["FAKETESTKEY"]), dir)).toBe(0);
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

test("cas public, bibliothèque encore cachée : avertissement et code 1", async () => {
  const lines: string[] = [];
  expect(await run(PUBLIC, ENV, fake([], []), tmp(), lines)).toBe(1);
  expect(lines.join("\n")).toMatch(/ATTENTION library_public\.json.*Public/);
});

test("cas privé, profil encore public : avertissement et code 1", async () => {
  const lines: string[] = [];
  const http = fake([], ["FAKESERVERKEY", "FAKETESTKEY"]);
  expect(await run(PRIVATE, ENV, http, tmp(), lines)).toBe(1);
  expect(lines.join("\n")).toMatch(/ATTENTION library_private_server_key\.json.*public/);
});

test("cas privé avec deux fois la même clé : refus avant tout appel", async () => {
  const calls: { url: string; params: Record<string, string> }[] = [], lines: string[] = [];
  const env = { ...ENV, STEAM_TEST_KEY: " FAKESERVERKEY " };
  expect(await run(PRIVATE, env, fake(calls), tmp(), lines)).toBe(2);
  expect(calls).toHaveLength(0);
  expect(lines.join("\n")).toContain("STEAM_TEST_KEY");
  expect(lines.join("\n")).not.toContain("FAKESERVERKEY");
});
