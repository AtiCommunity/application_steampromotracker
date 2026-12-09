/** Lecture des signaux d'envie d'un compte, puis calcul des poids (`selection/desires.ts`). */
import type pg from "pg";
import { loadInfos } from "../catalog/store.ts";
import { decay, desireWeights, INTEREST_HALF_LIFE_DAYS, DAY_MS } from "../selection/desires.ts";
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";

/** Au plus 40 étiquettes de filtre gardées par compte ; les moins récentes partent d'abord. */
export const MAX_INTERESTS = 40;

/** Les envies du moment du compte et les étiquettes qu'il a retirées (à ignorer aussi dans les goûts de fond). */
export async function loadDesires(pool: pg.Pool, input: {
  accountId: number; now: Date; catalog: readonly CatalogEntry[]; owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[]; wishlist: readonly number[] | null;
}): Promise<{
  desires: Map<number, number>; drops: Set<number>;
  /** Pour `scoreGames` : jeux suivis (avec nom), souhaits (nom connu s'ils sont en promo), jeux masqués et leurs informations. */
  follows: { appid: number; name: string; at: Date }[]; wishlist: { appid: number; name: string | null }[];
  hidden: number[]; knownInfos: Map<number, GameInfo>;
}> {
  const { accountId, owned } = input;
  const [{ rows: allMarks }, { rows: interests }, { rows: choices }, { rows: kept }] = await Promise.all([
    pool.query("SELECT appid, name, mark, created_at FROM game_marks WHERE account_id = $1", [accountId]),
    pool.query("SELECT tag_id, weight, updated_at FROM account_interests WHERE account_id = $1", [accountId]),
    pool.query("SELECT tag_id, choice FROM account_tag_choices WHERE account_id = $1", [accountId]),
    // La liste de souhaits gardée sert quand Steam ne la rend pas cette fois.
    input.wishlist ? Promise.resolve({ rows: [] }) : pool.query("SELECT appids FROM wishlists WHERE account_id = $1", [accountId]),
  ]);
  const marks = allMarks.filter((m) => m.mark === "follow");
  const hidden = allMarks.filter((m) => m.mark === "hide").map((m) => m.appid as number);
  const wishlist = input.wishlist ?? (kept[0]?.appids as number[] | undefined) ?? [];
  const recentPlay = owned.flatMap((g) => (g.recentMinutes ?? 0) > 0 ? [{ appid: g.appid, minutes: g.recentMinutes! }] : []);
  const known = new Map(input.ownedInfos.map((g) => [g.appid, g]));
  const missing = [...marks.map((m) => m.appid as number), ...hidden, ...wishlist].filter((appid) => !known.has(appid));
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
  const names = new Map(input.catalog.map((e) => [e.deal.appid, e.deal.name]));
  return {
    desires, drops: new Set(drops), hidden, knownInfos: known,
    follows: marks.map((m) => ({ appid: m.appid as number, name: m.name as string, at: m.created_at as Date })),
    wishlist: wishlist.map((appid) => ({ appid, name: names.get(appid) ?? null })),
  };
}

/** Plafond du compte d'une étiquette : un filtre martelé ne pèse pas plus que quelques usages. */
const MAX_INTEREST_WEIGHT = 6;

/** Note les étiquettes d'un filtre de « Tout » : compte décompté dans le temps, puis plus d'étiquettes que la limite → les plus anciennes partent. */
export async function recordTagFilter(pool: pg.Pool, accountId: number, tagIds: readonly number[], now: Date): Promise<void> {
  if (tagIds.length === 0) return;
  const { rows } = await pool.query("SELECT tag_id, weight, updated_at FROM account_interests WHERE account_id = $1 AND tag_id = ANY($2::int[])",
    [accountId, tagIds]);
  const before = new Map(rows.map((r) => [r.tag_id as number, r]));
  for (const tag of new Set(tagIds)) {
    const old = before.get(tag);
    const kept = old ? (old.weight as number) * decay((now.getTime() - (old.updated_at as Date).getTime()) / DAY_MS, INTEREST_HALF_LIFE_DAYS) : 0;
    await pool.query(
      `INSERT INTO account_interests (account_id, tag_id, weight, updated_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_id, tag_id) DO UPDATE SET weight = EXCLUDED.weight, updated_at = EXCLUDED.updated_at`,
      [accountId, tag, Math.min(MAX_INTEREST_WEIGHT, kept + 1), now]);
  }
  await pool.query(
    `DELETE FROM account_interests WHERE account_id = $1 AND tag_id NOT IN (
       SELECT tag_id FROM account_interests WHERE account_id = $1 ORDER BY updated_at DESC, tag_id LIMIT $2)`,
    [accountId, MAX_INTERESTS]);
}
