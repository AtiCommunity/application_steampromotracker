/** Lecture des signaux d'envie d'un compte, puis calcul des poids (`selection/desires.ts`). */
import type pg from "pg";
import { loadInfos } from "../catalog/store.ts";
import { desireWeights } from "../selection/desires.ts";
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";

/** Au plus 40 étiquettes de filtre gardées par compte ; les moins récentes partent d'abord. */
export const MAX_INTERESTS = 40;

/** Les envies du moment du compte et les étiquettes qu'il a retirées (à ignorer aussi dans les goûts de fond). */
export async function loadDesires(pool: pg.Pool, input: {
  accountId: number; now: Date; catalog: readonly CatalogEntry[]; owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[]; wishlist: readonly number[] | null;
}): Promise<{ desires: Map<number, number>; drops: Set<number> }> {
  const { accountId, owned } = input;
  const [{ rows: marks }, { rows: interests }, { rows: choices }, { rows: kept }] = await Promise.all([
    pool.query("SELECT appid, created_at FROM game_marks WHERE account_id = $1 AND mark = 'follow'", [accountId]),
    pool.query("SELECT tag_id, weight, updated_at FROM account_interests WHERE account_id = $1", [accountId]),
    pool.query("SELECT tag_id, choice FROM account_tag_choices WHERE account_id = $1", [accountId]),
    // La liste de souhaits gardée sert quand Steam ne la rend pas cette fois.
    input.wishlist ? Promise.resolve({ rows: [] }) : pool.query("SELECT appids FROM wishlists WHERE account_id = $1", [accountId]),
  ]);
  const wishlist = input.wishlist ?? (kept[0]?.appids as number[] | undefined) ?? [];
  const recentPlay = owned.flatMap((g) => (g.recentMinutes ?? 0) > 0 ? [{ appid: g.appid, minutes: g.recentMinutes! }] : []);
  const known = new Map(input.ownedInfos.map((g) => [g.appid, g]));
  const missing = [...marks.map((m) => m.appid as number), ...wishlist].filter((appid) => !known.has(appid));
  for (const [appid, info] of await loadInfos(pool, missing)) known.set(appid, info);
  const drops = choices.filter((c) => c.choice === "drop").map((c) => c.tag_id as number);
  const desires = desireWeights({
    now: input.now, catalog: input.catalog, infos: [...known.values()], recentPlay,
    follows: marks.map((m) => ({ appid: m.appid as number, at: m.created_at as Date })),
    wishlist,
    interests: interests.map((r) => ({ tagId: r.tag_id as number, weight: r.weight as number, at: r.updated_at as Date })),
    pins: choices.filter((c) => c.choice === "pin").map((c) => c.tag_id as number),
    drops,
  });
  return { desires, drops: new Set(drops) };
}
