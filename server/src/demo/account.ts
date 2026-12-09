/** Bibliothèque et liste de souhaits fictives d'un compte, stables d'un jour à l'autre (tirées de son SteamID). */
import type pg from "pg";
import { loadOnSale } from "../catalog/store.ts";
import type { AccountSource, BackfillInput } from "../collect/classify.ts";
import { scoreGames } from "../selection/rank.ts";
import type { OwnedGame } from "../steam/models.ts";
import { demoGames, unit } from "./data.ts";

export const DEMO_LIBRARY_SIZE = 25;
export const DEMO_WISHLIST_SIZE = 8;

function seedOf(steamid: string): number {
  let h = 17;
  for (const ch of steamid) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return h;
}

export class DemoAccountSource implements AccountSource {
  readonly #games = demoGames();

  /** Les jeux dans l'ordre propre au compte : le tri sert aux deux listes, sans jeu commun. */
  #ranked(steamid: string) {
    const seed = seedOf(steamid);
    return [...this.#games].sort((a, b) => unit(seed, a.index) - unit(seed, b.index));
  }

  library(steamid: string): OwnedGame[] {
    const seed = seedOf(steamid);
    return this.#ranked(steamid).slice(0, DEMO_LIBRARY_SIZE).map((g, k) => ({
      appid: g.appid, name: g.nameEn,
      // Quelques jeux jamais lancés, les autres de quelques minutes à plus de 1 000 heures.
      playtimeMinutes: k % 6 === 5 ? 0 : Math.floor(unit(seed, g.index + 1000) ** 3 * 70_000),
      // Les trois premiers jeux sont joués en ce moment.
      recentMinutes: k < 3 ? 120 * (k + 1) : 0,
    }));
  }

  wishlist(steamid: string): number[] {
    return this.#ranked(steamid).slice(DEMO_LIBRARY_SIZE, DEMO_LIBRARY_SIZE + DEMO_WISHLIST_SIZE).map((g) => g.appid);
  }

  /** Un classement par semaine passée du catalogue : sans lui, le compte ne verrait que la semaine en cours. */
  async backfill(client: pg.PoolClient, { account, currentWeek, owned, ownedInfos, readAt }: BackfillInput): Promise<void> {
    const { rows: weeks } = await client.query(
      `SELECT DISTINCT to_char(week_start, 'YYYY-MM-DD') AS week FROM catalog_runs
       WHERE country = $1 AND week_start < $2 AND NOT EXISTS (
         SELECT 1 FROM collections c WHERE c.account_id = $3 AND c.week_start = catalog_runs.week_start)
       ORDER BY 1`, [account.country, currentWeek, account.id]);
    for (const { week } of weeks as { week: string }[]) {
      const catalog = await loadOnSale(client, account.country, week);
      const { scores, byTaste, reasons } = scoreGames({ catalog, owned, ownedInfos });
      const collectedAt = new Date(Date.parse(`${week}T00:00:00Z`) + 6 * 86_400_000 + 18 * 3_600_000);
      await client.query(
        `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste, wishlist_state)
         VALUES ($1, $2, $3, $4, $5, false, $6, 'ok')`, [account.id, collectedAt, week, account.country, readAt, byTaste]);
      const appids = [...scores.keys()];
      if (appids.length > 0) {
        await client.query(
          `INSERT INTO account_scores (account_id, week_start, appid, score, reason_kind, reason_appid, reason_name)
           SELECT $1, $2, x.appid, x.score, x.kind, x.reason_appid, x.name
           FROM unnest($3::int[], $4::float4[], $5::text[], $6::int[], $7::text[]) AS x(appid, score, kind, reason_appid, name)
           ON CONFLICT DO NOTHING`, [account.id, week, appids, appids.map((a) => scores.get(a)),
            appids.map((a) => reasons.get(a)?.kind ?? null), appids.map((a) => reasons.get(a)?.appid ?? null),
            appids.map((a) => reasons.get(a)?.name ?? null)]);
      }
    }
  }
}
