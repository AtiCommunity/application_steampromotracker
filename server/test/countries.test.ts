import { expect, test } from "vitest";
import { ALL_COUNTRIES, collectedCountries, collectOffsetMs, managedCountry } from "../src/catalog/constants.ts";
import { NO_GEO, openGeo } from "../src/geo/lookup.ts";

test("pays collectés : tous par défaut, ou la liste de COLLECT_COUNTRIES (codes inconnus ignorés)", () => {
  expect(collectedCountries(undefined)).toEqual(ALL_COUNTRIES);
  expect(collectedCountries("")).toEqual(ALL_COUNTRIES);
  expect(collectedCountries("us, fr ,XX")).toEqual(["FR", "US"]);
  expect(collectedCountries("XX")).toEqual(ALL_COUNTRIES);
});

test("pays géré d'un code ISO", () => {
  expect(managedCountry("gb")).toBe("GB");
  expect(managedCountry("DE")).toBeNull();
  expect(managedCountry(null)).toBeNull();
});

test("créneaux de collecte : étalés sur 24 h, le premier pays à 5 h, tous différents", () => {
  const offsets = ALL_COUNTRIES.map(collectOffsetMs);
  expect(offsets[0]).toBe(0);
  expect(new Set(offsets).size).toBe(ALL_COUNTRIES.length);
  expect(Math.max(...offsets)).toBeLessThan(86_400_000);
  expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
});

test("géolocalisation : sans fichier ou avec un fichier illisible, aucun pays et aucune erreur", async () => {
  expect(NO_GEO.country("8.8.8.8")).toBeNull();
  const lines: string[] = [];
  const geo = await openGeo("/inexistant/dbip.mmdb", (line) => lines.push(line));
  expect(geo.country("8.8.8.8")).toBeNull();
  expect(lines).toHaveLength(1);
  expect((await openGeo(null)).country("8.8.8.8")).toBeNull();
});
