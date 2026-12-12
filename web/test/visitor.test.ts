import { expect, test } from "vitest";
import { createStore } from "../src/device/store.ts";
import { createVisitorPrefs } from "../src/device/visitor.ts";
import { memoryStorage } from "./helpers/storage.ts";

const DAY = 86_400_000;
const at = (ms: number) => () => new Date(ms);

test("sans réglage, le pays et la langue viennent de la langue du navigateur", () => {
  const prefs = createVisitorPrefs(memoryStorage(), at(0));
  expect(prefs.read("fr-FR")).toEqual({ country: "FR", locale: "fr" });
  expect(prefs.read("fr-CA")).toEqual({ country: "FR", locale: "fr" });
  expect(prefs.read("en-GB")).toEqual({ country: "US", locale: "en" });
  expect(prefs.read("de-DE")).toEqual({ country: "US", locale: "de" });
  expect(prefs.read("pt-BR,en")).toEqual({ country: "US", locale: "pt-BR" });
  expect(prefs.read("xx-YY")).toEqual({ country: "US", locale: "en" });
});

test("les réglages enregistrés priment sur le navigateur", () => {
  const storage = memoryStorage();
  createVisitorPrefs(storage, at(0)).save({ country: "GB", locale: "en" });
  expect(createVisitorPrefs(storage, at(0)).read("fr-FR")).toEqual({ country: "GB", locale: "en" });
});

test("un réglage abîmé est ignoré", () => {
  const storage = memoryStorage();
  storage.setItem("visiteur:reglages", '{"country":"ZZ","locale":"de"}');
  expect(createVisitorPrefs(storage, at(0)).read("fr-FR")).toEqual({ country: "FR", locale: "fr" });
  storage.setItem("visiteur:reglages", "pas du json");
  expect(createVisitorPrefs(storage, at(0)).read("en-US")).toEqual({ country: "US", locale: "en" });
});

test("le bandeau fermé reste fermé 7 jours, puis revient", () => {
  const storage = memoryStorage();
  expect(createVisitorPrefs(storage, at(0)).bannerClosed()).toBe(false);
  createVisitorPrefs(storage, at(0)).closeBanner();
  expect(createVisitorPrefs(storage, at(6 * DAY)).bannerClosed()).toBe(true);
  expect(createVisitorPrefs(storage, at(7 * DAY + 1)).bannerClosed()).toBe(false);
  createVisitorPrefs(storage, at(0)).closeBanner();
  createVisitorPrefs(storage, at(DAY)).openBanner();
  expect(createVisitorPrefs(storage, at(DAY)).bannerClosed()).toBe(false);
});

test("sans stockage, ou avec un stockage qui refuse, rien ne lève", () => {
  const none = createVisitorPrefs(null, at(0));
  none.save({ country: "FR", locale: "fr" });
  none.closeBanner();
  expect(none.read("fr")).toEqual({ country: "FR", locale: "fr" });
  const broken = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } } as unknown as Storage;
  const prefs = createVisitorPrefs(broken, at(0));
  expect(() => { prefs.save({ country: "FR", locale: "fr" }); prefs.closeBanner(); }).not.toThrow();
  expect(prefs.bannerClosed()).toBe(true);
});

test("l'effacement de l'appareil à chaque démarrage ne touche pas aux réglages du visiteur", () => {
  const storage = memoryStorage();
  createVisitorPrefs(storage, at(0)).save({ country: "GB", locale: "en" });
  createVisitorPrefs(storage, at(0)).closeBanner();
  createStore(storage).wipe();
  const prefs = createVisitorPrefs(storage, at(DAY));
  expect(prefs.read("fr")).toEqual({ country: "GB", locale: "en" });
  expect(prefs.bannerClosed()).toBe(true);
});

test("hasSaved : faux sans réglage ou avec un réglage abîmé, vrai après un choix", () => {
  const storage = memoryStorage();
  expect(createVisitorPrefs(storage, at(0)).hasSaved()).toBe(false);
  storage.setItem("visiteur:reglages", '{"country":"ZZ","locale":"de"}');
  expect(createVisitorPrefs(storage, at(0)).hasSaved()).toBe(false);
  createVisitorPrefs(storage, at(0)).save({ country: "JP", locale: "en" });
  expect(createVisitorPrefs(storage, at(0)).hasSaved()).toBe(true);
});
