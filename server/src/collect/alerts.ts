/** Alertes préparées à la fin du classement : une par jeu en promo, par semaine et par type. */
import type pg from "pg";
import { adultClause } from "../selection/adult.ts";

export interface AlertDeps {
  pool: pg.Pool;
  now(): Date;
}

/** « Pour vous » : seuls les premiers jeux du classement du compte comptent pour les goûts. */
export const TASTE_TOP = 5;

/**
 * Insère les alertes du compte pour cette semaine et rend le nombre créé. Un jeu compte s'il est en promo
 * (non finie), à la remise minimale du compte au moins, non masqué. Un jeu possédé n'alerte que s'il est suivi à la main (envies et goûts l'excluent). Une alerte déjà préparée
 * (même jeu, semaine, type) n'est jamais refaite : une remise qui monte plus tard ne ré-alerte pas.
 */
export async function queueAlerts(deps: AlertDeps, accountId: number, weekStart: string): Promise<number> {
  const { rowCount } = await deps.pool.query(
    `WITH promo AS (
       SELECT cg.appid, cg.name, cg.discount_pct, cg.first_run_id, a.notify_follow, a.notify_wishlist, a.notify_taste,
         (cg.first_run_id = runs.last_id AND cg.first_run_id > runs.first_id) AS is_new,
         EXISTS (SELECT 1 FROM libraries lib CROSS JOIN LATERAL jsonb_array_elements(lib.games) AS owned(game)
           WHERE lib.account_id = a.id AND (owned.game->>'appid')::int = cg.appid) AS is_owned
       FROM accounts a
         JOIN catalog_games cg ON cg.country = a.country AND cg.week_start = $2
         CROSS JOIN LATERAL (SELECT min(id) AS first_id, max(id) AS last_id FROM catalog_runs
           WHERE country = cg.country AND week_start = cg.week_start) AS runs
       WHERE a.id = $1 AND a.disabled_at IS NULL AND cg.ended_at IS NULL AND cg.discount_pct >= a.min_discount
         AND NOT EXISTS (SELECT 1 FROM game_infos i WHERE i.appid = cg.appid AND ${adultClause()})
         AND NOT EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = a.id AND m.appid = cg.appid AND m.mark = 'hide')
     ), wanted AS (
       SELECT p.appid, p.name, p.discount_pct, 'follow' AS kind FROM promo p
       WHERE p.notify_follow AND EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = $1 AND m.appid = p.appid AND m.mark = 'follow')
       UNION ALL
       SELECT p.appid, p.name, p.discount_pct, 'wishlist' FROM promo p
       WHERE p.notify_wishlist AND NOT p.is_owned AND p.appid = ANY(COALESCE((SELECT w.appids FROM wishlists w WHERE w.account_id = $1), '{}'))
       UNION ALL
       SELECT t.appid, t.name, t.discount_pct, 'taste' FROM (
         SELECT p.appid, p.name, p.discount_pct, p.is_new FROM promo p
           JOIN account_scores s ON s.account_id = $1 AND s.week_start = $2 AND s.appid = p.appid
         WHERE p.notify_taste AND NOT p.is_owned ORDER BY s.score DESC, p.discount_pct DESC, p.appid LIMIT ${TASTE_TOP}) t
       WHERE t.is_new
     )
     INSERT INTO alerts (account_id, appid, kind, week_start, discount_pct, name, created_at)
     SELECT $1, appid, kind, $2, discount_pct, name, $3 FROM wanted
     ON CONFLICT DO NOTHING`,
    [accountId, weekStart, deps.now()]);
  return rowCount ?? 0;
}
