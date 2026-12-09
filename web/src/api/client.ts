import type { ApiErrorCode } from "../../../server/src/api.ts";
import { observeServerDate } from "../data/clock.ts";
import { LIVE_ID } from "../data/useLive.ts";

export type ClientError = ApiErrorCode | "offline" | "unreachable";
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ClientError; status: number };
export type Api = <T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown,
) => Promise<ApiResult<T>>;

/** Au-delà, le réseau est tenu pour absent. Les écritures attendent plus : un essai de notification prend jusqu'à 10 s. */
const READ_MS = 8000;
const WRITE_MS = 15_000;

export function createApi(fetchFn: typeof fetch): Api {
  return async <T>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> => {
    // Un minuteur plutôt qu'AbortSignal.timeout, absent de navigateurs encore en service.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), method === "GET" ? READ_MS : WRITE_MS);
    let response: Response;
    let data: unknown;
    try {
      // Sans corps, pas d'en-tête de type : le serveur refuserait un corps JSON vide.
      response = await fetchFn(url, {
        method,
        signal: abort.signal,
        // Une écriture dit de quelle page elle vient : le serveur ne lui renvoie pas son propre changement.
        ...(body === undefined && method === "GET" ? {} : {
          headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), "x-live-id": LIVE_ID },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      });
      observeServerDate(response.headers?.get("date") ?? null);
      data = await response.json().catch(() => undefined);
    } catch {
      return { ok: false, error: "offline", status: 0 };
    } finally {
      clearTimeout(timer);
    }
    if (abort.signal.aborted) return { ok: false, error: "offline", status: 0 };
    // 204 : une réussite sans corps (suivre, masquer).
    if (response.ok && (data !== undefined || response.status === 204)) return { ok: true, data: data as T };
    const code = (data as { error?: unknown } | null | undefined)?.error;
    // Ni réponse attendue ni refus de l'application : proxy, portail ou serveur en panne.
    return { ok: false, error: typeof code === "string" ? code as ApiErrorCode : "unreachable", status: response.status };
  };
}
