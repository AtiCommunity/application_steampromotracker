import { expect, test } from "vitest";
import { createStore } from "../src/device/store.ts";
import { profile, week, weeks } from "./helpers/data.ts";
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
