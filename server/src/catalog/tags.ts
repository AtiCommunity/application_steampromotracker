/** Les noms des étiquettes de la boutique : lus chez Steam au plus une fois par jour et par langue. */
import type pg from "pg";
import type { Locale } from "../api.ts";
import type { JsonGetter } from "../steam/http.ts";
import { fetchTagNames } from "../steam/tags.ts";
import { COUNTRIES } from "./constants.ts";

const MAX_AGE_MS = 24 * 3_600_000;
const LANGUAGES = [...new Set(Object.values(COUNTRIES))];
/** La langue de Steam qui correspond à la langue de l'application. */
const STEAM_LANGUAGE: Record<Locale, string> = { fr: "french", en: "english" };

/** Une panne de Steam laisse les noms déjà gardés : elle ne doit jamais arrêter un relevé du catalogue. */
export async function refreshTagNames(pool: pg.Pool, http: JsonGetter, key: string, now: Date): Promise<void> {
  for (const language of LANGUAGES) {
    try {
      const { rows } = await pool.query("SELECT max(read_at) AS at FROM tags WHERE language = $1", [language]);
      const at = rows[0]?.at as Date | null;
      if (at && now.getTime() - at.getTime() < MAX_AGE_MS) continue;
      const names = await fetchTagNames(http, key, language);
      const ids = [...names.keys()];
      await pool.query(
        `INSERT INTO tags (language, id, name, read_at)
         SELECT $1, x.id, x.name, $4 FROM unnest($2::int[], $3::text[]) AS x(id, name)
         ON CONFLICT (language, id) DO UPDATE SET name = EXCLUDED.name, read_at = EXCLUDED.read_at`,
        [language, ids, ids.map((id) => names.get(id)), now]);
    } catch {
      // Les noms gardés restent ; la prochaine collecte réessaiera.
    }
  }
}

/** Les noms, pour une langue de l'application ; une étiquette sans nom connu n'y figure pas. */
export async function loadTagNames(pool: pg.Pool, locale: Locale, ids: readonly number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await pool.query("SELECT id, name FROM tags WHERE language = $1 AND id = ANY($2::int[])",
    [STEAM_LANGUAGE[locale], ids]);
  return new Map(rows.map((r) => [r.id as number, r.name as string]));
}
