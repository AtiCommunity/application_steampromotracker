import { expect, test } from "vitest";
import { loadWeek, loadWeeks } from "../src/data/load.ts";
import { createStore } from "../src/device/store.ts";
import { week, weeks } from "./helpers/data.ts";
import { expired, fail, fakeApi, offline, ok, type Answer } from "./helpers/fake-api.ts";
import { memoryStorage } from "./helpers/storage.ts";

const NOW = new Date("2026-12-01T10:00:00.000Z");
function setup(routes: Record<string, Answer>) {
  const store = createStore(memoryStorage());
  return { store, deps: { api: fakeApi(routes).api, store, now: () => NOW } };
}

test("une réponse reçue est enregistrée", async () => {
  const { deps, store } = setup({ "GET /api/weeks": ok(weeks()), "GET /api/weeks/2026-11-30": ok(week()) });
  expect(await loadWeeks(deps)).toEqual({ kind: "fresh", data: weeks() });
  expect(await loadWeek(deps, "2026-11-30")).toEqual({ kind: "fresh", data: week() });
  expect(store.weeks()?.savedAt).toBe(NOW.toISOString());
  expect(store.week("2026-11-30")?.data).toEqual(week());
});

test.each(["offline", "unreachable"] as const)("%s : ce que l'appareil a gardé, avec sa date", async (error) => {
  const { deps, store } = setup({ "GET /api/weeks": fail(error, 0), "GET /api/weeks/2026-11-30": fail(error, 0) });
  store.saveWeeks(weeks(), "2026-11-30T00:00:00.000Z");
  expect(await loadWeeks(deps)).toEqual({ kind: "saved", data: weeks(), savedAt: "2026-11-30T00:00:00.000Z" });
  expect(await loadWeek(deps, "2026-11-30")).toEqual({ kind: "missing", error });
});

test("session expirée : l'appareil est vidé", async () => {
  const { deps, store } = setup({ "GET /api/weeks": expired });
  store.saveWeeks(weeks(), NOW.toISOString());
  expect(await loadWeeks(deps)).toEqual({ kind: "expired" });
  expect(store.weeks()).toBeNull();
});

test("autre erreur : signalée, sans servir de vieilles données", async () => {
  const { deps, store } = setup({ "GET /api/weeks": [fail("internal", 500)], "GET /api/weeks/2026-11-30": offline });
  store.saveWeeks(weeks(), NOW.toISOString());
  expect(await loadWeeks(deps)).toEqual({ kind: "missing", error: "internal" });
});
