import { expect, test } from "vitest";
import { loginUrl, STEAM_OPENID, verifyCallback } from "../src/auth/openid.ts";
import type { FetchLike } from "../src/steam/http.ts";
import { callbackQuery, fakeSteam, STEAMID } from "./helpers/openid.ts";

const baseUrl = new URL("https://soldes.exemple.test");
const NOW = new Date("2026-12-01T10:00:00Z");
const good = () => callbackQuery(baseUrl, "etat", NOW);

function verify(query: Record<string, unknown>, over: { state?: string | undefined; fetch?: FetchLike } = {}) {
  return verifyCallback({
    query, baseUrl, state: "state" in over ? over.state : "etat",
    fetch: over.fetch ?? fakeSteam().fetch, useNonce: async () => true, now: NOW,
  });
}

test("adresse de connexion", () => {
  const url = new URL(loginUrl(baseUrl, "etat"));
  expect(url.origin + url.pathname).toBe(STEAM_OPENID);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.return_to": "https://soldes.exemple.test/api/auth/steam/callback?state=etat",
    "openid.realm": "https://soldes.exemple.test",
  });
});

test("réponse valide, vérifiée auprès de Steam et de lui seul", async () => {
  const steam = fakeSteam();
  expect(await verify(good(), { fetch: steam.fetch })).toEqual({ ok: true, steamid: STEAMID });
  expect(steam.calls).toHaveLength(1);
  const { url, init } = steam.calls[0]!;
  expect([url, init.method, init.redirect]).toEqual([STEAM_OPENID, "POST", "manual"]);
  const sent = Object.fromEntries(new URLSearchParams(String(init.body)));
  const { state: _, ...openid } = good();
  expect(sent).toEqual({ ...openid, "openid.mode": "check_authentication" });
});

const other = (name: string, value: string | string[]) => ({ ...good(), [name]: value });

test.each<[string, Record<string, unknown>]>([
  ["mode", other("openid.mode", "cancel")],
  ["op_endpoint", other("openid.op_endpoint", "https://exemple.test/openid/login")],
  ["return_to : hôte", other("openid.return_to", "https://autre.test/api/auth/steam/callback?state=etat")],
  ["return_to : chemin", other("openid.return_to", "https://soldes.exemple.test/autre?state=etat")],
  ["return_to : état", other("openid.return_to", "https://soldes.exemple.test/api/auth/steam/callback?state=x")],
  ["état différent du cookie", other("state", "x")],
  ["claimed_id : autre site", other("openid.claimed_id", `https://exemple.test/openid/id/${STEAMID}`)],
  ["claimed_id : trop court", { ...other("openid.claimed_id", "https://steamcommunity.com/openid/id/1"),
    "openid.identity": "https://steamcommunity.com/openid/id/1" }],
  ["identity", other("openid.identity", "https://steamcommunity.com/openid/id/76561197960287931")],
  ["nonce ancien", other("openid.response_nonce", "2026-12-01T09:54:59Zx")],
  ["nonce futur", other("openid.response_nonce", "2026-12-01T10:05:01Zx")],
  ["nonce illisible", other("openid.response_nonce", "hier")],
  ["paramètre répété", other("openid.sig", ["a", "b"])],
  ...["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce"].map(
    (field): [string, Record<string, unknown>] => [`champ non signé : ${field}`,
      other("openid.signed", good()["openid.signed"]!.split(",").filter((f) => f !== field).join(","))]),
])("refus : %s, sans interroger Steam", async (_name, query) => {
  const steam = fakeSteam();
  expect(await verify(query, { fetch: steam.fetch })).toEqual({ ok: false, reason: "refused" });
  expect(steam.calls).toHaveLength(0);
});

test("refus sans cookie d'état", async () => {
  expect((await verify(good(), { state: undefined })).ok).toBe(false);
});

test.each<[string, FetchLike]>([
  ["is_valid:false", fakeSteam("is_valid:false\n").fetch],
  ["is_valid:true noyé dans une autre ligne", fakeSteam("error:is_valid:true?\n").fetch],
  ["redirection", fakeSteam("is_valid:true", 302).fetch],
  ["erreur 500", fakeSteam("is_valid:true", 500).fetch],
  ["Steam injoignable", async () => { throw new TypeError("fetch failed"); }],
])("refus : %s", async (_name, fetch) => {
  expect(await verify(good(), { fetch })).toEqual({ ok: false, reason: "refused" });
});

test("nonce déjà vu : refus ; il n'est retenu qu'après l'accord de Steam", async () => {
  const seen: string[] = [];
  const run = (answer: string) => verifyCallback({
    query: good(), baseUrl, state: "etat", fetch: fakeSteam(answer).fetch, now: NOW,
    useNonce: async (nonce) => (seen.push(nonce), false),
  });
  expect((await run("is_valid:false\n")).ok).toBe(false);
  expect(seen).toEqual([]);
  expect((await run("is_valid:true\n")).ok).toBe(false);
  expect(seen).toEqual([good()["openid.response_nonce"]]);
});
