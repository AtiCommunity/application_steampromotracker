/**
 * Les noms des jeux dans la langue d'interface du lecteur. Steam donne le nom dans la langue demandée (l'anglais si l'éditeur
 * n'a pas traduit) : on le lit une fois par jeu et par langue, pas par pays, et seulement pour les langues vraiment utilisées
 * (plus le français et l'anglais). Les lectures passent par le budget en priorité basse : elles s'arrêtent seules à la moitié
 * du plafond du jour, sans gêner le catalogue ni les comptes.
 */
import type pg from "pg";
import type { Locale } from "../api.ts";
import { steamLanguage } from "../locales.ts";
import { parisDate, weekStart } from "../selection/week.ts";
import { SteamBudgetExhausted } from "../steam/budget.ts";
import type { JsonGetter } from "../steam/http.ts";
import { fetchGameNames } from "../steam/names.ts";

const BATCH = 100;
/** Au plus ce nombre d'appels par passage : le premier remplissage s'étale sur plusieurs collectes. */
const MAX_CALLS_PER_RUN = 300;
const USED_DAYS = 30;
/** Une langue vue il y a moins d'une heure n'est pas réécrite. */
const NOTE_EVERY_MS = 3_600_000;
const noted = new Map<string, number>();

/** Retient qu'une langue d'interface est utilisée (au plus une écriture par heure et par langue). */
export async function noteLanguage(pool: pg.Pool, locale: Locale, now: Date): Promise<void> {
  const language = steamLanguage(locale);
  const last = noted.get(language);
  if (last !== undefined && now.getTime() - last < NOTE_EVERY_MS) return;
  noted.set(language, now.getTime());
  try {
    await pool.query(
      `INSERT INTO used_languages (language, seen_at) VALUES ($1, $2)
       ON CONFLICT (language) DO UPDATE SET seen_at = EXCLUDED.seen_at`, [language, now]);
  } catch {
    noted.delete(language);
  }
}

/** Les langues dont on lit les noms : français, anglais, celles des comptes et celles vues récemment. */
async function wantedLanguages(pool: pg.Pool, now: Date): Promise<string[]> {
  const since = new Date(now.getTime() - USED_DAYS * 86_400_000);
  const { rows } = await pool.query("SELECT language FROM used_languages WHERE seen_at >= $1", [since]);
  const accounts = await pool.query("SELECT DISTINCT locale FROM accounts WHERE locale IS NOT NULL");
  const fromAccounts = accounts.rows.map((r) => steamLanguage(r.locale as Locale));
  return [...new Set(["french", "english", ...rows.map((r) => r.language as string), ...fromAccounts])];
}

/** Lit les noms qui manquent pour les jeux de la semaine. Une panne ou un budget épuisé arrête sans rien casser. */
export async function refreshGameNames(
  pool: pg.Pool, http: JsonGetter, key: string, now: Date, limits: { maxCalls?: number } = {},
): Promise<number> {
  const week = weekStart(parisDate(now));
  let calls = 0;
  const maxCalls = limits.maxCalls ?? MAX_CALLS_PER_RUN;
  for (const language of await wantedLanguages(pool, now)) {
    const { rows } = await pool.query(
      `SELECT DISTINCT cg.appid FROM catalog_games cg
       WHERE cg.week_start = $1 AND NOT EXISTS (SELECT 1 FROM game_names n WHERE n.appid = cg.appid AND n.language = $2)
       ORDER BY cg.appid`, [week, language]);
    const missing = rows.map((r) => r.appid as number);
    for (let i = 0; i < missing.length; i += BATCH) {
      if (calls >= maxCalls) return calls;
      const slice = missing.slice(i, i + BATCH);
      calls++;
      try {
        const names = await fetchGameNames(http, key, slice, language);
        // Un jeu dont Steam ne rend pas de nom est relu à la prochaine collecte (il garde en attendant le nom du catalogue).
        const ids = slice.filter((id) => names.has(id));
        if (ids.length > 0) {
          await pool.query(
            `INSERT INTO game_names (appid, language, name, read_at)
             SELECT x.appid, $1, x.name, $4 FROM unnest($2::int[], $3::text[]) AS x(appid, name)
             ON CONFLICT (appid, language) DO UPDATE SET name = EXCLUDED.name, read_at = EXCLUDED.read_at`,
            [language, ids, ids.map((id) => names.get(id)), now]);
        }
      } catch (error) {
        if (error instanceof SteamBudgetExhausted) return calls;
        break; // Autre panne : cette langue est reprise à la prochaine collecte.
      }
    }
  }
  return calls;
}

/** Les noms, pour une langue de l'application ; un jeu sans nom lu n'y figure pas (le nom du catalogue sert alors). */
export async function loadGameNames(pool: pg.Pool, locale: Locale, appids: readonly number[]): Promise<Map<number, string>> {
  if (appids.length === 0) return new Map();
  const { rows } = await pool.query("SELECT appid, name FROM game_names WHERE language = $1 AND appid = ANY($2::int[])",
    [steamLanguage(locale), appids]);
  return new Map(rows.map((r) => [r.appid as number, r.name as string]));
}
