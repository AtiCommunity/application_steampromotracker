import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { collectOffsetMs } from "../src/catalog/constants.ts";
import { dueAccounts, Scheduler } from "../src/collect/scheduler.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

const at = (iso: string) => new Date(iso);
const account = async (steamid: string) =>
  (await db.pool.query("INSERT INTO accounts (steamid) VALUES ($1) RETURNING id", [steamid])).rows[0].id as number;
const success = (id: number, when: Date) => db.pool.query(
  `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
   VALUES ($1, $2, '2026-11-30', 'FR', $2, false, true)`, [id, when]);
const failure = (id: number, when: Date) => db.pool.query(
  "INSERT INTO collection_failures (account_id, failed_at, reason) VALUES ($1, $2, 'internal')", [id, when]);

function setup(now = at("2026-12-01T10:00:00Z"), work: (id: number) => Promise<void> = async () => {},
  catalogs?: () => Promise<void>) {
  const clock = { now };
  const runs: number[] = [];
  const logs: string[] = [];
  let running = 0;
  let most = 0;
  const scheduler = new Scheduler({
    pool: db.pool, now: () => clock.now, log: (line) => logs.push(line),
    ...(catalogs ? { catalogs } : {}),
    collect: async (id) => {
      runs.push(id);
      most = Math.max(most, ++running);
      try {
        await new Promise((resolve) => setTimeout(resolve, 5));
        await work(id);
        await success(id, clock.now);
      } finally { running--; }
    },
  });
  return { scheduler, clock, runs, logs, most: () => most };
}

test("nouveau compte dû aussitôt ; collecté, plus dû avant le lendemain 5 h", async () => {
  const id = await account("1");
  const { scheduler, clock, runs } = setup();
  expect(await dueAccounts(db.pool, clock.now)).toEqual([id]);
  await scheduler.tick();
  clock.now = at("2026-12-02T03:59:00Z");
  await scheduler.tick();
  expect(runs).toEqual([id]);
  clock.now = at("2026-12-02T04:00:00Z");
  await scheduler.tick();
  expect(runs).toEqual([id, id]);
});

test("serveur éteint trois jours : un seul rattrapage par compte ; redémarrage : rien", async () => {
  const ids = [await account("1"), await account("2")];
  for (const id of ids) await success(id, at("2026-11-27T05:00:00Z"));
  const first = setup();
  await first.scheduler.tick();
  await first.scheduler.tick();
  expect(first.runs).toEqual(ids);
  const restarted = setup(at("2026-12-01T11:00:00Z"));
  await restarted.scheduler.tick();
  expect(restarted.runs).toEqual([]);
});

test("après un échec : pas avant une heure", async () => {
  const id = await account("1");
  await failure(id, at("2026-12-01T09:30:00Z"));
  expect(await dueAccounts(db.pool, at("2026-12-01T10:29:00Z"))).toEqual([]);
  expect(await dueAccounts(db.pool, at("2026-12-01T10:31:00Z"))).toEqual([id]);
});

test("une demande immédiate n'attend pas l'heure après un échec, mais ne refait pas une liste du jour", async () => {
  const [failed, done] = [await account("1"), await account("2")];
  await failure(failed, at("2026-12-01T09:59:00Z"));
  await success(done, at("2026-12-01T09:00:00Z"));
  const { scheduler, runs } = setup();
  scheduler.collectSoon(failed);
  scheduler.collectSoon(done);
  await scheduler.stop({ drain: true });
  expect(runs).toEqual([failed]);
});

test("compte désactivé : jamais", async () => {
  const id = await account("1");
  await db.pool.query("UPDATE accounts SET disabled_at = now()");
  const { scheduler, runs } = setup();
  scheduler.collectSoon(id);
  await scheduler.tick();
  expect(runs).toEqual([]);
});

test("demandes simultanées : une collecte à la fois, jamais deux fois le même compte", async () => {
  const ids = [await account("1"), await account("2")];
  const { scheduler, runs, most } = setup();
  const both = Promise.all([scheduler.tick(), scheduler.tick()]);
  scheduler.collectSoon(ids[0]!);
  scheduler.collectSoon(ids[0]!);
  await both;
  await scheduler.tick();
  expect([runs.toSorted(), most()]).toEqual([ids, 1]);
});

test("une exception n'arrête rien ; seul le nom de l'erreur est journalisé", async () => {
  const ids = [await account("1"), await account("2")];
  const { scheduler, runs, logs } = setup(undefined, async (id) => {
    if (id === ids[0]) throw new RangeError("détail confidentiel");
  });
  await scheduler.tick();
  expect(runs).toEqual(ids);
  expect(logs.join("")).toContain("RangeError");
  expect(logs.join("")).not.toContain("confidentiel");
});

test("base injoignable : le planificateur survit", async () => {
  const logs: string[] = [];
  const broken = { query: async () => { throw new TypeError("détail confidentiel"); } };
  const scheduler = new Scheduler({
    pool: broken as never, collect: async () => {}, now: () => new Date(), log: (l) => logs.push(l) });
  await scheduler.tick();
  scheduler.collectSoon(1);
  await scheduler.stop({ drain: true });
  expect(logs).toHaveLength(2);
  expect(logs.join("")).not.toContain("confidentiel");
});

test("stop attend la collecte en cours et n'en commence pas d'autre", async () => {
  await account("1");
  await account("2");
  let finished = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const { scheduler, runs } = setup(undefined, async () => { await gate; finished = true; });
  scheduler.start(5);
  await vi.waitFor(() => expect(runs).toHaveLength(1));
  const stopped = scheduler.stop();
  setTimeout(release, 20);
  await stopped;
  expect([finished, runs.length]).toEqual([true, 1]);
});

test("le catalogue est préparé à chaque passage, avant le classement des comptes", async () => {
  const id = await account("1");
  const order: string[] = [];
  const { scheduler } = setup(at("2026-12-01T10:00:00Z"), async () => { order.push("compte"); },
    async () => { order.push("catalogue"); });
  await scheduler.tick();
  await scheduler.tick();
  expect(order).toEqual(["catalogue", "compte", "catalogue"]);
  expect(id).toBeGreaterThan(0);
});

test("une panne du catalogue est journalisée et n'empêche pas les comptes dus d'être classés", async () => {
  const id = await account("1");
  const { scheduler, runs, logs } = setup(at("2026-12-01T10:00:00Z"), async () => {},
    async () => { throw new TypeError("panne"); });
  await scheduler.tick();
  expect(runs).toEqual([id]);
  expect(logs.join("\n")).toContain("catalogue");
  expect(logs.join("\n")).toContain("TypeError");
});

test("onCollected reçoit l'id après une collecte réussie et pas après un échec constaté", async () => {
  const id = await account("1"); const other = await account("2");
  const got: number[] = [];
  const scheduler = new Scheduler({
    pool: db.pool, now: () => at("2026-12-01T10:00:00Z"), log: () => {},
    onCollected: (n) => got.push(n),
    collect: async (n) => { await success(n, at("2026-12-01T10:00:00Z")); return n === other ? { status: "failed" } : { status: "ok" }; },
  });
  scheduler.collectSoon(id); await scheduler.stop({ drain: true });
  const again = new Scheduler({
    pool: db.pool, now: () => at("2026-12-01T10:00:00Z"), log: () => {},
    onCollected: (n) => got.push(n),
    collect: async (n) => { await success(n, at("2026-12-01T10:00:00Z")); return { status: "failed" }; },
  });
  again.collectSoon(other); await again.stop({ drain: true });
  expect(got).toEqual([id]);
});

test("chaque pays a son créneau : un compte US est dû après les comptes FR", async () => {
  const offsetMin = collectOffsetMs("US") / 60_000;
  const slot = new Date(Date.parse("2026-12-02T04:00:00Z") + offsetMin * 60_000);
  const fr = await account("1");
  const us = (await db.pool.query("INSERT INTO accounts (steamid, country) VALUES ('2', 'US') RETURNING id")).rows[0].id as number;
  await success(fr, at("2026-12-01T05:00:00Z"));
  await success(us, at("2026-12-01T05:50:00Z")); // après le créneau US de la veille
  expect(await dueAccounts(db.pool, at("2026-12-02T03:59:00Z"))).toEqual([]);
  expect(await dueAccounts(db.pool, at("2026-12-02T04:00:00Z"))).toEqual([fr]);
  expect(await dueAccounts(db.pool, new Date(slot.getTime() - 60_000))).toEqual([fr]);
  expect(await dueAccounts(db.pool, slot)).toEqual([fr, us]);
});
