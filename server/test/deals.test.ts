import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { fetchCatalog, fetchDeals, parseDeal } from "../src/steam/deals.ts";
import { SteamFormatError } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";

const item = (appid: number, pct = 75) => ({ appid, name: `Jeu ${appid}`, success: 1, type: 0, best_purchase_option: {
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

test.each([[undefined], [[]]])("une page vide avant la fin est une erreur (%j)", async (empty) => {
  const first = Array.from({ length: 500 }, (_, i) => item(i + 1));
  let calls = 0;
  const http: JsonGetter = { getJson: async () => ({ response: {
    metadata: { total_matching_records: 1000 }, store_items: calls++ === 0 ? first : empty } }) };
  await expect(fetchDeals(http, "k")).rejects.toThrow("liste de promos tronquée");
});

test("un total qui baisse un peu pendant la lecture est admis", async () => {
  const first = Array.from({ length: 990 }, (_, i) => item(i + 1));
  expect(await fetchDeals(pages(1000, first, []), "k")).toHaveLength(990);
});

test("au-delà du plafond de sécurité : erreur, pas de liste coupée", async () => {
  await expect(fetchDeals(pages(101, [item(1)]), "k", { maxItems: 100 })).rejects.toBeInstanceOf(SteamFormatError);
});

test("le catalogue porte la promo et les détails", async () => {
  const body = JSON.parse(readFileSync(new URL("fixtures/real/deals_FR.json", import.meta.url), "utf8"));
  body.response.metadata.total_matching_records = 50;
  const catalog = await fetchCatalog({ getJson: async () => body }, "k");
  expect(catalog).toHaveLength(50);
  expect(catalog.every((e) => e.info.appid === e.deal.appid && e.info.isGame
    && e.info.tagIds.length > 0 && e.info.imageUrl !== null)).toBe(true);
});

test("un article sans détails lisibles est écarté et compté", async () => {
  const seen: string[] = [];
  const catalog = await fetchCatalog(pages(2, [{ ...item(1), success: 15 }, item(2)]), "k",
    { onDiscard: (reason) => seen.push(reason) });
  expect([catalog.map((e) => e.deal.appid), seen]).toEqual([[2], ["unreadable"]]);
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

// Offres observées dans les captures : la « meilleure » peut être un lot de plusieurs jeux.
const offer = (extra: Record<string, unknown>, pct: number | undefined, cents: number, included = 1) => ({
  final_price_in_cents: String(cents), original_price_in_cents: "1499", discount_pct: pct,
  formatted_final_price: `${cents}`, included_game_count: included, ...extra });
const bundled = (options: unknown[]) => ({ appid: 7, name: "Jeu en lot", success: 1, type: 0,
  best_purchase_option: offer({ bundleid: 1 }, 61, 411, 2), purchase_options: options });

test("meilleure offre en lot : on retient le jeu seul le moins cher", () => {
  const deal = parseDeal(bundled([
    offer({ bundleid: 1 }, 61, 411, 2),
    offer({ packageid: 2 }, 66, 781),
    offer({ packageid: 3 }, 70, 449),
    offer({ packageid: 4 }, 90, 100, 2),
    offer({ packageid: 5 }, undefined, 0),
  ]))!;
  expect([deal.finalCents, deal.discountPct, deal.formattedPrice]).toEqual([449, 70, "449"]);
});

test("meilleure offre en lot sans offre du jeu seul : article écarté", () => {
  expect(parseDeal(bundled([offer({ bundleid: 1 }, 61, 411, 2), offer({ packageid: 4 }, 90, 100, 2)]))).toBeNull();
});

test("capture réelle : à 70 %, le jeu du lot est lu à son prix seul et tout respecte le seuil", async () => {
  const body = JSON.parse(readFileSync(new URL("fixtures/real/deals_FR_70.json", import.meta.url), "utf8"));
  const deals = body.response.store_items.map((i: unknown) => parseDeal(i)!);
  expect(deals.every((d: { discountPct: number }) => d.discountPct >= 70)).toBe(true);
  const battle = deals.find((d: { appid: number }) => d.appid === 238460);
  expect([battle.finalCents, battle.discountPct, battle.formattedPrice]).toEqual([449, 70, "4,49€"]);
});

test.each([["deals_FR.json", "€"], ["deals_US.json", "$"]])("capture réelle %s : devise %s", (name, symbol) => {
  const body = JSON.parse(readFileSync(new URL(`fixtures/real/${name}`, import.meta.url), "utf8"));
  expect(body.response.store_items.every((i: unknown) => parseDeal(i)!.formattedPrice.includes(symbol))).toBe(true);
});

test("si Steam rend des pages plus courtes que demandé, rien n'est sauté", async () => {
  const starts: number[] = [];
  const all = [1, 2, 3, 4, 5].map((id) => item(id));
  const http: JsonGetter = { async getJson(_url, params) {
    const { start } = JSON.parse(params.input_json!).query;
    starts.push(start);
    return { response: { metadata: { total_matching_records: 5 }, store_items: all.slice(start, start + 2) } };
  } };
  expect(await ids(fetchDeals(http, "k", { pageSize: 500 }))).toEqual([1, 2, 3, 4, 5]);
  expect(starts).toEqual([0, 2, 4]);
});

test("la requête porte le pays, la langue et le seuil", async () => {
  let sent: any, url = "";
  const http: JsonGetter = { async getJson(u, params) {
    url = u; sent = JSON.parse(params.input_json!);
    return { response: { metadata: { total_matching_records: 0 } } };
  } };
  await fetchDeals(http, "k", { country: "US", language: "english", minDiscount: 80 });
  expect(url).toBe("https://api.steampowered.com/IStoreQueryService/Query/v1/");
  expect(sent.context).toEqual({ language: "english", country_code: "US" });
  expect(sent.query.filters.price_filters.min_discount_percent).toBe(80);
});
