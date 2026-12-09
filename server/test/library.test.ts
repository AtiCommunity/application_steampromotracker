import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SteamFormatError, SteamKeyRejected, SteamUnavailable } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";
import { fetchLibrary, resolveLibrary } from "../src/steam/library.ts";

const PUBLIC = { response: { game_count: 1, games: [{ appid: 620, name: "Portal 2", playtime_forever: 90 }] } };
// Réponse supposée pour une bibliothèque cachée : NON VÉRIFIÉE (aucune capture d'un autre compte).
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

test("capture réelle library_public.json", async () => {
  const body = JSON.parse(readFileSync(new URL("fixtures/real/library_public.json", import.meta.url), "utf8"));
  const games = await fetchLibrary(byKey({ s: body }), "s", "1");
  expect(games).toHaveLength(5);
  expect(games![0]).toEqual({ appid: 10, name: "Counter-Strike", playtimeMinutes: 15, recentMinutes: 0 });
});

test("nom ou temps de jeu absent : le jeu reste compté comme possédé", async () => {
  const games = await fetchLibrary(
    { getJson: async () => ({ response: { game_count: 2, games: [{ appid: 7 }, { appid: 620, name: "Portal 2", playtime_forever: 9, playtime_2weeks: 12 }] } }) },
    "k", "76500000000000001");
  expect(games).toEqual([
    { appid: 7, name: "", playtimeMinutes: 0, recentMinutes: 0 },
    { appid: 620, name: "Portal 2", playtimeMinutes: 9, recentMinutes: 12 },
  ]);
});

test("aucun temps de jeu dans toute la bibliothèque : format inconnu", async () => {
  const http = { getJson: async () => ({ response: { game_count: 1, games: [{ appid: 7, name: "A" }] } }) };
  await expect(fetchLibrary(http, "k", "76500000000000001")).rejects.toThrow("format inconnu");
});
