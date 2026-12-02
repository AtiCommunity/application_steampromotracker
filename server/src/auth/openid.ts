/** Connexion « Se connecter avec Steam » (OpenID 2.0). */
import type { FetchLike } from "../steam/http.ts";

export const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const NS = "http://specs.openid.net/auth/2.0";
const SELECT = `${NS}/identifier_select`;
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
const SIGNED = ["op_endpoint", "claimed_id", "identity", "return_to", "response_nonce"];
const NONCE_WINDOW_MS = 5 * 60_000;

const returnTo = (baseUrl: URL, state: string) =>
  `${baseUrl.origin}/api/auth/steam/callback?state=${encodeURIComponent(state)}`;

export function loginUrl(baseUrl: URL, state: string): string {
  const url = new URL(STEAM_OPENID);
  url.search = new URLSearchParams({
    "openid.ns": NS,
    "openid.mode": "checkid_setup",
    "openid.identity": SELECT,
    "openid.claimed_id": SELECT,
    "openid.return_to": returnTo(baseUrl, state),
    "openid.realm": baseUrl.origin,
  }).toString();
  return url.href;
}

export type Verification = { ok: true; steamid: string } | { ok: false; reason: "refused" };

export async function verifyCallback(options: {
  query: Record<string, unknown>;
  baseUrl: URL;
  state: string | undefined;
  fetch: FetchLike;
  useNonce: (nonce: string) => Promise<boolean>;
  now: Date;
}): Promise<Verification> {
  const refused: Verification = { ok: false, reason: "refused" };
  const { baseUrl, state } = options;
  // Un paramètre répété arrive en tableau : tout est refusé.
  if (!Object.values(options.query).every((value) => typeof value === "string")) return refused;
  const query = options.query as Record<string, string>;
  const field = (name: string) => query[`openid.${name}`] ?? "";

  if (!state || query["state"] !== state) return refused;
  if (field("mode") !== "id_res" || field("op_endpoint") !== STEAM_OPENID) return refused;
  if (field("return_to") !== returnTo(baseUrl, state)) return refused;
  const steamid = CLAIMED_ID.exec(field("claimed_id"))?.[1];
  if (!steamid || field("identity") !== field("claimed_id")) return refused;
  const signed = field("signed").split(",");
  if (!SIGNED.every((name) => signed.includes(name))) return refused;
  const nonce = field("response_nonce");
  const issued = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ/.exec(nonce)?.[0];
  const age = options.now.getTime() - Date.parse(issued ?? "");
  if (!(Math.abs(age) <= NONCE_WINDOW_MS) || nonce.length > 255) return refused;

  if (!(await confirmedBySteam(query, options.fetch))) return refused;
  return (await options.useNonce(nonce)) ? { ok: true, steamid } : refused;
}

/** Seul Steam peut dire que la signature est la sienne. */
async function confirmedBySteam(query: Record<string, string>, fetch: FetchLike): Promise<boolean> {
  const body = new URLSearchParams(Object.entries(query).filter(([name]) => name.startsWith("openid.")));
  body.set("openid.mode", "check_authentication");
  try {
    const response = await fetch(STEAM_OPENID, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status !== 200) return false;
    return (await response.text()).split("\n").includes("is_valid:true");
  } catch {
    return false;
  }
}
