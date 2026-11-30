import { describe, expect, test, vi } from "vitest";
import { inspect } from "node:util";
import { SteamError, SteamFormatError, SteamKeyRejected, SteamUnavailable } from "../src/steam/errors.ts";
import { SteamHttp, type FetchLike } from "../src/steam/http.ts";

const URL_ = "https://api.steampowered.com/x";
const KEY = "SECRET123";

function client(fetch: FetchLike, waits: number[] = []) {
  return new SteamHttp({ fetch, env: {}, sleep: async (ms) => void waits.push(ms) });
}
async function failure(promise: Promise<unknown>): Promise<Error> {
  return promise.then(() => { throw new Error("aucune erreur"); }, (e: Error) => e);
}
function assertSafe(error: Error) {
  expect(inspect(error, { depth: 10 })).not.toContain(KEY);
  expect(inspect(error, { depth: 10 })).not.toContain("api.steampowered.com");
  expect(error.cause).toBeUndefined();
}

test.each([429, 500, 503])("statut %i : trois essais puis SteamUnavailable", async (status) => {
  const waits: number[] = [];
  const fetch = vi.fn(async () => new Response("", { status }));
  const error = await failure(client(fetch, waits).getJson(URL_, { key: KEY }));
  expect(error).toBeInstanceOf(SteamUnavailable);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(waits).toEqual([1000, 2000]);
  assertSafe(error);
});

test.each(["TypeError", "TimeoutError"])("%s puis succès", async (name) => {
  const fetch = vi.fn()
    .mockRejectedValueOnce(Object.assign(new Error(`${URL_}?key=${KEY}`), { name }))
    .mockResolvedValueOnce(Response.json({ ok: 1 }));
  expect(await client(fetch).getJson(URL_, { key: KEY })).toEqual({ ok: 1 });
});

test("coupure pendant la lecture du corps : nouvel essai, erreur sans clé", async () => {
  const fetch = vi.fn(async () => new Response(new ReadableStream({
    start(c) { c.error(new TypeError(`${URL_}?key=${KEY}`)); },
  })));
  const error = await failure(client(fetch).getJson(URL_, { key: KEY }));
  expect(error).toBeInstanceOf(SteamUnavailable);
  expect(fetch).toHaveBeenCalledTimes(3);
  assertSafe(error);
});

test("toute autre erreur devient SteamError, sans nouvel essai ni URL", async () => {
  const fetch = vi.fn().mockRejectedValue(new RangeError(`${URL_}?key=${KEY}`));
  const error = await failure(client(fetch).getJson(URL_, { key: KEY }));
  expect(error.constructor).toBe(SteamError);
  expect(fetch).toHaveBeenCalledTimes(1);
  assertSafe(error);
});

test("adresse invalide : SteamError sans l'adresse", async () => {
  const error = await failure(client(vi.fn()).getJson(`http://[mauvais?key=${KEY}`, {}));
  expect(error).toBeInstanceOf(SteamError);
  assertSafe(error);
});

test.each([401, 403])("statut %i : clé refusée, sans nouvel essai", async (status) => {
  const fetch = vi.fn(async () => new Response("", { status }));
  await expect(client(fetch).getJson(URL_, { key: KEY })).rejects.toBeInstanceOf(SteamKeyRejected);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([302, 404])("statut %i : SteamError sans nouvel essai", async (status) => {
  const fetch = vi.fn(async () => new Response(null, { status }));
  const error = await failure(client(fetch).getJson(URL_, { key: KEY }));
  expect(error.constructor).toBe(SteamError);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("les redirections ne sont pas suivies, le délai est posé, les paramètres sont encodés", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({}));
  await client(fetch).getJson(URL_, { key: KEY, input_json: '{"a":"&"}' });
  const [url, init] = fetch.mock.calls[0]!;
  expect(new URL(url).searchParams.get("input_json")).toBe('{"a":"&"}');
  expect(init.redirect).toBe("manual");
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

test.each(["<html>SECRET123", "[1]", "null"])("corps inattendu %s", async (body) => {
  const error = await failure(client(async () => new Response(body)).getJson(URL_, { key: KEY }));
  expect(error).toBeInstanceOf(SteamFormatError);
  assertSafe(error);
});

describe("NODE_DEBUG afficherait la clé", () => {
  test.each(["fetch", "undici", "*", "http"])("NODE_DEBUG=%s : refus de démarrer", (value) => {
    expect(() => new SteamHttp({ env: { NODE_DEBUG: value } })).toThrow(/NODE_DEBUG/);
  });
  test("NODE_DEBUG vide : accepté", () => {
    expect(() => new SteamHttp({ env: { NODE_DEBUG: "" } })).not.toThrow();
  });
});
