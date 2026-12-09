import { expect, test, vi } from "vitest";
import { SessionWatch } from "../src/events/session-watch.ts";

function setup(alive = true) {
  let now = new Date("2026-12-09T10:00:00Z");
  const query = vi.fn(async () => ({ rows: alive ? [{ ok: 1 }] : [] }));
  const watch = new SessionWatch({ pool: { query } as never, now: () => now, ttlMs: 10_000 });
  return { watch, query, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

test("plusieurs flux d'une même session partagent une seule vérification", async () => {
  const { watch, query } = setup();
  const answers = await Promise.all([watch.alive("a"), watch.alive("a"), watch.alive("a")]);
  expect(answers).toEqual([true, true, true]);
  expect(query).toHaveBeenCalledTimes(1);
});

test("la vérification est refaite une fois la durée passée, et par session", async () => {
  const { watch, query, advance } = setup();
  await watch.alive("a"); await watch.alive("b");
  expect(query).toHaveBeenCalledTimes(2);
  advance(11_000);
  await watch.alive("a");
  expect(query).toHaveBeenCalledTimes(3);
});

test("une session disparue répond non", async () => {
  expect(await setup(false).watch.alive("a")).toBe(false);
});

test("une erreur n'est pas mémorisée et se propage", async () => {
  const { watch, query } = setup();
  query.mockRejectedValueOnce(new Error("coupé"));
  await expect(watch.alive("a")).rejects.toThrow();
  expect(await watch.alive("a")).toBe(true);
});

test("les anciennes entrées sont oubliées : la mémoire reste bornée", async () => {
  const { watch, advance } = setup();
  for (let i = 0; i < 50; i++) await watch.alive(`s${i}`);
  advance(30_000);
  await watch.alive("neuve");
  expect(watch.size).toBe(1);
});
