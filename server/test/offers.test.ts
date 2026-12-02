import { expect, test } from "vitest";
import { fetchOfferStatuses, offerStatus } from "../src/steam/offers.ts";
import { SteamFormatError } from "../src/steam/errors.ts";

const price = (discount_pct?: number, extra: Record<string, unknown> = {}) =>
  ({ final_price_in_cents: "999", included_game_count: 1, discount_pct, ...extra });
const item = (best: unknown, options: unknown[] = []) => ({ appid: 1, success: 1, best_purchase_option: best, purchase_options: options });

test.each([
  ["remise 60", item(price(60)), "discounted"],
  ["remise 20", item(price(20)), "discounted"],
  ["sans remise", item(price()), "ended"],
  ["remise 0", item(price(0)), "ended"],
  ["sans offre", { appid: 1, success: 1 }, "unknown"],
  ["échec Steam", { ...item(price()), success: 15 }, "unknown"],
  ["prix illisible", item({ discount_pct: 0 }), "unknown"],
  ["lot, jeu seul sans remise", item(price(50, { bundleid: 2 }), [price(undefined, { packageid: 3 })]), "ended"],
  ["lot, jeu seul remisé", item(price(50, { bundleid: 2 }), [price(70, { packageid: 3 })]), "discounted"],
  ["lot sans jeu seul", item(price(50, { bundleid: 2 }), [price(50, { bundleid: 2 })]), "unknown"],
  ["article illisible", null, "unknown"],
] as const)("état de l'offre : %s", (_name, value, expected) => {
  expect(offerStatus(value)).toBe(expected);
});

test("états lus par lots ; un jeu absent de la réponse reste hors de la table", async () => {
  const sizes: number[] = [];
  const statuses = await fetchOfferStatuses({ async getJson(_url, params) {
    const ids = JSON.parse(params.input_json!).ids as { appid: number }[];
    sizes.push(ids.length);
    return { response: { store_items: ids.filter((i) => i.appid !== 3).map((i) => ({ ...item(price()), appid: i.appid })) } };
  } }, "k", [1, 2, 3, 2], { country: "FR", language: "french", batchSize: 2 });
  expect([sizes, [...statuses]]).toEqual([[2, 1], [[1, "ended"], [2, "ended"]]]);
});

test("réponse au format inconnu : erreur", async () => {
  await expect(fetchOfferStatuses({ getJson: async () => ({}) }, "k", [1], { country: "FR", language: "french" }))
    .rejects.toBeInstanceOf(SteamFormatError);
});
