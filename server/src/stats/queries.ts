import type pg from "pg";
import type { AdminAccountDetail, AdminAccountRow, AdminOverview } from "../api.ts";
import { parisDay } from "./usage.ts";

const shift = (now: Date, days: number) => parisDay(new Date(now.getTime() - days * 86_400_000));
const iso = (v: Date | null) => (v ? v.toISOString() : null);
const rankRows = (rows: Array<{ key: string; hits: number }>) => rows.map((r) => ({ key: r.key, hits: Number(r.hits) }));

export async function overview(pool: pg.Pool, now: Date, days: number): Promise<AdminOverview> {
  const since = shift(now, days - 1);
  const one = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);
  const active = (n: number) => one("SELECT count(DISTINCT account_id)::int AS n FROM usage_account_days WHERE day >= $1", [shift(now, n - 1)]);
  const daily = await pool.query(
    `SELECT day::text AS day, count(*) FILTER (WHERE signed_in)::int AS accounts, count(*) FILTER (WHERE NOT signed_in)::int AS visitors
     FROM usage_visitors WHERE day >= $1 GROUP BY day ORDER BY day`, [since]);
  const kind = async (name: string) => rankRows((await pool.query(
    "SELECT key, sum(hits)::int AS hits FROM usage_daily WHERE kind = $1 AND day >= $2 GROUP BY key ORDER BY hits DESC", [name, since])).rows);
  const status = await pool.query(
    "SELECT day::text AS day, key, hits FROM usage_daily WHERE kind = 'status' AND day >= $1 ORDER BY day", [since]);
  const viewsDaily = await pool.query(
    "SELECT day::text AS day, key, hits FROM usage_daily WHERE kind = 'view' AND day >= $1 ORDER BY day", [since]);
  return {
    totals: {
      accounts: await one("SELECT count(*)::int AS n FROM accounts"),
      newAccounts7: await one("SELECT count(*)::int AS n FROM accounts WHERE created_at > $1", [new Date(now.getTime() - 7 * 86_400_000)]),
      active1: await active(1), active7: await active(7), active30: await active(30),
      visitors30: await one("SELECT count(*)::int AS n FROM usage_visitors WHERE NOT signed_in AND day >= $1", [shift(now, 29)]),
      pushDevices: await one("SELECT count(*)::int AS n FROM push_subscriptions WHERE enabled"),
      pushAccounts: await one("SELECT count(DISTINCT account_id)::int AS n FROM push_subscriptions WHERE enabled"),
    },
    daily: daily.rows,
    countries: await kind("country"), locales: await kind("locale"), devices: await kind("device"), views: await kind("view"),
    viewsDaily: viewsDaily.rows.map((r) => ({ day: r.day, key: r.key, hits: Number(r.hits) })),
    status: status.rows.map((r) => ({ day: r.day, key: r.key, hits: Number(r.hits) })),
  };
}

const ROW = `a.id, a.steamid, a.persona_name AS "personaName", a.created_at AS "createdAt", a.disabled_at IS NOT NULL AS disabled,
  a.country, a.locale, (SELECT max(day)::text FROM usage_account_days u WHERE u.account_id = a.id) AS "lastSeen",
  (SELECT count(*)::int FROM sessions s WHERE s.account_id = a.id AND s.expires_at > $1) AS devices`;
const row = (r: Record<string, any>): AdminAccountRow => ({ ...r, id: Number(r["id"]), createdAt: iso(r["createdAt"])! }) as AdminAccountRow;

export async function accounts(pool: pg.Pool, now: Date, filter: { country?: string; day?: string }): Promise<AdminAccountRow[]> {
  const { rows } = await pool.query(
    `SELECT ${ROW} FROM accounts a
     WHERE ($2::text IS NULL OR a.country = $2)
       AND ($3::date IS NULL OR EXISTS (SELECT 1 FROM usage_account_days u WHERE u.account_id = a.id AND u.day = $3))
     ORDER BY "lastSeen" DESC NULLS LAST, a.id DESC`, [now, filter.country ?? null, filter.day ?? null]);
  return rows.map(row);
}

export async function accountDetail(pool: pg.Pool, now: Date, id: number): Promise<AdminAccountDetail | null> {
  const found = await pool.query(
    `SELECT ${ROW}, a.notify_follow, a.notify_wishlist, a.notify_taste, a.notify_hour FROM accounts a WHERE a.id = $2`, [now, id]);
  const a = found.rows[0];
  if (!a) return null;
  const since = shift(now, 29);
  const visits = await pool.query(
    "SELECT day::text AS day, sum(hits)::int AS hits FROM usage_account_days WHERE account_id = $1 AND day >= $2 GROUP BY day ORDER BY day", [id, since]);
  const views = await pool.query(
    "SELECT view AS key, sum(hits)::int AS hits FROM usage_account_days WHERE account_id = $1 AND day >= $2 GROUP BY view ORDER BY hits DESC", [id, since]);
  const sessions = await pool.query(
    `SELECT COALESCE(s.device_name, p.device_name) AS name, s.created_at, s.last_seen_at,
            CASE WHEN p.id IS NULL THEN 'none' WHEN p.enabled THEN 'on' ELSE 'off' END AS notifications
     FROM sessions s LEFT JOIN push_subscriptions p ON p.session_hash = s.token_hash
     WHERE s.account_id = $1 AND s.expires_at > $2 ORDER BY s.id`, [id, now]);
  return {
    ...row(a),
    visits: visits.rows.map((r) => ({ day: r.day, hits: Number(r.hits) })),
    views: rankRows(views.rows),
    sessions: sessions.rows.map((r) => ({ name: r.name, createdAt: iso(r.created_at)!, lastSeenAt: iso(r.last_seen_at), notifications: r.notifications })),
    notify: { follow: a.notify_follow, wishlist: a.notify_wishlist, taste: a.notify_taste, hour: a.notify_hour },
  };
}
