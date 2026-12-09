import { expect, test, vi } from "vitest";
import { createApi } from "../src/api/client.ts";

const respond = (body: string, status = 200) => {
  const seen: [string, RequestInit][] = [];
  const api = createApi((async (url: string, init: RequestInit) => {
    seen.push([url, init]);
    return new Response(body, { status });
  }) as typeof fetch);
  return { api, seen };
};

test("sans corps, aucun en-tête de type (Fastify refuse un corps JSON vide)", async () => {
  const { api, seen } = respond('{"ok":true}');
  await api("POST", "/api/logout");
  expect(seen[0]).toEqual(["/api/logout", { method: "POST", headers: { "x-live-id": expect.any(String) }, signal: expect.any(AbortSignal) }]);
});

test("avec un corps, il part en JSON", async () => {
  const { api, seen } = respond('{"ok":true}');
  await api("POST", "/api/x", { name: "abc" });
  expect(seen[0]![1]).toEqual({ method: "POST", headers: { "content-type": "application/json", "x-live-id": expect.any(String) }, body: '{"name":"abc"}',
    signal: expect.any(AbortSignal) });
});

test("réussite, refus connu et statut", async () => {
  expect(await respond('{"a":1}').api("GET", "/x")).toEqual({ ok: true, data: { a: 1 } });
  expect(await respond('{"error":"invalid_request"}', 400).api("GET", "/x"))
    .toEqual({ ok: false, error: "invalid_request", status: 400 });
});

test("204 sans corps (suivre, masquer) : réussite", async () => {
  const api = createApi((async () => new Response(null, { status: 204 })) as typeof fetch);
  expect(await api("PUT", "/x", { mark: "hide" })).toEqual({ ok: true, data: undefined });
});

test("réseau coupé : offline", async () => {
  const api = createApi((async () => { throw new TypeError("coupé"); }) as typeof fetch);
  expect(await api("GET", "/x")).toEqual({ ok: false, error: "offline", status: 0 });
});

test.each([
  ["<html>Bad gateway</html>", 502], ["<html>portail</html>", 200], ['{"autre":1}', 503], ["null", 500],
])("réponse qui ne vient pas de l'application (%s, %i) : unreachable", async (body, status) => {
  expect(await respond(body, status).api("GET", "/x")).toEqual({ ok: false, error: "unreachable", status });
});

test("rien n'est écrit dans la console", async () => {
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((n) => vi.spyOn(console, n));
  await respond("<html>", 502).api("PUT", "/api/me/steam-key", { key: "x" });
  await createApi((async () => { throw new TypeError("x"); }) as typeof fetch)("PUT", "/api/me/steam-key", { key: "x" });
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

/** Réseau bloqué : ne répond jamais, et ne rend la main que si la requête est abandonnée. */
const stalled = ((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
  init.signal?.addEventListener("abort", () => reject(new DOMException("abandon", "AbortError")));
})) as typeof fetch;

test.each([["GET", 8000], ["POST", 15000]] as const)(
  "%s sans réponse : hors connexion après %i ms", async (method, delay) => {
    vi.useFakeTimers();
    try {
      let result: unknown;
      void createApi(stalled)(method, "/api/me").then((r) => { result = r; });
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toEqual({ ok: false, error: "offline", status: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

test("en-têtes reçus mais corps bloqué : hors connexion aussi", async () => {
  vi.useFakeTimers();
  try {
    const api = createApi((async (_url: string, init: RequestInit) => ({
      ok: true, status: 200,
      json: () => new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("abandon", "AbortError")));
      }),
    })) as unknown as typeof fetch);
    let result: unknown;
    void api("GET", "/api/me").then((r) => { result = r; });
    await vi.advanceTimersByTimeAsync(8000);
    expect(result).toEqual({ ok: false, error: "offline", status: 0 });
  } finally {
    vi.useRealTimers();
  }
});
