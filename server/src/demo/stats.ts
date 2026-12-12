/** Statistiques fictives du mode démo : de quoi remplir la page /admin sur plusieurs semaines. Jamais appelé hors démo. */
import { createHash } from "node:crypto";
import type pg from "pg";
import { parisDay } from "../stats/usage.ts";

const DAY_MS = 86_400_000;
const DAYS = 45;
const ACCOUNTS = 36;
const VIEWS = ["home", "all", "game", "forYou", "history"];
const COUNTRIES = ["FR", "FR", "FR", "FR", "US", "US", "GB", "CA", "CH", "PL", "BR", "JP", "AU"];
const DEVICES = ["Chrome sur Windows", "Firefox sur Linux", "Safari sur iPhone", "Chrome sur Android", "Edge sur Windows"];

/** Suite pseudo-aléatoire reproductible (mêmes chiffres à chaque relance). */
function rng(seed: string): () => number {
  let state = createHash("sha256").update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const steamidOf = (n: number) => `7656119999990${String(n).padStart(4, "0")}`;

/**
 * Comptes fictifs (jamais d'abonnement push, alertes coupées : aucune notification) et jours passés sans relevé.
 * Les jours déjà remplis, dont aujourd'hui, ne sont pas touchés.
 */
export async function seedDemoStats(pool: pg.Pool, now: Date): Promise<void> {
  const today = parisDay(now);
  const ids: number[] = [];
  for (let n = 1; n <= ACCOUNTS; n++) {
    const r = rng(`compte${n}`);
    const created = new Date(now.getTime() - Math.floor(r() * DAYS * 1.4) * DAY_MS);
    const country = COUNTRIES[Math.floor(r() * COUNTRIES.length)]!;
    await pool.query(
      `INSERT INTO accounts (steamid, persona_name, created_at, country, locale, notify_follow, notify_wishlist, notify_taste, notify_site)
       VALUES ($1, $2, $3, $4, $5, false, false, false, false) ON CONFLICT (steamid) DO NOTHING`,
      [steamidOf(n), `Joueur démo ${n}`, created, country, country === "FR" || country === "CH" ? "fr" : "en"]);
    const { rows } = await pool.query("SELECT id, created_at FROM accounts WHERE steamid = $1", [steamidOf(n)]);
    ids.push(Number(rows[0].id));
    if ((await pool.query("SELECT 1 FROM sessions WHERE account_id = $1 LIMIT 1", [rows[0].id])).rowCount === 0) {
      for (let d = 0; d <= Math.floor(r() * 3); d++) {
        await pool.query(
          "INSERT INTO sessions (token_hash, account_id, created_at, expires_at, device_name, last_seen_at) VALUES ($1, $2, $3, $4, $5, $3)",
          [createHash("sha256").update(`demo-session-${n}-${d}`).digest(), rows[0].id, rows[0].created_at,
            new Date(now.getTime() + 30 * DAY_MS), DEVICES[Math.floor(r() * DEVICES.length)]]);
      }
    }
  }

  for (let back = DAYS; back >= 1; back--) {
    const date = new Date(now.getTime() - back * DAY_MS);
    const day = parisDay(date);
    if (day === today) continue;
    if ((await pool.query("SELECT 1 FROM usage_visitors WHERE day = $1 LIMIT 1", [day])).rowCount! > 0) continue;
    const r = rng(`jour${day}`);
    const weekend = [0, 6].includes(date.getUTCDay());
    const growth = 0.6 + 0.4 * ((DAYS - back) / DAYS);
    const bump = async (kind: string, key: string, hits: number) => {
      if (hits > 0) await pool.query("INSERT INTO usage_daily (day, kind, key, hits) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [day, kind, key, hits]);
    };
    const count: Record<string, Record<string, number>> = { country: {}, locale: {}, device: {} };
    const tally = (kind: string, key: string) => { count[kind]![key] = (count[kind]![key] ?? 0) + 1; };
    const visitor = async (signed: boolean, tag: string, country: string, locale: string) => {
      const hash = createHash("sha256").update(`demo|${day}|${tag}`).digest();
      await pool.query("INSERT INTO usage_visitors (day, hash, signed_in) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [day, hash, signed]);
      tally("country", country); tally("locale", locale); tally("device", r() < (weekend ? 0.65 : 0.5) ? "mobile" : "pc");
    };
    const viewTotals: Record<string, number> = {};
    for (const [i, id] of ids.entries()) {
      if (r() > (weekend ? 0.45 : 0.3) * growth * 1.6) continue;
      const { rows } = await pool.query("SELECT country, locale, created_at FROM accounts WHERE id = $1", [id]);
      if (rows[0].created_at.getTime() > date.getTime()) continue;
      await visitor(true, `a${i}`, rows[0].country, rows[0].locale);
      for (const view of VIEWS) {
        const hits = r() < 0.7 ? 1 + Math.floor(r() * (view === "game" ? 12 : 4)) : 0;
        if (hits === 0) continue;
        viewTotals[view] = (viewTotals[view] ?? 0) + hits;
        await pool.query("INSERT INTO usage_account_days (day, account_id, view, hits) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [day, id, view, hits]);
      }
    }
    const anonymous = Math.round((20 + r() * 30) * growth * (weekend ? 1.3 : 1));
    for (let v = 0; v < anonymous; v++) {
      const country = r() < 0.55 ? "FR" : COUNTRIES[Math.floor(r() * COUNTRIES.length)]!;
      await visitor(false, `v${v}`, country, country === "FR" ? "fr" : r() < 0.85 ? "en" : "?");
      viewTotals["home"] = (viewTotals["home"] ?? 0) + 1;
      if (r() < 0.6) viewTotals["all"] = (viewTotals["all"] ?? 0) + 1 + Math.floor(r() * 3);
      if (r() < 0.4) viewTotals["game"] = (viewTotals["game"] ?? 0) + 1 + Math.floor(r() * 4);
    }
    for (const [view, hits] of Object.entries(viewTotals)) await bump("view", view, hits);
    for (const [kind, keys] of Object.entries(count)) for (const [key, hits] of Object.entries(keys)) await bump(kind, key, hits);
    if (r() < 0.2) await bump("status", "429", 1 + Math.floor(r() * 5));
    if (r() < 0.08) await bump("status", "5xx", 1 + Math.floor(r() * 3));
  }
}
