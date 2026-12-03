import { expect, test } from "vitest";
import { createStore, withPage } from "../src/device/store.ts";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { keysOf, memoryStorage } from "./helpers/storage.ts";

const AT = "2026-12-01T10:00:00.000Z";

test("ce qui est enregistré se relit avec sa date", () => {
  const store = createStore(memoryStorage());
  store.saveProfile(profile());
  store.saveWeeks(weeks(), AT);
  store.saveWeek(week(), AT);
  expect(store.profile()).toEqual(profile());
  expect(store.weeks()).toEqual({ data: weeks(), savedAt: AT });
  expect(store.week("2026-11-30")).toEqual({ data: week(), savedAt: AT });
  expect(store.week("2026-11-23")).toBeNull();
});

test("un autre compte n'hérite de rien", () => {
  const store = createStore(memoryStorage());
  store.saveProfile(profile({ steamid: "A" }));
  store.saveWeeks(weeks(), AT);
  store.saveWeek(week(), AT);
  store.saveProfile(profile({ steamid: "B" }));
  expect(store.profile()?.steamid).toBe("B");
  expect(store.weeks()).toBeNull();
  expect(store.week("2026-11-30")).toBeNull();
});

test("le même compte garde ses données", () => {
  const store = createStore(memoryStorage());
  store.saveProfile(profile());
  store.saveWeeks(weeks(), AT);
  store.saveProfile(profile({ locale: "en" }));
  expect(store.weeks()).not.toBeNull();
});

test("effacer ne laisse aucune clé « soldes: » sauf la déconnexion en attente", () => {
  const storage = memoryStorage({ autre: "x" });
  const store = createStore(storage);
  store.saveProfile(profile());
  store.saveWeeks(weeks(), AT);
  store.saveWeek(week(), AT);
  store.setLogoutPending(true);
  store.wipe();
  expect(keysOf(storage)).toEqual(["autre", "soldes:deconnexion"]);
  expect(store.logoutPending()).toBe(true);
  store.setLogoutPending(false);
  expect(keysOf(storage)).toEqual(["autre"]);
  expect(store.logoutPending()).toBe(false);
});

test("au-delà de 12 semaines, la plus ancienne enregistrée disparaît", () => {
  const store = createStore(memoryStorage());
  const days = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2026, 7, 3 + 7 * i)).toISOString().slice(0, 10));
  for (const day of days) store.saveWeek(week(day), AT);
  expect(days.filter((day) => store.week(day) === null)).toEqual([days[0]]);
  // Réenregistrer une semaine la rend récente.
  store.saveWeek(week(days[1]!), AT);
  store.saveWeek(week("2027-01-04"), AT);
  expect(store.week(days[1]!)).not.toBeNull();
  expect(store.week(days[2]!)).toBeNull();
});

const shown = (count: number) => Array.from({ length: count }, (_, i) => game({ appid: i + 1 }));
const kept = (games = shown(3), total = games.length) => ({ minDiscount: 50, total, pages: [{ page: 1, games }] });

test("une liste se relit avec sa date, par semaine et par catégorie", () => {
  const store = createStore(memoryStorage());
  store.saveList("2026-11-30", "forYou", kept(), AT);
  expect(store.list("2026-11-30", "forYou")).toEqual({ data: kept(), savedAt: AT });
  expect(store.list("2026-11-30", "topRated")).toBeNull();
  expect(store.list("2026-11-23", "forYou")).toBeNull();
});

test("une liste garde au plus 10 pages, les plus récemment lues, le total restant celui du serveur", () => {
  const store = createStore(memoryStorage());
  const pages = Array.from({ length: 12 }, (_, i) => ({ page: i + 1, games: shown(2) }));
  store.saveList("2026-11-30", "all", { minDiscount: 50, total: 4000, pages }, AT);
  const saved = store.list("2026-11-30", "all")!;
  expect(saved.data.pages.map((p) => p.page)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(saved.data.total).toBe(4000);
});

test("une page lue s'ajoute à la liste gardée, la relire la remplace, et une autre remise repart de zéro", () => {
  const first = withPage(null, 50, 120, { page: 1, games: shown(2) });
  const both = withPage(first, 50, 120, { page: 2, games: shown(3) });
  expect(both.pages.map((p) => p.page)).toEqual([1, 2]);
  expect(withPage(both, 50, 120, { page: 1, games: shown(1) }).pages.map((p) => [p.page, p.games.length])).toEqual([[2, 3], [1, 1]]);
  expect(withPage(both, 80, 40, { page: 1, games: shown(1) })).toEqual({ minDiscount: 80, total: 40, pages: [{ page: 1, games: shown(1) }] });
});

test("au-delà de 6 listes, la plus anciennement enregistrée disparaît ; réenregistrer la rend récente", () => {
  const store = createStore(memoryStorage());
  const categories = ["forYou", "topRated", "discounts", "news", "gifts", "all"] as const;
  for (const category of categories) store.saveList("2026-11-30", category, kept(), AT);
  store.saveList("2026-11-30", "forYou", kept(), AT);
  store.saveList("2026-11-23", "all", kept(), AT);
  expect(store.list("2026-11-30", "forYou")).not.toBeNull();
  expect(store.list("2026-11-30", "topRated")).toBeNull();
  expect(store.list("2026-11-23", "all")).not.toBeNull();
});

test("stockage plein : les listes les plus anciennes cèdent la place, jusqu'à ce que la nouvelle tienne", () => {
  const map = memoryStorage();
  let room = 3;
  const limited: Storage = { ...map, setItem(key, value) {
    if (key.startsWith("soldes:liste:") && Array.from({ length: map.length }, (_, i) => map.key(i)!)
      .filter((k) => k.startsWith("soldes:liste:") && k !== key).length >= room) {
      throw new DOMException("plein", "QuotaExceededError");
    }
    map.setItem(key, value);
  }, getItem: (key) => map.getItem(key), removeItem: (key) => map.removeItem(key), key: (i) => map.key(i), get length() { return map.length; } };
  const store = createStore(limited);
  for (const category of ["forYou", "topRated", "discounts"] as const) store.saveList("2026-11-30", category, kept(), AT);
  room = 2;
  store.saveList("2026-11-30", "news", kept(), AT);
  expect(store.list("2026-11-30", "news")).not.toBeNull();
  expect(["forYou", "topRated", "discounts"].map((c) => store.list("2026-11-30", c as "forYou") === null)).toEqual([true, true, false]);
});

test("stockage qui refuse tout : la liste n'est pas gardée, rien ne casse", () => {
  const full: Storage = { ...memoryStorage(), setItem: () => { throw new DOMException("plein", "QuotaExceededError"); } };
  const store = createStore(full);
  expect(() => store.saveList("2026-11-30", "all", kept(), AT)).not.toThrow();
  expect(store.list("2026-11-30", "all")).toBeNull();
});

test("effacer l'appareil efface aussi les listes ; un autre compte n'en hérite pas", () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.saveProfile(profile({ steamid: "A" }));
  store.saveList("2026-11-30", "all", kept(), AT);
  store.saveProfile(profile({ steamid: "B" }));
  expect(store.list("2026-11-30", "all")).toBeNull();
  expect(keysOf(storage)).toEqual(["soldes:profil"]);
});

test("stockage absent, plein, illisible ou qui lève : rien ne casse", () => {
  const full: Storage = { ...memoryStorage(), setItem: () => { throw new DOMException("plein", "QuotaExceededError"); } };
  const broken = new Proxy({} as Storage, { get: () => () => { throw new Error("interdit"); } });
  const garbled = memoryStorage({ "soldes:profil": "{", "soldes:semaines": "null" });
  for (const storage of [null, full, broken, garbled]) {
    const store = createStore(storage);
    expect(() => {
      store.saveProfile(profile());
      store.saveWeeks(weeks(), AT);
      store.saveWeek(week(), AT);
      store.setLogoutPending(true);
      store.wipe();
    }).not.toThrow();
  }
  expect(createStore(garbled).profile()).toBeNull();
  expect(createStore(garbled).weeks()).toBeNull();
});

test("stockage plein : la déconnexion en attente reste connue tant que la page est ouverte", () => {
  const full: Storage = { ...memoryStorage(), setItem: () => { throw new DOMException("plein", "QuotaExceededError"); } };
  const store = createStore(full);
  store.setLogoutPending(true);
  expect(store.logoutPending()).toBe(true);
});

test("choix des notifications : gardé, effacé avec l'appareil, valeur inconnue ignorée", () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  expect(store.pushChoice()).toBeNull();
  store.setPushChoice("off");
  expect(store.pushChoice()).toBe("off");
  storage.setItem("soldes:notifications", JSON.stringify("autre"));
  expect(store.pushChoice()).toBeNull();
  store.setPushChoice("later");
  store.setPushChoice(null);
  expect(store.pushChoice()).toBeNull();
});
