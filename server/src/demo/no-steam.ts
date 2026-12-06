/** Mode démo : aucun appel à l'API de Steam. Toute lecture échoue aussitôt, comme une panne de Steam. */
import { SteamUnavailable } from "../steam/errors.ts";
import type { JsonGetter } from "../steam/http.ts";

export class NoSteam implements JsonGetter {
  getJson(): Promise<Record<string, unknown>> {
    return Promise.reject(new SteamUnavailable("mode démo : aucun appel à Steam"));
  }
}
