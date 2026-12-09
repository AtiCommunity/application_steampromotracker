import type { Api, ApiResult, ClientError } from "../../src/api/client.ts";

export const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });
export const fail = (error: ClientError, status = 400): ApiResult<never> => ({ ok: false, error, status });
export const offline = fail("offline", 0);
export const expired = fail("not_signed_in", 401);

/** Retient la réponse d'une route jusqu'à `release()`, pour jouer un réseau lent. */
export function hold(api: Api, route: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const held: Api = async <T>(method: Parameters<Api>[0], url: string, body?: unknown) => {
    const result = await api<T>(method, url, body);
    if (`${method} ${url}` === route) await gate;
    return result;
  };
  return { api: held, release };
}

export type Answer = ApiResult<unknown> | ApiResult<unknown>[];

/**
 * Fausse API. Une liste de réponses est consommée dans l'ordre, la dernière restant en place ;
 * une route non prévue fait échouer le test.
 */
export function fakeApi(given: Record<string, Answer>) {
  // La liste des envies du moment se charge dès l'ouverture des Réglages : vide par défaut.
  const routes: Record<string, Answer> = { "GET /api/me/interests": { ok: true, data: { detected: [], pinned: [], dropped: [] } } as ApiResult<unknown>, ...given };
  const calls: { route: string; body: unknown }[] = [];
  const api: Api = async <T>(method: string, url: string, body?: unknown) => {
    const route = `${method} ${url}`;
    calls.push({ route, body });
    const answer = routes[route];
    if (!answer) throw new Error(`route non prévue : ${route}`);
    const next = Array.isArray(answer) ? (answer.length > 1 ? answer.shift()! : answer[0]!) : answer;
    return next as ApiResult<T>;
  };
  return { api, calls, routes, names: () => calls.map((c) => c.route) };
}
