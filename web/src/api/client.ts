import type { ApiErrorCode } from "../../../server/src/api.ts";

export type ClientError = ApiErrorCode | "offline" | "unreachable";
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ClientError; status: number };
export type Api = <T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown,
) => Promise<ApiResult<T>>;

export function createApi(fetchFn: typeof fetch): Api {
  return async <T>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> => {
    let response: Response;
    try {
      // Sans corps, pas d'en-tête de type : le serveur refuserait un corps JSON vide.
      response = await fetchFn(url, {
        method,
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
    } catch {
      return { ok: false, error: "offline", status: 0 };
    }
    const data: unknown = await response.json().catch(() => undefined);
    if (response.ok && data !== undefined) return { ok: true, data: data as T };
    const code = (data as { error?: unknown } | null | undefined)?.error;
    // Ni réponse attendue ni refus de l'application : proxy, portail ou serveur en panne.
    return { ok: false, error: typeof code === "string" ? code as ApiErrorCode : "unreachable", status: response.status };
  };
}
