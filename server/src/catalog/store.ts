/** Catalogue partagé : ce que le serveur a relevé chez Steam, par pays et par semaine. */
import type pg from "pg";
import type { Country } from "../api.ts";
import { transaction } from "../db/pool.ts";
import { quality } from "../selection/ranking-rules.ts";
import { plain } from "../selection/search-text.ts";
import { parisDate, weekStart } from "../selection/week.ts";
import type { CatalogEntry, GameInfo } from "../steam/models.ts";

export interface CatalogRun {
  id: number;
  country: Country;
  weekStart: string;
  collectedAt: Date;
}

type Queryable = Pick<pg.Pool, "query">;

const runOf = (row: { id: number; country: Country; week_start: string; collected_at: Date }): CatalogRun =>
  ({ id: row.id, country: row.country, weekStart: row.week_start, collectedAt: row.collected_at });

export async function lastRun(pool: pg.Pool, country: Country): Promise<CatalogRun | null> {
  const { rows } = await pool.query(
    "SELECT id, country, week_start, collected_at FROM catalog_runs WHERE country = $1 ORDER BY id DESC LIMIT 1", [country]);
  return rows[0] ? runOf(rows[0]) : null;
}

/** Une ligne par jeu même si Steam le répète : le dernier relevé de la liste gagne. */
const byAppid = <T>(items: readonly T[], appid: (item: T) => number): T[] =>
  [...new Map(items.map((item) => [appid(item), item])).values()];

/** Une requête pour tous les jeux (tableaux dépliés par la base) : aucune limite de paramètres à craindre. */
async function upsertInfos(db: Queryable, infos: readonly GameInfo[], now: Date): Promise<void> {
  if (infos.length === 0) return;
  await db.query(
    `INSERT INTO game_infos (appid, tag_ids, review_percent, review_count, quality, image_url, is_game, read_at)
     SELECT x.appid, x.tags::int[], x.percent, x.count, x.quality, x.image, x.is_game, $8
     FROM unnest($1::int[], $2::text[], $3::int[], $4::int[], $5::float4[], $6::text[], $7::boolean[])
       AS x(appid, tags, percent, count, quality, image, is_game)
     ON CONFLICT (appid) DO UPDATE SET tag_ids = EXCLUDED.tag_ids, review_percent = EXCLUDED.review_percent,
       review_count = EXCLUDED.review_count, quality = EXCLUDED.quality, image_url = EXCLUDED.image_url, is_game = EXCLUDED.is_game,
       read_at = EXCLUDED.read_at`,
    [infos.map((i) => i.appid), infos.map((i) => `{${i.tagIds.join(",")}}`), infos.map((i) => i.reviewPercent),
      infos.map((i) => i.reviewCount), infos.map((i) => quality(i.reviewPercent, i.reviewCount)),
      infos.map((i) => i.imageUrl), infos.map((i) => i.isGame), now]);
}

export async function saveInfos(pool: pg.Pool, infos: Iterable<GameInfo>, now: Date): Promise<void> {
  await upsertInfos(pool, byAppid([...infos], (i) => i.appid), now);
}

export async function missingInfos(pool: pg.Pool, appids: readonly number[]): Promise<number[]> {
  const { rows } = await pool.query(
    `SELECT DISTINCT a.appid FROM unnest($1::int[]) AS a(appid)
     WHERE NOT EXISTS (SELECT 1 FROM game_infos i WHERE i.appid = a.appid) ORDER BY 1`, [appids]);
  return rows.map((r) => r.appid);
}

const infoOf = (row: Record<string, unknown>): GameInfo => ({
  appid: row["appid"] as number, tagIds: row["tag_ids"] as number[], reviewPercent: row["review_percent"] as number | null,
  reviewCount: row["review_count"] as number, imageUrl: row["image_url"] as string | null, isGame: row["is_game"] as boolean,
});

export async function loadInfos(pool: pg.Pool, appids: readonly number[]): Promise<Map<number, GameInfo>> {
  const { rows } = await pool.query(
    `SELECT appid, tag_ids, review_percent, review_count, image_url, is_game FROM game_infos
     WHERE appid = ANY($1::int[])`, [appids]);
  return new Map(rows.map((row) => [row.appid, infoOf(row)]));
}

/**
 * Un relevé complet, écrit d'un seul bloc : rien ne reste si une écriture échoue.
 * Les jeux de la semaine absents de ce relevé gardent leur dernier état ; `endedAppids` sont ceux dont
 * Steam a montré que la promo est finie.
 */
export async function saveCatalogRun(pool: pg.Pool, input: {
  country: Country; now: Date; entries: readonly CatalogEntry[]; endedAppids: readonly number[];
}): Promise<CatalogRun> {
  const { country, now, endedAppids } = input;
  const entries = byAppid(input.entries.filter((e) => e.info.isGame), (e) => e.deal.appid);
  const week = weekStart(parisDate(now));
  return transaction(pool, async (client) => {
    const { rows: [created] } = await client.query(
      "INSERT INTO catalog_runs (country, week_start, collected_at) VALUES ($1, $2, $3) RETURNING id", [country, week, now]);
    await upsertInfos(client, entries.map((e) => e.info), now);
    if (entries.length > 0) {
      await client.query(
        `INSERT INTO catalog_games (country, week_start, appid, name, search_name, discount_pct, best_discount_pct,
           final_cents, original_cents, formatted_price, ends_at, first_run_id, last_run_id, first_seen_at)
         SELECT $1::text, $2::date, x.appid, x.name, x.search, x.discount, x.discount, x.final, x.original, x.price,
           x.ends, $3::bigint, $3::bigint, $4::timestamptz
         FROM unnest($5::int[], $6::text[], $7::text[], $8::int[], $9::int[], $10::int[], $11::text[], $12::timestamptz[])
           AS x(appid, name, search, discount, final, original, price, ends)
         ON CONFLICT (country, week_start, appid) DO UPDATE SET name = EXCLUDED.name, search_name = EXCLUDED.search_name,
           discount_pct = EXCLUDED.discount_pct,
           best_discount_pct = greatest(catalog_games.best_discount_pct, EXCLUDED.discount_pct),
           final_cents = EXCLUDED.final_cents, original_cents = EXCLUDED.original_cents,
           formatted_price = EXCLUDED.formatted_price, ends_at = EXCLUDED.ends_at,
           last_run_id = EXCLUDED.last_run_id, ended_at = NULL`,
        [country, week, created.id, now, entries.map((e) => e.deal.appid), entries.map((e) => e.deal.name),
          entries.map((e) => plain(e.deal.name)), entries.map((e) => e.deal.discountPct),
          entries.map((e) => e.deal.finalCents), entries.map((e) => e.deal.originalCents),
          entries.map((e) => e.deal.formattedPrice), entries.map((e) => e.deal.endsAt)]);
    }
    if (endedAppids.length > 0) {
      await client.query(
        `UPDATE catalog_games SET ended_at = $4 WHERE country = $1 AND week_start = $2
           AND appid = ANY($3::int[]) AND ended_at IS NULL`, [country, week, endedAppids, now]);
    }
    return { id: created.id, country, weekStart: week, collectedAt: now };
  });
}

/** Les jeux en promo au dernier relevé de la semaine, avec leurs infos. */
export async function loadOnSale(pool: Queryable, country: Country, week: string): Promise<CatalogEntry[]> {
  const { rows } = await pool.query(
    `SELECT g.appid, g.name, g.discount_pct, g.final_cents, g.original_cents, g.formatted_price, g.ends_at,
       i.tag_ids, i.review_percent, i.review_count, i.image_url, i.is_game
     FROM catalog_games g JOIN game_infos i ON i.appid = g.appid
     WHERE g.country = $1 AND g.week_start = $2 AND g.ended_at IS NULL
       AND g.last_run_id = (SELECT max(id) FROM catalog_runs WHERE country = $1 AND week_start = $2)
     ORDER BY g.appid`, [country, week]);
  return rows.map((row) => ({
    deal: { appid: row.appid, name: row.name, discountPct: row.discount_pct, finalCents: row.final_cents,
      originalCents: row.original_cents, formattedPrice: row.formatted_price, endsAt: row.ends_at },
    info: infoOf(row),
  }));
}

/** Les jeux de la semaine pas encore terminés : ceux dont la fin d'une promo est à vérifier quand ils quittent le catalogue. */
export async function openAppids(pool: pg.Pool, country: Country, week: string): Promise<number[]> {
  const { rows } = await pool.query(
    "SELECT appid FROM catalog_games WHERE country = $1 AND week_start = $2 AND ended_at IS NULL ORDER BY appid",
    [country, week]);
  return rows.map((r) => r.appid);
}

/** Les jeux de la semaine pas encore terminés dont la fin prévue de la promo est déjà passée. */
export async function expiredAppids(pool: pg.Pool, country: Country, week: string, now: Date): Promise<number[]> {
  const { rows } = await pool.query(
    `SELECT appid FROM catalog_games WHERE country = $1 AND week_start = $2 AND ended_at IS NULL
       AND ends_at IS NOT NULL AND ends_at <= $3 ORDER BY appid`, [country, week, now]);
  return rows.map((r) => r.appid);
}
