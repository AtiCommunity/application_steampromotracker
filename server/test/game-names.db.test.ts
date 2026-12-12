import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { CatalogCollector } from "../src/collect/catalog-collector.ts";
import { loadGameNames, noteLanguage, refreshGameNames } from "../src/catalog/game-names.ts";
import { SteamBudgetExhausted } from "../src/steam/budget.ts";
import type { JsonGetter } from "../src/steam/http.ts";
import { ITEMS_URL } from "../src/steam/requests.ts";
import { testDb } from "./helpers/db.ts";
import { FakeSteamApi } from "./helpers/steam.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, tags, game_names, used_languages CASCADE"); });

const TUESDAY = new Date("2026-12-01T10:00:00Z");

/** Un Steam fictif des noms : « Jeu <appid> (<langue>) », avec le nombre d'appels et les langues demandées. */
function namesApi(options: { failAfter?: number } = {}) {
  const calls: { language: string; appids: number[] }[] = [];
  const http: JsonGetter = {
    async getJson(url, params) {
      expect(url).toBe(ITEMS_URL);
      if (options.failAfter !== undefined && calls.length >= options.failAfter) throw new SteamBudgetExhausted("plafond atteint");
      const input = JSON.parse(params["input_json"]!);
      const language = input.context.language as string;
      const appids = input.ids.map((i: { appid: number }) => i.appid as number);
      expect(input.data_request).toEqual({ include_basic_info: true });
      calls.push({ language, appids });
      return { response: { store_items: appids.map((appid: number) => ({ appid, success: 1, name: `Jeu ${appid} (${language})` })) } };
    },
  };
  return { http, calls };
}

async function withCatalog() {
  const collector = new CatalogCollector({ pool: db.pool, http: new FakeSteamApi([1, 2, 3]), serverKey: "SERVEUR", now: () => TUESDAY });
  await collector.ensure("FR");
}

test("lit les noms en français et en anglais, puis ne relit rien", async () => {
  await withCatalog();
  const { http, calls } = namesApi();
  await refreshGameNames(db.pool, http, "SERVEUR", TUESDAY);
  expect(calls.map((c) => c.language).sort()).toEqual(["english", "french"]);
  expect((await loadGameNames(db.pool, "en", [1, 2, 3])).get(2)).toBe("Jeu 2 (english)");
  await refreshGameNames(db.pool, http, "SERVEUR", TUESDAY);
  expect(calls).toHaveLength(2);
});

test("une langue vue (visiteur ou compte) a ses noms lus ; une langue jamais vue, non", async () => {
  await withCatalog();
  await noteLanguage(db.pool, "de", TUESDAY);
  await db.pool.query("INSERT INTO accounts (steamid, locale) VALUES ('76561190000000001', 'ja')");
  const { http, calls } = namesApi();
  await refreshGameNames(db.pool, http, "SERVEUR", TUESDAY);
  expect(calls.map((c) => c.language).sort()).toEqual(["english", "french", "german", "japanese"]);
  expect((await loadGameNames(db.pool, "de", [1])).get(1)).toBe("Jeu 1 (german)");
  expect((await loadGameNames(db.pool, "ko", [1])).size).toBe(0);
});

test("une langue pas vue depuis plus de 30 jours est laissée", async () => {
  await withCatalog();
  await db.pool.query("INSERT INTO used_languages (language, seen_at) VALUES ('german', $1)", [new Date(TUESDAY.getTime() - 31 * 86_400_000)]);
  const { http, calls } = namesApi();
  await refreshGameNames(db.pool, http, "SERVEUR", TUESDAY);
  expect(calls.map((c) => c.language)).not.toContain("german");
});

test("le budget épuisé arrête la lecture sans erreur ; les noms déjà lus restent", async () => {
  await withCatalog();
  const { http, calls } = namesApi({ failAfter: 1 });
  await expect(refreshGameNames(db.pool, http, "SERVEUR", TUESDAY)).resolves.toBe(2);
  expect(calls).toHaveLength(1);
  const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM game_names");
  expect(rows[0].n).toBe(3);
});

test("un plafond d'appels par passage étale le premier remplissage", async () => {
  await withCatalog();
  const { http, calls } = namesApi();
  await refreshGameNames(db.pool, http, "SERVEUR", TUESDAY, { maxCalls: 1 });
  expect(calls).toHaveLength(1);
  await refreshGameNames(db.pool, http, "SERVEUR", TUESDAY, { maxCalls: 1 });
  expect(calls).toHaveLength(2);
});
