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
  expect(seen[0]).toEqual(["/api/logout", { method: "POST" }]);
});

test("avec un corps, il part en JSON", async () => {
  const { api, seen } = respond('{"ok":true}');
  await api("POST", "/api/signup", { code: "abc" });
  expect(seen[0]![1]).toEqual({ method: "POST", headers: { "content-type": "application/json" }, body: '{"code":"abc"}' });
});

test("réussite, refus connu et statut", async () => {
  expect(await respond('{"a":1}').api("GET", "/x")).toEqual({ ok: true, data: { a: 1 } });
  expect(await respond('{"error":"invalid_code"}', 400).api("GET", "/x"))
    .toEqual({ ok: false, error: "invalid_code", status: 400 });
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
