/** Compteurs d'usage : agrégés par jour, sans adresse IP ni identifiant durable des visiteurs. */
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import { isLocale, matchLocale } from "../locales.ts";
import type { Deps } from "../app.ts";

const RETENTION_DAYS = 90;

/** Le jour, à l'heure de Paris (jj de l'écran de statistiques). */
export function parisDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Rubrique d'une route de lecture, ou null si elle ne compte pas. */
export function viewOf(route: string | undefined, query: Record<string, unknown>): string | null {
  switch (route) {
    case "/api/home": case "/api/public/home": return "home";
    case "/api/weeks/:weekStart/game/:appid": case "/api/public/game/:appid": return "game";
    case "/api/games/:appid/history": case "/api/public/games/:appid/history": return "history";
    case "/api/weeks/:weekStart/games": return query["category"] === "forYou" ? "forYou" : "all";
    case "/api/public/games": return "all";
    default: return null;
  }
}

export const deviceOf = (userAgent: string | undefined) => (/Mobi|Android|iPhone|iPad/i.test(userAgent ?? "") ? "mobile" : "pc");

async function saltFor(pool: pg.Pool, day: string): Promise<Buffer> {
  await pool.query("INSERT INTO usage_salts (day, salt) VALUES ($1, $2) ON CONFLICT DO NOTHING", [day, randomBytes(32)]);
  return (await pool.query("SELECT salt FROM usage_salts WHERE day = $1", [day])).rows[0].salt;
}

const bump = (pool: pg.Pool, day: string, kind: string, key: string) =>
  pool.query(`INSERT INTO usage_daily (day, kind, key, hits) VALUES ($1, $2, $3, 1)
              ON CONFLICT (day, kind, key) DO UPDATE SET hits = usage_daily.hits + 1`, [day, kind, key]);

export interface Seen {
  view: string | null;
  status: number;
  accountId: number | null;
  ip: string;
  userAgent: string | undefined;
  acceptLanguage: string | undefined;
  country: string | undefined;
  locale: string | undefined;
}

export async function recordUsage(pool: pg.Pool, now: Date, seen: Seen): Promise<void> {
  const day = parisDay(now);
  if (seen.status >= 500) await bump(pool, day, "status", "5xx");
  if (seen.status === 429) await bump(pool, day, "status", "429");
  if (seen.status !== 200 || !seen.view) return;
  await bump(pool, day, "view", seen.view);
  let country = seen.country;
  let locale = seen.locale;
  if (seen.accountId !== null) {
    await pool.query(`INSERT INTO usage_account_days (day, account_id, view, hits) VALUES ($1, $2, $3, 1)
                      ON CONFLICT (day, account_id, view) DO UPDATE SET hits = usage_account_days.hits + 1`,
      [day, seen.accountId, seen.view]);
    ({ rows: [{ country, locale }] } = await pool.query("SELECT country, locale FROM accounts WHERE id = $1", [seen.accountId]));
  }
  const salt = await saltFor(pool, day);
  const hash = createHash("sha256").update(salt).update(seen.accountId !== null ? `a${seen.accountId}` : `${seen.ip}|${seen.userAgent ?? ""}`).digest();
  const fresh = await pool.query("INSERT INTO usage_visitors (day, hash, signed_in) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    [day, hash, seen.accountId !== null]);
  if (fresh.rowCount === 0) return;
  await bump(pool, day, "country", /^[A-Z]{2}$/.test(country ?? "") ? country! : "?");
  const fromHeader = (seen.acceptLanguage ?? "").split(",").map((part) => matchLocale(part.split(";")[0]!)).find(Boolean);
  await bump(pool, day, "locale", isLocale(locale) ? locale : fromHeader ?? "?");
  await bump(pool, day, "device", deviceOf(seen.userAgent));
}

/** Efface les lignes de plus de 90 jours et les sels de la veille et d'avant. */
export async function purgeUsage(pool: pg.Pool, now: Date): Promise<void> {
  const limit = parisDay(new Date(now.getTime() - RETENTION_DAYS * 86_400_000));
  const today = parisDay(now);
  await pool.query("DELETE FROM usage_daily WHERE day < $1", [limit]);
  await pool.query("DELETE FROM usage_visitors WHERE day < $1", [limit]);
  await pool.query("DELETE FROM usage_account_days WHERE day < $1", [limit]);
  await pool.query("DELETE FROM usage_salts WHERE day < $1", [today]);
}

/** Crochet de fin de réponse : n'attend rien et ne casse jamais la réponse (sauf `usageSync`, pour les essais). */
export function usageHook(app: FastifyInstance, deps: Pick<Deps, "pool" | "now" | "usageSync">): void {
  const record = (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.url.startsWith("/api/") || request.url.startsWith("/api/admin")) return Promise.resolve();
    const query = (request.query ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" ? v : undefined);
    return recordUsage(deps.pool, deps.now(), {
      view: request.method === "GET" ? viewOf(request.routeOptions.url, query) : null,
      status: reply.statusCode,
      accountId: request.account?.id ?? null,
      ip: request.ip,
      userAgent: request.headers["user-agent"],
      acceptLanguage: request.headers["accept-language"],
      country: str(query["country"]),
      locale: str(query["locale"]),
    }).catch(() => undefined);
  };
  if (deps.usageSync) app.addHook("onSend", async (request, reply, payload) => { await record(request, reply); return payload; });
  else app.addHook("onResponse", async (request, reply) => { void record(request, reply); });
}
