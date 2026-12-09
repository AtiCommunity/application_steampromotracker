/** Recalcul différé de « Pour vous » : les gestes rapprochés d'un compte ne lancent qu'un calcul, jamais deux à la fois. */
export interface RescorerOptions {
  /** Le calcul d'un compte (sans Steam) ; vrai s'il a changé le classement. */
  run(accountId: number): Promise<boolean>;
  /** Attente après le dernier geste avant de calculer. */
  delayMs: number;
  /** Le classement du compte vient de changer. */
  onDone(accountId: number): void;
  log(line: string): void;
}

export class Rescorer {
  readonly #options: RescorerOptions;
  readonly #timers = new Map<number, NodeJS.Timeout>();
  readonly #running = new Map<number, Promise<void>>();
  /** Un geste est arrivé pendant un calcul : il en faudra un autre juste après. */
  readonly #again = new Set<number>();
  #stopped = false;

  constructor(options: RescorerOptions) {
    this.#options = options;
  }

  /** Un geste du compte (♥, masquage, envies) : le calcul part après `delayMs` de calme. */
  request(accountId: number): void {
    if (this.#stopped) return;
    clearTimeout(this.#timers.get(accountId));
    const timer = setTimeout(() => {
      this.#timers.delete(accountId);
      this.#start(accountId);
    }, this.#options.delayMs);
    timer.unref();
    this.#timers.set(accountId, timer);
  }

  #start(accountId: number): void {
    if (this.#stopped) return;
    if (this.#running.has(accountId)) {
      this.#again.add(accountId);
      return;
    }
    const job = this.#options.run(accountId).then(
      (changed) => { if (changed) this.#options.onDone(accountId); },
      (error) => this.#options.log(`recalcul « Pour vous » du compte ${accountId} en échec (${error instanceof Error ? error.name : "erreur inconnue"})`),
    ).finally(() => {
      this.#running.delete(accountId);
      if (this.#again.delete(accountId)) this.#start(accountId);
    });
    this.#running.set(accountId, job);
  }

  /** Arrêt du serveur : les calculs en attente sont abandonnés, celui en cours se termine. */
  async stop(): Promise<void> {
    this.#stopped = true;
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
    this.#again.clear();
    await Promise.all(this.#running.values());
  }
}
