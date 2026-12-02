import { STEAM_OPENID } from "../../src/auth/openid.ts";
import type { FetchLike } from "../../src/steam/http.ts";

export const STEAMID = "76561197960287930";

/** Paramètres que Steam renverrait après une connexion réussie. */
export function callbackQuery(baseUrl: URL, state: string, now: Date, steamid = STEAMID): Record<string, string> {
  const claimed = `https://steamcommunity.com/openid/id/${steamid}`;
  return {
    state,
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": STEAM_OPENID,
    "openid.claimed_id": claimed,
    "openid.identity": claimed,
    "openid.return_to": `${baseUrl.origin}/api/auth/steam/callback?state=${state}`,
    "openid.response_nonce": `${now.toISOString().slice(0, 19)}Zabc${steamid}${state}`,
    "openid.assoc_handle": "1234",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "c2lnbmF0dXJl",
  };
}

/** Faux point de vérification de Steam, qui retient ce qu'il reçoit. */
export function fakeSteam(answer = "ns:http://specs.openid.net/auth/2.0\nis_valid:true\n", status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return new Response(answer, { status });
  };
  return { fetch, calls };
}
