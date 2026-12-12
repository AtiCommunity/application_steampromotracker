import { SteamError, SteamKeyRejected } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { PLAYERS_URL, playersParams } from "./requests.ts";
import { asObject } from "./values.ts";

export interface PlayerInfo {
  personaName: string | null;
  /** Pays du profil (`loccountrycode`), présent seulement si le profil est public et le pays renseigné. */
  countryCode: string | null;
}

/** Nom et pays du profil. Facultatifs : une panne ne doit pas empêcher la connexion. */
export async function fetchPlayerInfo(http: JsonGetter, key: string, steamid: string): Promise<PlayerInfo> {
  try {
    const response = asObject((await http.getJson(PLAYERS_URL, playersParams(key, steamid)))["response"]);
    const players = response?.["players"];
    const player = Array.isArray(players) ? asObject(players[0]) : null;
    const name = player?.["personaname"];
    const code = player?.["loccountrycode"];
    return {
      personaName: typeof name === "string" && name !== "" ? name.slice(0, 64) : null,
      countryCode: typeof code === "string" && /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : null,
    };
  } catch (error) {
    if (!(error instanceof SteamError) || error instanceof SteamKeyRejected) throw error;
    return { personaName: null, countryCode: null };
  }
}

/** Nom affiché du compte. */
export async function fetchPersonaName(http: JsonGetter, key: string, steamid: string): Promise<string | null> {
  return (await fetchPlayerInfo(http, key, steamid)).personaName;
}
