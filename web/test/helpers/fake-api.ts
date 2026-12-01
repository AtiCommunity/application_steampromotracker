import type { Api, ApiResult, ClientError } from "../../src/api/client.ts";

export const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });
export const fail = (error: ClientError, status = 400): ApiResult<never> => ({ ok: false, error, status });
export const offline = fail("offline", 0);
export const expired = fail("not_signed_in", 401);

export type Answer = ApiResult<unknown> | ApiResult<unknown>[];

/**
 * Fausse API. Une liste de réponses est consommée dans l'ordre, la dernière restant en place ;
 * une route non prévue fait échouer le test.
 */
export function fakeApi(routes: Record<string, Answer>) {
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
