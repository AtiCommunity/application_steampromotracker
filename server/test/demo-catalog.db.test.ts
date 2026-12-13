import { afterAll, beforeAll, expect, test } from "vitest";
import type pg from "pg";
import { LOCALES } from "../src/locales.ts";
import { ALL_COUNTRIES, COUNTRIES } from "../src/catalog/constants.ts";
import { classifyAccount } from "../src/collect/classify.ts";
import { DemoAccountSource } from "../src/demo/account.ts";
import { DemoCatalog } from "../src/demo/catalog.ts";
import { DEMO_GAME_COUNT, DEMO_PAST_WEEKS } from "../src/demo/data.ts";
import { NoSteam } from "../src/demo/no-steam.ts";
import { createAccount } from "../src/accounts/accounts.ts";
import { testDb } from "./helpers/db.ts";

let pool: pg.Pool;
let close: () => Promise<void>;
beforeAll(async () => { ({ pool, close } = await testDb()); });
afterAll(() => close());

const NOW = new Date("2026-12-03T10:00:00Z"); // jeudi, semaine du 2026-11-30
const catalog = () => new DemoCatalog({ pool, now: () => NOW, baseUrl: new URL("https://test.exemple.ts.net") });
const count = async (sql: string) => Number((await pool.query(sql)).rows[0].n);

test("un pays : la semaine en cours, 52 semaines d'historique, des relevés pour « Nouveau »", async () => {
  const run = await catalog().ensure("FR");
  expect(run.weekStart).toBe("2026-11-30");
  expect(await count("SELECT count(*) n FROM catalog_runs WHERE country = 'FR'")).toBe(2 + DEMO_PAST_WEEKS);
  const open = await count(`SELECT count(*) n FROM catalog_games WHERE country = 'FR' AND week_start = '2026-11-30' AND ended_at IS NULL`);
  expect(open).toBeGreaterThan(60);
  expect(open).toBeLessThan(DEMO_GAME_COUNT);
  expect(await count(`SELECT count(*) n FROM catalog_games WHERE country = 'FR' AND week_start = '2026-11-30' AND ended_at IS NOT NULL`)).toBeGreaterThan(0);
  expect(await count(`SELECT count(*) n FROM catalog_games WHERE country = 'FR' AND week_start = '2026-11-30' AND first_run_id = ${run.id}`)).toBeGreaterThan(0);
  const { rows } = await pool.query(`SELECT name FROM catalog_games WHERE country = 'FR' AND appid = 9000001`);
  expect(rows[0].name).toBe("Royaume Oublié");
  expect((await pool.query(`SELECT name FROM tags WHERE language = 'french' AND id = 19`)).rows[0].name).toBe("Action");
});

test("étiquettes et noms de jeux existent dans les 30 langues, distincts du français et de l'anglais", async () => {
  await catalog().ensure("FR");
  for (const { steam } of LOCALES) {
    expect(await count(`SELECT count(*) n FROM tags WHERE language = '${steam}'`), steam).toBeGreaterThanOrEqual(17);
    expect(await count(`SELECT count(*) n FROM game_names WHERE language = '${steam}'`), steam).toBe(DEMO_GAME_COUNT);
    expect(await count(`SELECT count(DISTINCT name) n FROM game_names WHERE language = '${steam}'`), steam).toBe(DEMO_GAME_COUNT);
  }
  const name = async (language: string) => (await pool.query(`SELECT name FROM game_names WHERE appid = 9000001 AND language = $1`, [language])).rows[0].name;
  expect(await name("english")).toBe("Forgotten Kingdom");
  expect(await name("german")).toBe("Vergessenes Königreich");
  expect(await name("arabic")).toBe("المملكة المنسية");
  expect((await pool.query(`SELECT name FROM tags WHERE language = 'japanese' AND id = 19`)).rows[0].name).toBe("アクション");
});

test("idempotent : relancé le même jour, rien ne change ; régénéré, sans doublon ni fuite", async () => {
  const before = await catalog().ensure("FR");
  expect((await catalog().ensure("FR")).id).toBe(before.id);
  const rows = await count("SELECT count(*) n FROM catalog_games WHERE country = 'FR'");
  // Le lendemain : la semaine en cours est refaite, l'historique reste.
  const next = new DemoCatalog({ pool, now: () => new Date("2026-12-04T10:00:00Z"), baseUrl: new URL("https://x.test") });
  const run = await next.ensure("FR");
  expect(run.id).toBeGreaterThan(before.id);
  expect(await count("SELECT count(*) n FROM catalog_games WHERE country = 'FR'")).toBe(rows);
  expect(await count("SELECT count(*) n FROM catalog_runs WHERE country = 'FR'")).toBe(2 + DEMO_PAST_WEEKS);
});

test("tous les pays, avec un volume très léger", async () => {
  await catalog().prepareAll();
  for (const country of ALL_COUNTRIES) {
    expect(await count(`SELECT count(*) n FROM catalog_games WHERE country = '${country}'`), country).toBeGreaterThan(300);
  }
  expect(await count("SELECT count(*) n FROM catalog_games")).toBeLessThan(60_000);
  expect(Number((await pool.query("SELECT pg_total_relation_size('catalog_games') s")).rows[0].s)).toBeLessThan(35_000_000);
  expect((await pool.query("SELECT formatted_price FROM catalog_games WHERE country = 'JP' LIMIT 1")).rows[0].formatted_price).toMatch(/[¥￥]/);
}, 30_000);

test("un compte est classé sans le moindre appel à Steam", async () => {
  const id = await createAccount(pool, { steamid: "76561198000000001", personaName: null }, NOW);
  const result = await classifyAccount({
    pool, http: new NoSteam(), serverKey: "", now: () => NOW, encryptionKey: Buffer.alloc(32, 1),
    catalog: catalog(), accounts: new DemoAccountSource(),
  }, id);
  expect(result.status).toBe("ok");
  expect(await count(`SELECT count(*) n FROM account_scores WHERE account_id = ${id}`)).toBeGreaterThan(30);
  expect((await pool.query(`SELECT wishlist_state, taste FROM collections WHERE account_id = ${id}`)).rows[0])
    .toEqual({ wishlist_state: "ok", taste: true });
  expect(await count(`SELECT cardinality(appids) n FROM wishlists WHERE account_id = ${id}`)).toBe(8);
  // « Pour vous » donne sa raison (jeu de la bibliothèque fictive), la semaine en cours comme l'historique.
  expect(await count(`SELECT count(*) n FROM account_scores WHERE account_id = ${id} AND reason_name IS NOT NULL`)).toBeGreaterThan(10);
  // Son historique : une collection par semaine du catalogue, relancer ne double rien ; seuls les scores de la semaine en cours sont gardés.
  const weeks = () => count(`SELECT count(DISTINCT week_start) n FROM collections WHERE account_id = ${id}`);
  const catalogWeeks = await count("SELECT count(DISTINCT week_start) n FROM catalog_runs WHERE country = 'FR' AND week_start <= '2026-11-30'");
  expect(catalogWeeks).toBeGreaterThanOrEqual(1 + DEMO_PAST_WEEKS);
  expect(await weeks()).toBe(catalogWeeks);
  expect(await count(`SELECT count(DISTINCT week_start) n FROM account_scores WHERE account_id = ${id}`)).toBe(1);
});

test("la semaine change : l'ancienne reste en historique", async () => {
  const monday = new DemoCatalog({ pool, now: () => new Date("2026-12-07T10:00:00Z"), baseUrl: new URL("https://x.test") });
  expect((await monday.ensure("FR")).weekStart).toBe("2026-12-07");
  expect(await count("SELECT count(*) n FROM catalog_games WHERE country = 'FR' AND week_start = '2026-11-30'")).toBeGreaterThan(60);
  expect(await count("SELECT count(*) n FROM catalog_runs WHERE country = 'FR'")).toBe(2 + DEMO_PAST_WEEKS + 2); // la nouvelle semaine (2 relevés) ; la plus ancienne semaine d'historique s'ajoute
});
