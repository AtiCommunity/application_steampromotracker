import { expect, test } from "vitest";
import { CatalogCache } from "../src/collect/catalog-cache.ts";
import { DEALS_URL } from "../src/steam/requests.ts";
import { FakeSteamApi } from "./helpers/steam.ts";

function setup() {
  const api = new FakeSteamApi([1, 2]);
  const clock = { now: new Date("2026-12-01T10:00:00Z") };
  const cache = new CatalogCache(api, "SERVEUR", () => clock.now);
  const reads = () => api.calls.filter((c) => c.url === DEALS_URL).length;
  return { api, clock, cache, reads };
}

test("réutilisé jusqu'au 5 h suivant, par pays, appels simultanés partagés", async () => {
  const { cache, clock, reads } = setup();
  const [a, b] = await Promise.all([cache.get("FR"), cache.get("FR")]);
  expect([a.length, a === b, reads()]).toEqual([2, true, 1]);
  clock.now = new Date("2026-12-02T03:59:00Z");
  await cache.get("FR");
  expect(reads()).toBe(1);
  await cache.get("US");
  expect(reads()).toBe(2);
  clock.now = new Date("2026-12-02T04:00:00Z");
  await cache.get("FR");
  expect(reads()).toBe(3);
});

test("un échec n'est pas gardé", async () => {
  const { api, cache } = setup();
  api.fail("catalog");
  await expect(cache.get("FR")).rejects.toThrow("panne simulée");
  api.failure = null;
  expect(await cache.get("FR")).toHaveLength(2);
});
