import { afterAll, beforeAll, expect, test } from "vitest";
import type { Game, Profile, WeekResponse, WeekSummary, WeeksResponse } from "../src/api.ts";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

// La vérification de types refuse une clé oubliée ou en trop dans ces listes.
const PROFILE: Record<keyof Profile, true> = {
  steamid: true, personaName: true, country: true, detectedCountry: true, minDiscount: true, locale: true,
  notifyFollow: true, notifyWishlist: true, notifyTaste: true, notifySite: true, notifyHour: true, hideAdult: true, hasPersonalKey: true, personalKeyInvalid: true,
};
const WEEKS: Record<keyof WeeksResponse, true> = { weeks: true, minDiscount: true, lastSuccessAt: true, catalogReady: true, lastFailure: true, libraryWarning: true };
const SUMMARY: Record<keyof WeekSummary, true> = { weekStart: true, count: true };
const WEEK: Record<keyof WeekResponse, true> = { weekStart: true, minDiscount: true, total: true, hidden: true, taste: true, wishlistState: true, leads: true };
/** `reason` est facultative (absente sans raison à afficher) : `all.db.test.ts` la vérifie. */
const GAME: Record<Exclude<keyof Game, "reason">, true> = {
  appid: true, name: true, discountPct: true, finalCents: true, originalCents: true, formattedPrice: true,
  country: true, imageUrl: true, reviewPercent: true, reviewCount: true, tags: true, isNew: true, followed: true, owned: true, boughtThisWeek: true, endedAt: true,
  endsAt: true, collectedAt: true, storeUrl: true,
};
const keys = (value: object) => Object.keys(value).sort();

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

test("les réponses de l'API ont exactement la forme des types partagés", async () => {
  const id = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ('1') RETURNING id")).rows[0].id;
  const run = (await db.pool.query(
    "INSERT INTO catalog_runs (country, week_start, collected_at) VALUES ('FR', '2026-11-30', '2026-12-01T04:00:00Z') RETURNING id")).rows[0].id;
  await db.pool.query(
    `INSERT INTO game_infos (appid, tag_ids, review_percent, review_count, quality, image_url, is_game, read_at)
     VALUES (7, '{}', 90, 12, 0.6, NULL, true, now()), (8, '{}', 90, 12, 0.6, NULL, true, now())`);
  await db.pool.query(
    `INSERT INTO catalog_games (country, week_start, appid, name, search_name, discount_pct, best_discount_pct,
       final_cents, original_cents, formatted_price, ends_at, first_run_id, last_run_id, first_seen_at)
     SELECT 'FR', '2026-11-30', a, 'Jeu', 'jeu', 60, 60, 400, 1000, '4,00€', '2030-12-07T18:00:00Z', $1, $1, now()
     FROM unnest(ARRAY[7, 8]) AS a`, [run]);
  await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
     VALUES ($1, '2026-12-01T04:00:00Z', '2026-11-30', 'FR', '2026-11-01T00:00:00Z', true, true)`, [id]);
  await db.pool.query("INSERT INTO account_scores (account_id, week_start, appid, score) VALUES ($1, '2026-11-30', 7, 0.5)", [id]);
  await db.pool.query(
    "INSERT INTO libraries (account_id, games, read_at) VALUES ($1, '[{\"appid\":8,\"name\":\"Jeu\",\"playtimeMinutes\":1}]', now())", [id]);
  await db.pool.query(
    "INSERT INTO collection_failures (account_id, failed_at, reason) VALUES ($1, '2026-12-01T05:00:00Z', 'internal')", [id]);
  const cookies = { [SESSION_COOKIE]: await createSession(db.pool, id, new Date()) };
  const { app } = await testApp(db.pool);
  const get = async (url: string) => (await app.inject({ url, cookies })).json();

  expect(keys(await get("/api/me"))).toEqual(keys(PROFILE));
  const weeks = await get("/api/weeks");
  expect(keys(weeks)).toEqual(keys(WEEKS));
  expect(keys(weeks.weeks[0])).toEqual(keys(SUMMARY));
  expect(typeof weeks.weeks[0].count).toBe("number");
  expect(keys(weeks.lastFailure)).toEqual(["at", "reason"]);
  expect(keys(weeks.libraryWarning)).toEqual(["readAt"]);
  const week = await get("/api/weeks/2026-11-30");
  expect(keys(week)).toEqual(keys(WEEK));
  expect(keys(week.leads)).toEqual(["discounts", "ending", "followed", "forYou", "gifts", "news", "topRated", "wishlist"]);
  expect(keys(week.leads.forYou[0])).toEqual(keys(GAME));
  expect(typeof week.leads.forYou[0].collectedAt).toBe("string");
  const list = await get("/api/weeks/2026-11-30/games?category=gifts");
  expect(keys(list)).toEqual(["games", "total"]);
  expect(keys(list.games[0])).toEqual(keys(GAME));
});
