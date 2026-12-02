import { expect, test } from "vitest";
import { SteamFormatError, SteamUnavailable } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";
import { WISHLIST_URL, wishlistParams } from "../src/steam/requests.ts";
import { fetchWishlist } from "../src/steam/wishlist.ts";

// Réponse SUPPOSÉE : le point d'accès n'a pas été vérifié sur un vrai compte (voir docs/essai-steam.md).
const getter = (body: Record<string, unknown>): JsonGetter => ({ getJson: async () => body });

test("réponse normale : les appid de la liste", async () => {
  const body = { response: { items: [{ appid: 620, priority: 1, date_added: 5 }, { appid: "10" }] } };
  expect(await fetchWishlist(getter(body), "k", "1")).toEqual([620, 10]);
});

test("liste vide : tableau vide", async () => {
  expect(await fetchWishlist(getter({ response: { items: [] } }), "k", "1")).toEqual([]);
});

test("réponse vide ou privée : null", async () => {
  expect(await fetchWishlist(getter({ response: {} }), "k", "1")).toBeNull();
});

test.each([{}, { response: [] }, { response: { items: "x" } }, { response: { items: [{ name: "sans appid" }] } }])(
  "forme inconnue %j", async (body) => {
    await expect(fetchWishlist(getter(body), "k", "1")).rejects.toBeInstanceOf(SteamFormatError);
  });

test("l'appel vise la bonne adresse avec la clé et le SteamID, et la panne remonte sans la clé", async () => {
  const seen: [string, Record<string, string>][] = [];
  await fetchWishlist({ getJson: async (u, p) => { seen.push([u, p]); return { response: {} }; } }, "SECRET", "7");
  expect(seen).toEqual([[WISHLIST_URL, wishlistParams("SECRET", "7")]]);
  const error = await fetchWishlist({ getJson: async () => { throw new SteamUnavailable("panne"); } }, "SECRET", "7")
    .catch((e: Error) => e);
  expect(String(error)).not.toContain("SECRET");
});
