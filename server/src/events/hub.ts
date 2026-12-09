/** Diffuse de petits signaux aux pages ouvertes (un seul processus : tout est en mémoire). */
export type LiveEvent =
  | { type: "collected" }
  | { type: "account"; scope: "marks" | "profile" | "interests" | "foryou" };

export interface SubscribeOptions {
  /** Identifiant aléatoire de la page : sert à ne pas lui renvoyer ses propres changements. */
  originId?: string | undefined;
  /** Appelée quand le diffuseur ferme le flux (arrêt du serveur, flux trop ancien). */
  onClose?: () => void;
}

interface Subscriber extends SubscribeOptions {
  listener: (event: LiveEvent) => void;
  accountId: number | null;
}

export class EventHub {
  readonly #subscribers = new Set<Subscriber>();

  get size(): number {
    return this.#subscribers.size;
  }

  subscribe(listener: (event: LiveEvent) => void, accountId: number | null, options: SubscribeOptions = {}): () => void {
    const subscriber: Subscriber = { listener, accountId, ...options };
    this.#subscribers.add(subscriber);
    return () => void this.#subscribers.delete(subscriber);
  }

  /** Sans `accountId` : tous les abonnés ; sinon seulement ceux de ce compte (hors page d'origine). */
  publish(event: LiveEvent, accountId: number | null = null, exceptOrigin?: string): void {
    for (const subscriber of [...this.#subscribers]) {
      if (accountId !== null && subscriber.accountId !== accountId) continue;
      if (exceptOrigin !== undefined && subscriber.originId === exceptOrigin) continue;
      try {
        subscriber.listener(event);
      } catch {
        // Un abonné défaillant ne doit pas priver les autres.
      }
    }
  }

  /** Les plus anciens flux d'un compte au-delà de `keep` sont fermés. */
  trim(accountId: number, keep: number): void {
    const mineAll = [...this.#subscribers].filter((s) => s.accountId === accountId);
    for (const old of mineAll.slice(0, Math.max(0, mineAll.length - keep))) {
      this.#subscribers.delete(old);
      old.onClose?.();
    }
  }

  closeAll(): void {
    const all = [...this.#subscribers];
    this.#subscribers.clear();
    for (const subscriber of all) subscriber.onClose?.();
  }
}
