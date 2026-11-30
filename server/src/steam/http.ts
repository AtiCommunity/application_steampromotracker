import { SteamError, SteamFormatError, SteamKeyRejected, SteamUnavailable } from "./errors.ts";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface JsonGetter {
  getJson(url: string, params: Record<string, string>): Promise<Record<string, unknown>>;
}

export interface SteamHttpOptions {
  fetch?: FetchLike;
  attempts?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  env?: Record<string, string | undefined>;
}

const RETRYABLE_ERRORS = ["TypeError", "TimeoutError", "AbortError"];

// Les erreurs de fetch et de JSON.parse peuvent recopier l'URL (donc la clé) ou le
// corps : chaque erreur levée ici est neuve, sans « cause » ni message d'origine.
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "erreur inconnue";
}

export class SteamHttp implements JsonGetter {
  readonly #fetch: FetchLike;
  readonly #attempts: number;
  readonly #timeoutMs: number;
  readonly #sleep: (ms: number) => Promise<void>;

  constructor(options: SteamHttpOptions = {}) {
    // NODE_DEBUG peut faire écrire par Node l'adresse complète des requêtes.
    // Les jokers rendent toute liste de noms contournable : aucune valeur n'est admise.
    if ((options.env ?? process.env)["NODE_DEBUG"]) {
      throw new SteamError(
        "la variable NODE_DEBUG est définie et pourrait afficher la clé : supprimez-la puis relancez",
      );
    }
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#attempts = options.attempts ?? 3;
    this.#timeoutMs = options.timeoutMs ?? 20000;
    this.#sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async getJson(url: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const target = buildUrl(url, params);
    let reason = "aucun essai";
    for (let attempt = 0; attempt < this.#attempts; attempt++) {
      if (attempt > 0) await this.#sleep(1000 * 2 ** (attempt - 1));
      let status: number;
      let text = "";
      try {
        const response = await this.#fetch(target, {
          // Une redirection suivie pourrait emporter la clé vers une autre adresse.
          redirect: "manual",
          signal: AbortSignal.timeout(this.#timeoutMs),
        });
        status = response.status;
        if (status === 200) text = await response.text();
        else await response.body?.cancel();
      } catch (error) {
        reason = errorName(error);
        if (RETRYABLE_ERRORS.includes(reason)) continue;
        throw new SteamError(`requête en échec (${reason})`);
      }
      if (status === 429 || status >= 500) {
        reason = `statut ${status}`;
        continue;
      }
      if (status === 401 || status === 403) throw new SteamKeyRejected(`clé refusée (statut ${status})`);
      if (status !== 200) throw new SteamError(`réponse inattendue (statut ${status})`);
      return parseObject(text);
    }
    throw new SteamUnavailable(`Steam indisponible après ${this.#attempts} essais (${reason})`);
  }
}

function buildUrl(url: string, params: Record<string, string>): string {
  try {
    const target = new URL(url);
    for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value);
    return target.href;
  } catch {
    throw new SteamError("adresse de requête invalide");
  }
}

function parseObject(text: string): Record<string, unknown> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SteamFormatError("réponse qui n'est pas du JSON");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new SteamFormatError("réponse JSON qui n'est pas un objet");
  }
  return data as Record<string, unknown>;
}
