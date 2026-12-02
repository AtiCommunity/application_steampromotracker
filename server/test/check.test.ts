import { expect, test } from "vitest";
import { runCheck, summarize } from "../scripts/check-steam.ts";
import { SteamUnavailable } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";
import type { Deal, GameInfo, LibraryResult } from "../src/steam/models.ts";

const deal = (appid: number, discountPct = 75): Deal => ({
  appid, name: `Jeu ${appid}`, discountPct, finalCents: 999, originalCents: 3999, formattedPrice: "9,99€", endsAt: null });
const info = (appid: number, isGame = true): GameInfo => ({
  appid, isGame, tagIds: [1], reviewPercent: 90, reviewCount: 10, imageUrl: "https://exemple.test/i.jpg" });
const owns1: LibraryResult = { games: [{ appid: 1, name: "A", playtimeMinutes: 1 }], source: "server", personalKeyInvalid: false };
const infos = new Map([[2, info(2)], [3, info(3, false)]]);
const deals = [deal(1), deal(2), deal(3)];

test("résumé", () => {
  expect(summarize(deals, owns1, infos, 50)).toEqual({
    deals: 3, belowThreshold: 0, ownedInDeals: 1, candidates: 1, withTags: 1, withReviews: 1, withImage: 1 });
});

test("bibliothèque inaccessible : aucun candidat", () => {
  expect(summarize(deals, { games: null, source: null, personalKeyInvalid: false }, infos, 50).candidates).toBe(0);
});

test("les promos sous le seuil sont comptées", () => {
  expect(summarize([deal(1, 60), deal(2, 70)], owns1, infos, 70).belowThreshold).toBe(1);
});

const ENV = { STEAM_SERVER_KEY: "FAKESERVERKEY", STEAM_TEST_ID: "76500000000000001" };
function steam(owned: Record<string, unknown>): JsonGetter {
  return { async getJson(url, params) {
    if (url.includes("GetOwnedGames")) return { response: owned };
    if (url.includes("GetItems")) {
      return { response: { store_items: JSON.parse(params.input_json!).ids.map(({ appid }: { appid: number }) =>
        ({ appid, success: 1, type: 0, tagids: [5], reviews: { summary_filtered: { review_count: 3, percent_positive: 80 } },
          assets: { asset_url_format: "a/${FILENAME}", header: "h.jpg" } })) } };
    }
    return { response: { metadata: { total_matching_records: 2 }, store_items: [1, 2].map((appid) => ({
      appid, name: `Jeu ${appid}`, success: 1, type: 0, best_purchase_option: { final_price_in_cents: "999",
        original_price_in_cents: "3999", discount_pct: 75, formatted_final_price: "9,99€" } })) } };
  } };
}
async function run(argv: string[], env: Record<string, string | undefined>, http: JsonGetter) {
  const lines: string[] = [];
  const code = await runCheck({ argv, env, http, log: (l) => lines.push(l) });
  return { code, text: lines.join("\n") };
}

test("rapport complet, sans clé ni SteamID affichés", async () => {
  const { code, text } = await run([], ENV, steam({ game_count: 1, games: [{ appid: 1, name: "A", playtime_forever: 4 }] }));
  expect(code).toBe(0);
  expect(text).toContain("candidates : 1");
  expect(text).toContain("Jeux possédés avec étiquettes : 1 sur 1");
  expect(text).toContain("9,99€");
  expect(text).toContain("https://shared.akamai.steamstatic.com/store_item_assets/a/h.jpg");
  expect(text).not.toContain("FAKESERVERKEY");
  expect(text).not.toContain(ENV.STEAM_TEST_ID);
});

test("bibliothèque inaccessible : c'est dit", async () => {
  expect((await run([], ENV, steam({}))).text).toContain("Bibliothèque inaccessible");
});

test.each([[["--min-discount", "40"]], [["--min-discount", "abc"]], [["--country", "france"]], [["--autre"]]])(
  "option invalide %j", async (argv) => {
    expect((await run(argv, ENV, steam({}))).code).toBe(2);
  });

test.each([{ STEAM_TEST_ID: ENV.STEAM_TEST_ID }, { ...ENV, STEAM_TEST_ID: "pseudo" }])(
  "saisie invalide : aucun appel", async (env) => {
    const http: JsonGetter = { getJson: () => { throw new Error("appel interdit"); } };
    expect((await run([], env, http)).code).toBe(2);
  });

test("panne de Steam : message et code 1", async () => {
  const { code, text } = await run([], ENV, { getJson: async () => { throw new SteamUnavailable("Steam indisponible"); } });
  expect([code, text.includes("Steam indisponible")]).toEqual([1, true]);
});

test("le rapport compte ce que le contrôle local a écarté", async () => {
  const offer = (discount_pct: number) => ({ final_price_in_cents: "999", original_price_in_cents: "3999",
    discount_pct, formatted_final_price: "9,99€" });
  const base = steam({});
  const http: JsonGetter = { async getJson(url, params) {
    if (url.includes("GetOwnedGames") || url.includes("GetItems")) return base.getJson(url, params);
    return { response: { metadata: { total_matching_records: 3 }, store_items: [
      { appid: 1, name: "A", success: 1, type: 0, best_purchase_option: offer(75) },
      { appid: 2, name: "B", success: 1, type: 0, best_purchase_option: offer(40) },
      { appid: 3, name: "C" },
    ] } };
  } };
  const { text } = await run([], ENV, http);
  expect(text).toContain("deals : 1");
  expect(text).toContain("belowThreshold : 1");
  expect(text).toContain("Articles écartés car illisibles : 1");
});
