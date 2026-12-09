import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Rescorer } from "../src/collect/rescorer.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup(run: (id: number) => Promise<boolean> = async () => true) {
  const calls: number[] = [];
  const done: number[] = [];
  const logs: string[] = [];
  const rescorer = new Rescorer({ run: (id) => { calls.push(id); return run(id); }, delayMs: 3000, onDone: (id) => done.push(id), log: (l) => logs.push(l) });
  return { rescorer, calls, done, logs };
}

test("des gestes rapprochés ne lancent qu'un calcul, 3 s après le dernier", async () => {
  const { rescorer, calls, done } = setup();
  rescorer.request(1);
  await vi.advanceTimersByTimeAsync(2000);
  rescorer.request(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(1100);
  expect(calls).toEqual([1]);
  expect(done).toEqual([1]);
});

test("un geste pendant un calcul en prépare un seul autre, jamais deux en même temps pour un compte", async () => {
  let release!: () => void;
  let running = 0; let peak = 0;
  const { rescorer, calls } = setup(() => new Promise<boolean>((resolve) => {
    running++; peak = Math.max(peak, running);
    release = () => { running--; resolve(true); };
  }));
  rescorer.request(1);
  await vi.advanceTimersByTimeAsync(3100);
  rescorer.request(1); rescorer.request(1);
  await vi.advanceTimersByTimeAsync(3100);
  expect(calls).toEqual([1]);
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(calls).toEqual([1, 1]);
  release();
  await vi.advanceTimersByTimeAsync(10);
  expect(peak).toBe(1);
  expect(calls).toHaveLength(2);
});

test("deux comptes sont indépendants ; un calcul sans changement n'annonce rien ; un échec est journalisé", async () => {
  const { rescorer, done, logs } = setup(async (id) => { if (id === 3) throw new TypeError("x"); return id === 2; });
  rescorer.request(1); rescorer.request(2); rescorer.request(3);
  await vi.advanceTimersByTimeAsync(3100);
  expect(done).toEqual([2]);
  expect(logs).toEqual(["recalcul « Pour vous » du compte 3 en échec (TypeError)"]);
});

test("à l'arrêt, les calculs en attente sont abandonnés", async () => {
  const { rescorer, calls } = setup();
  rescorer.request(1);
  await rescorer.stop();
  await vi.advanceTimersByTimeAsync(5000);
  expect(calls).toEqual([]);
});
