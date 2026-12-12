/** Lance les collectes dues, une à la fois. L'état est lu en base : un redémarrage ne perd rien. */
import type pg from "pg";
import { ALL_COUNTRIES, collectOffsetMs } from "../catalog/constants.ts";
import { lastDue } from "../selection/week.ts";

const RETRY_DELAY_MS = 3_600_000;

/**
 * Comptes actifs sans liste depuis le dernier créneau de leur pays (5 h plus un décalage propre au pays).
 * Par défaut, ceux qui ont échoué depuis moins d'une heure attendent.
 */
export async function dueAccounts(
  pool: pg.Pool,
  now: Date,
  { only = null, afterFailure = false }: { only?: number | null; afterFailure?: boolean } = {},
): Promise<number[]> {
  const slots = ALL_COUNTRIES.map((country) => lastDue(now, collectOffsetMs(country)));
  const { rows } = await pool.query(
    `SELECT a.id FROM accounts a
     JOIN unnest($1::text[], $5::timestamptz[]) AS slot(country, due) ON slot.country = a.country
     WHERE a.disabled_at IS NULL AND ($3::bigint IS NULL OR a.id = $3)
       AND NOT EXISTS (SELECT 1 FROM collections c WHERE c.account_id = a.id AND c.collected_at >= slot.due)
       AND ($4 OR NOT EXISTS (SELECT 1 FROM collection_failures f WHERE f.account_id = a.id AND f.failed_at > $2))
     ORDER BY a.id`,
    [ALL_COUNTRIES, new Date(now.getTime() - RETRY_DELAY_MS), only, afterFailure, slots]);
  return rows.map((r) => r.id);
}

export interface SchedulerOptions {
  pool: pg.Pool;
  collect(accountId: number): Promise<unknown>;
  /** Prépare ce qui sert à classer les comptes (le catalogue) ; appelée avant chaque recherche de comptes dus. */
  catalogs?(): Promise<void>;
  /** Envoie les résumés d'alertes dus ; appelée à chaque tour, juste après `catalogs`. */
  digests?(): Promise<void>;
  /** Nettoie les tables périmées ; appelée à chaque tour (elle limite elle-même sa fréquence). */
  housekeeping?(): Promise<void>;
  /** Une collecte de compte vient de réussir (pas de signal après un échec constaté). */
  onCollected?(accountId: number): void;
  now(): Date;
  log(line: string): void;
}

export class Scheduler {
  readonly #options: SchedulerOptions;
  /** Comptes en attente ; la valeur dit si un échec récent peut être ignoré. */
  readonly #queue = new Map<number, boolean>();
  #worker: Promise<void> | null = null;
  #timer: NodeJS.Timeout | null = null;
  #stopped = false;

  constructor(options: SchedulerOptions) {
    this.#options = options;
  }

  #report(what: string, error: unknown) {
    this.#options.log(`${what} (${error instanceof Error ? error.name : "erreur inconnue"})`);
  }

  async tick(): Promise<void> {
    try {
      await this.#options.catalogs?.();
    } catch (error) {
      this.#report("collecte du catalogue en échec", error);
    }
    try {
      await this.#options.digests?.();
    } catch (error) {
      this.#report("envoi des résumés en échec", error);
    }
    try {
      await this.#options.housekeeping?.();
    } catch (error) {
      this.#report("nettoyage de la base en échec", error);
    }
    try {
      for (const id of await dueAccounts(this.#options.pool, this.#options.now())) {
        if (!this.#queue.has(id)) this.#queue.set(id, false);
      }
    } catch (error) {
      this.#report("recherche des comptes à collecter en échec", error);
    }
    await this.#work();
  }

  collectSoon(accountId: number): void {
    this.#queue.set(accountId, true);
    void this.#work();
  }

  #work(): Promise<void> {
    this.#worker ??= this.#drain().finally(() => { this.#worker = null; });
    return this.#worker;
  }

  async #drain(): Promise<void> {
    // Une première attente garantit que #worker est posé avant la fin du travail.
    await null;
    while (!this.#stopped) {
      const next = this.#queue.entries().next().value;
      if (!next) return;
      const [id, afterFailure] = next;
      this.#queue.delete(id);
      try {
        // Revérifié au dernier moment : le compte a pu être collecté pendant l'attente.
        const due = await dueAccounts(this.#options.pool, this.#options.now(), { only: id, afterFailure });
        if (due.length > 0) {
          const result = await this.#options.collect(id);
          if ((result as { status?: unknown } | null | undefined)?.status !== "failed") this.#options.onCollected?.(id);
        }
      } catch (error) {
        this.#report(`collecte du compte ${id} en échec`, error);
      }
    }
  }

  start(intervalMs = 60_000): void {
    this.#stopped = false;
    this.#timer = setInterval(() => void this.tick(), intervalMs);
    void this.tick();
  }

  /** Attend la collecte en cours ; avec `drain`, toute la file. */
  async stop({ drain = false }: { drain?: boolean } = {}): Promise<void> {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    if (!drain) this.#stopped = true;
    await this.#worker;
    this.#stopped = true;
  }
}
