/** Catalogue fictif : même contrat que `CatalogCollector`, sans Steam. Les données sont régénérées chaque journée de collecte. */
import type pg from "pg";
import { ALL_COUNTRIES, COUNTRIES, type Country } from "../catalog/constants.ts";

/** Historique complet (52 semaines) pour ces magasins ; les autres n'en ont que quelques semaines, pour garder la base légère. */
const FULL_HISTORY: readonly Country[] = ["FR", "US", "GB", "CA", "AU", "CH", "PL", "BR", "JP"];
const SHORT_HISTORY_WEEKS = 4;
import { LOCALES } from "../locales.ts";
import { demoLangue, nomDansLangue } from "./langues.ts";
import { lastRun, saveCatalogRun, saveInfos, type CatalogRun } from "../catalog/store.ts";
import type { CatalogSource } from "../collect/catalog-collector.ts";
import { lastDue, parisDate, weekStart } from "../selection/week.ts";
import type { CatalogEntry, GameInfo } from "../steam/models.ts";
import { DEMO_PAST_WEEKS, DEMO_TAGS, demoGames, endsAtOf, nameOf, priceOf, weekState, type DemoGame } from "./data.ts";

const DAY_MS = 86_400_000;

export function infoOf(game: DemoGame, coverBase: string): GameInfo {
  return {
    appid: game.appid, tagIds: game.tagIds, reviewPercent: game.reviewPercent, reviewCount: game.reviewCount,
    imageUrl: game.hasCover ? `${coverBase}/demo/cover/${game.appid}.svg` : null, isGame: true,
  };
}

export class DemoCatalog implements CatalogSource {
  readonly #pool: pg.Pool;
  readonly #now: () => Date;
  readonly #coverBase: string;
  readonly #games = demoGames();
  readonly #flights = new Map<Country, Promise<CatalogRun>>();

  constructor(options: { pool: pg.Pool; now(): Date; baseUrl: URL }) {
    this.#pool = options.pool;
    this.#now = options.now;
    this.#coverBase = options.baseUrl.origin;
  }

  ensure(country: Country): Promise<CatalogRun> {
    const flight = this.#flights.get(country);
    if (flight) return flight;
    const started = this.#ensure(country).finally(() => { this.#flights.delete(country); });
    this.#flights.set(country, started);
    return started;
  }

  /** Tous les pays d'avance : un visiteur sans compte voit déjà une liste. */
  async prepareAll(): Promise<void> {
    for (const country of ALL_COUNTRIES) await this.ensure(country);
  }

  async #ensure(country: Country): Promise<CatalogRun> {
    const now = this.#now();
    const last = await lastRun(this.#pool, country);
    if (last && last.collectedAt >= lastDue(now)) return last;
    return this.#generate(country, now);
  }

  #entry(game: DemoGame, country: Country, discountPct: number, endsAt: Date | null): CatalogEntry {
    return {
      deal: { appid: game.appid, name: nameOf(game, country), discountPct, endsAt, ...priceOf(country, game.baseEurCents, discountPct) },
      info: infoOf(game, this.#coverBase),
    };
  }

  async #generate(country: Country, now: Date): Promise<CatalogRun> {
    const pool = this.#pool;
    const week = weekStart(parisDate(now));
    await this.#saveTags(now);
    await saveInfos(pool, this.#games.map((g) => infoOf(g, this.#coverBase)), now);
    await this.#pastWeeks(country, week);

    // La semaine en cours est refaite à neuf : deux relevés, pour que « Nouveau » et « terminée » existent.
    await pool.query("DELETE FROM catalog_games WHERE country = $1 AND week_start = $2", [country, week]);
    await pool.query("DELETE FROM catalog_runs WHERE country = $1 AND week_start = $2", [country, week]);
    const current = this.#games.map((game) => ({ game, state: weekState(game, 0) })).filter((x) => x.state.onSale);
    const entry = ({ game, state }: (typeof current)[number]) =>
      this.#entry(game, country, state.discountPct, endsAtOf(state.ending, now));
    await saveCatalogRun(pool, {
      country, now: new Date(now.getTime() - 60_000), endedAppids: [],
      entries: current.filter((x) => !x.state.isNew).map(entry),
    });
    return saveCatalogRun(pool, {
      country, now,
      entries: current.filter((x) => x.state.ending !== "ended").map(entry),
      endedAppids: current.filter((x) => x.state.ending === "ended").map((x) => x.game.appid),
    });
  }

  /** L'historique : une semaine entière à la fois, créée une seule fois (les semaines passées ne changent plus). */
  async #pastWeeks(country: Country, currentWeek: string): Promise<void> {
    const weeks = FULL_HISTORY.includes(country) ? DEMO_PAST_WEEKS : SHORT_HISTORY_WEEKS;
    for (let k = 1; k <= weeks; k++) {
      const monday = new Date(Date.parse(`${currentWeek}T00:00:00Z`) - k * 7 * DAY_MS);
      const week = monday.toISOString().slice(0, 10);
      const { rows } = await this.#pool.query(
        "SELECT 1 FROM catalog_runs WHERE country = $1 AND week_start = $2 LIMIT 1", [country, week]);
      if (rows.length > 0) continue;
      const wednesday = new Date(monday.getTime() + 2 * DAY_MS + 12 * 3_600_000);
      const sunday = new Date(monday.getTime() + 6 * DAY_MS + 17 * 3_600_000);
      const entries = this.#games
        .map((game) => ({ game, state: weekState(game, k) })).filter((x) => x.state.onSale)
        .map(({ game, state }) => this.#entry(game, country, state.discountPct, sunday));
      await saveCatalogRun(this.#pool, { country, now: wednesday, entries, endedAppids: [] });
    }
  }

  /** Étiquettes et noms de jeux dans les 30 langues, comme les relevés de la production (fr et en viennent de `data.ts`, les autres de `langues.ts`). */
  async #saveTags(now: Date): Promise<void> {
    const pool = this.#pool;
    const languages = [...new Set([...Object.values(COUNTRIES), ...LOCALES.map((l) => l.steam)])];
    for (const language of languages) {
      const names = DEMO_TAGS.map((t) => (language === "french" ? t.fr : t.en));
      const locale = LOCALES.find((l) => l.steam === language);
      const texts = locale ? demoLangue(locale.code) : undefined;
      await pool.query(
        `INSERT INTO tags (language, id, name, read_at)
         SELECT $1, x.id, x.name, $4 FROM unnest($2::int[], $3::text[]) AS x(id, name)
         ON CONFLICT (language, id) DO UPDATE SET name = EXCLUDED.name, read_at = EXCLUDED.read_at`,
        [language, DEMO_TAGS.map((t) => t.id), texts ? texts.tags : names, now]);
      if (!locale) continue;
      const gameNames = this.#games.map((g) =>
        language === "french" ? g.nameFr : texts ? nomDansLangue(texts, g.index % 10, Math.floor(g.index / 10)) : g.nameEn);
      await pool.query(
        `INSERT INTO game_names (appid, language, name, read_at)
         SELECT x.appid, $1, x.name, $4 FROM unnest($2::int[], $3::text[]) AS x(appid, name)
         ON CONFLICT (appid, language) DO UPDATE SET name = EXCLUDED.name, read_at = EXCLUDED.read_at`,
        [language, this.#games.map((g) => g.appid), gameNames, now]);
    }
  }
}
