import { afterAll, beforeAll, expect, test } from "vitest";
import type { Game, Profile, WeekResponse, WeekSummary, WeeksResponse } from "../src/api.ts";
import { createSession, SESSION_COOKIE } from "../src/security/sessions.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

// La vérification de types refuse une clé oubliée ou en trop dans ces listes.
const PROFILE: Record<keyof Profile, true> = {
  steamid: true, personaName: true, country: true, minDiscount: true, locale: true,
  hasPersonalKey: true, personalKeyInvalid: true,
};
const WEEKS: Record<keyof WeeksResponse, true> = { weeks: true, minDiscount: true, lastSuccessAt: true, lastFailure: true, libraryWarning: true };
const SUMMARY: Record<keyof WeekSummary, true> = { weekStart: true, count: true };
const WEEK: Record<keyof WeekResponse, true> = { weekStart: true, ranked: true, minDiscount: true, hidden: true, games: true };
const GAME: Record<keyof Game, true> = {
  appid: true, name: true, discountPct: true, finalCents: true, originalCents: true, formattedPrice: true,
  country: true, imageUrl: true, reviewPercent: true, reviewCount: true, isNew: true, endedAt: true,
  endsAt: true, collectedAt: true, storeUrl: true, forYou: true, topRated: true, topDiscount: true,
};
const keys = (value: object) => Object.keys(value).sort();

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

test.skip("les réponses de l'API ont exactement la forme des types partagés", async () => {
  const id = (await db.pool.query("INSERT INTO accounts (steamid) VALUES ('1') RETURNING id")).rows[0].id;
  const collection = (await db.pool.query(
    `INSERT INTO collections (account_id, collected_at, week_start, country, min_discount, library_read_at, library_stale)
     VALUES ($1, '2026-12-01T04:00:00Z', '2026-11-30', 'FR', 50, '2026-11-01T00:00:00Z', true) RETURNING id`, [id])).rows[0].id;
  await db.pool.query(
    `INSERT INTO collection_games (collection_id, appid, rank, name, discount_pct, final_cents, original_cents,
       formatted_price, ends_at, image_url, review_percent, review_count, is_new)
     VALUES ($1, 7, 1, 'Jeu', 60, 400, 1000, '4,00€', '2026-12-07T18:00:00Z', NULL, 90, 12, true)`, [collection]);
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
  expect(keys(week.games[0])).toEqual(keys(GAME));
  expect(typeof week.games[0].collectedAt).toBe("string");
});
