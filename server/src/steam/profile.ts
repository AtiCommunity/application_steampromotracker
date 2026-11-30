import { SteamError, SteamKeyRejected } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import { PLAYERS_URL, playersParams } from "./requests.ts";
import { asObject } from "./values.ts";

/** Nom affiché du compte. Facultatif : une panne ne doit pas empêcher la connexion. */
export async function fetchPersonaName(http: JsonGetter, key: string, steamid: string): Promise<string | null> {
  try {
    const response = asObject((await http.getJson(PLAYERS_URL, playersParams(key, steamid)))["response"]);
    const players = response?.["players"];
    const name = Array.isArray(players) ? asObject(players[0])?.["personaname"] : undefined;
    return typeof name === "string" && name !== "" ? name.slice(0, 64) : null;
  } catch (error) {
    if (!(error instanceof SteamError) || error instanceof SteamKeyRejected) throw error;
    return null;
  }
}
