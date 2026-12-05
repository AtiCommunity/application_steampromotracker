/** Données de catalogue, de comptes et de bibliothèques pour les essais de lecture des semaines. */
import type pg from "pg";
import { createSession, SESSION_COOKIE } from "../../src/security/sessions.ts";
import { quality } from "../../src/selection/ranking-rules.ts";
import { plain } from "../../src/selection/search-text.ts";

export async function seedUser(pool: pg.Pool, steamid: string, country = "FR") {
  const id = (await pool.query(
    "INSERT INTO accounts (steamid, country) VALUES ($1, $2) RETURNING id", [steamid, country])).rows[0].id;
  return { id: id as number, cookies: { [SESSION_COOKIE]: await createSession(pool, id, new Date()) } };
}

export interface SeedGame {
  name: string; discount: number; finalCents: number; reviewPercent: number | null; reviewCount: number;
  tagIds: number[];
}

/** Un relevé du catalogue et les jeux qu'il contient ; un jeu déjà relevé garde sa première apparition. */
export async function seedCatalogRun(pool: pg.Pool, week: string, at: string, appids: number[], options: {
  country?: string; discount?: number; price?: string; each?: (appid: number) => Partial<SeedGame>;
} = {}): Promise<number> {
  const { country = "FR", discount = 60, price = "4,00€", each = () => ({}) } = options;
  const { rows: [run] } = await pool.query(
    "INSERT INTO catalog_runs (country, week_start, collected_at) VALUES ($1, $2, $3) RETURNING id", [country, week, at]);
  for (const appid of appids) {
    const game: SeedGame = { name: `Jeu ${appid}`, discount, finalCents: 400, reviewPercent: 90, reviewCount: 12, tagIds: [], ...each(appid) };
    await pool.query(
      `INSERT INTO game_infos (appid, tag_ids, review_percent, review_count, quality, image_url, is_game, read_at)
       VALUES ($1, $6::int[], $2, $3, $5, NULL, true, $4) ON CONFLICT DO NOTHING`,
      [appid, game.reviewPercent, game.reviewCount, at, quality(game.reviewPercent, game.reviewCount), game.tagIds]);
    await pool.query(
      `INSERT INTO catalog_games (country, week_start, appid, name, search_name, discount_pct, best_discount_pct,
         final_cents, original_cents, formatted_price, ends_at, first_run_id, last_run_id, first_seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $10, 1000, $7, NULL, $8, $8, $9)
       ON CONFLICT (country, week_start, appid) DO UPDATE SET last_run_id = $8, formatted_price = $7`,
      [country, week, appid, game.name, plain(game.name), game.discount, price, run.id, at, game.finalCents]);
  }
  return run.id as number;
}

export const seedLibrary = (pool: pg.Pool, account: number, appids: number[]) => pool.query(
  `INSERT INTO libraries (account_id, games, read_at) VALUES ($1, $2::jsonb, now())
   ON CONFLICT (account_id) DO UPDATE SET games = EXCLUDED.games`,
  [account, JSON.stringify(appids.map((appid) => ({ appid, name: `Jeu ${appid}`, playtimeMinutes: 5 })))]);
