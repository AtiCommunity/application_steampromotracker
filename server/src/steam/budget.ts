/**
 * Budget d'appels à Steam, partagé par tous les collecteurs : un plafond par jour (UTC), bien sous la limite de Steam
 * (100 000 appels par clé et par jour). Chaque appel est compté, avec son usage ; le compteur est en base, donc un
 * redémarrage ne le remet pas à zéro. Un usage de priorité basse (ex. les noms de jeux par langue) s'arrête dès que la
 * moitié du plafond est entamée, ce qui garde le reste au catalogue des devises et aux comptes.
 */
import type pg from "pg";
import { SteamUnavailable } from "./errors.ts";
import type { JsonGetter } from "./http.ts";

export type Priority = "high" | "low";

/** Le plafond du jour est atteint pour cette priorité : l'appel n'est pas fait. */
export class SteamBudgetExhausted extends SteamUnavailable {
  override name = "SteamBudgetExhausted";
}

/** Plafond par défaut : bien sous les 100 000 appels par jour de Steam, même avec les reprises sur erreur. */
export const DEFAULT_DAILY_CALLS = 30_000;
/** Part du plafond à partir de laquelle un usage de priorité basse s'arrête. */
export const LOW_PRIORITY_SHARE = 0.5;

export interface BudgetOptions {
  pool: pg.Pool;
  now(): Date;
  dailyLimit?: number;
  log?(line: string): void;
}

export function parseDailyLimit(raw: string | undefined): number {
  const value = Number((raw ?? "").trim());
  return Number.isInteger(value) && value >= 100 ? value : DEFAULT_DAILY_CALLS;
}

export class SteamBudget {
  readonly #pool: pg.Pool;
  readonly #now: () => Date;
  readonly #log: (line: string) => void;
  readonly limit: number;
  /** Seuils déjà annoncés dans le journal aujourd'hui, pour ne pas répéter. */
  #announced = new Set<string>();
  #announcedDay = "";

  constructor(options: BudgetOptions) {
    this.#pool = options.pool;
    this.#now = options.now;
    this.#log = options.log ?? (() => {});
    this.limit = options.dailyLimit ?? DEFAULT_DAILY_CALLS;
  }

  #day(): string {
    return this.#now().toISOString().slice(0, 10);
  }

  /** Appels déjà faits aujourd'hui. */
  async used(): Promise<number> {
    const { rows } = await this.#pool.query("SELECT COALESCE(sum(calls), 0)::int AS n FROM steam_calls WHERE day = $1", [this.#day()]);
    return rows[0].n;
  }

  /** Réserve un appel ; lève `SteamBudgetExhausted` si le plafond de cette priorité est atteint. */
  async take(kind: string, priority: Priority): Promise<void> {
    const day = this.#day();
    if (day !== this.#announcedDay) { this.#announced.clear(); this.#announcedDay = day; }
    const used = await this.used();
    const ceiling = Math.floor(this.limit * (priority === "low" ? LOW_PRIORITY_SHARE : 1));
    if (used >= ceiling) {
      this.#announce(`stop-${priority}`, `budget Steam : plafond ${priority === "low" ? "des usages secondaires" : "du jour"} atteint (${used}/${this.limit}), appels suspendus jusqu'à demain`);
      throw new SteamBudgetExhausted("budget d'appels à Steam atteint pour aujourd'hui");
    }
    await this.#pool.query(
      `INSERT INTO steam_calls (day, kind, calls) VALUES ($1, $2, 1)
       ON CONFLICT (day, kind) DO UPDATE SET calls = steam_calls.calls + 1`, [day, kind]);
    for (const share of [0.5, 0.8]) {
      if (used + 1 >= this.limit * share) this.#announce(`at-${share}`, `budget Steam : ${Math.round(share * 100)} % du plafond du jour (${used + 1}/${this.limit})`);
    }
  }

  #announce(key: string, line: string): void {
    if (this.#announced.has(key)) return;
    this.#announced.add(key);
    this.#log(line);
  }

  /** Un accès à Steam qui passe par le budget, pour un usage et une priorité donnés. */
  wrap(inner: JsonGetter, kind: string, priority: Priority = "high"): JsonGetter {
    return {
      getJson: async (url, params) => {
        await this.take(kind, priority);
        return inner.getJson(url, params);
      },
    };
  }

  /** Les derniers jours, du plus récent au plus ancien, par usage (commande d'administration). */
  async history(days = 7): Promise<{ day: string; kind: string; calls: number }[]> {
    const { rows } = await this.#pool.query(
      `SELECT to_char(day, 'YYYY-MM-DD') AS day, kind, calls FROM steam_calls
       WHERE day > $1::date - $2::int ORDER BY day DESC, kind`, [this.#day(), days]);
    return rows;
  }
}
