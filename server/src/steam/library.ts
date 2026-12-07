import { SteamFormatError, SteamKeyRejected } from "./errors.ts";
import type { JsonGetter } from "./http.ts";
import type { LibraryResult, OwnedGame } from "./models.ts";
import { LIBRARY_URL, libraryParams } from "./requests.ts";
import { asCount, asObject } from "./values.ts";

export type { LibraryResult, OwnedGame } from "./models.ts";

const unknownFormat = () => new SteamFormatError("réponse de bibliothèque au format inconnu");

function readGame(value: unknown): OwnedGame {
  const game = asObject(value);
  const appid = asCount(game?.["appid"]);
  // Sans identifiant, un jeu possédé serait proposé comme non possédé : on refuse tout.
  if (appid === null) throw unknownFormat();
  const name = game?.["name"];
  return {
    appid,
    name: typeof name === "string" ? name : "",
    playtimeMinutes: asCount(game?.["playtime_forever"]) ?? 0,
    recentMinutes: asCount(game?.["playtime_2weeks"]) ?? 0,
  };
}

export async function fetchLibrary(http: JsonGetter, key: string, steamid: string): Promise<OwnedGame[] | null> {
  const response = asObject((await http.getJson(LIBRARY_URL, libraryParams(key, steamid)))["response"]);
  if (!response) throw unknownFormat();
  // Réponse vide = inaccessible (forme supposée, pas encore vérifiée sur un autre compte).
  if (Object.keys(response).length === 0) return null;
  const count = asCount(response["game_count"]);
  const games = response["games"];
  if (count === 0 && games === undefined) return [];
  if (!Array.isArray(games)) throw unknownFormat();
  // Un temps de jeu absent partout signale un changement de format, pas des jeux jamais lancés.
  if (games.length > 0 && games.every((g) => asCount(asObject(g)?.["playtime_forever"]) === null)) {
    throw unknownFormat();
  }
  return games.map(readGame);
}

export async function resolveLibrary(
  http: JsonGetter,
  serverKey: string,
  personalKey: string | null,
  steamid: string,
): Promise<LibraryResult> {
  let personalKeyInvalid = false;
  if (personalKey) {
    try {
      const games = await fetchLibrary(http, personalKey, steamid);
      if (games) return { games, source: "personal", personalKeyInvalid };
    } catch (error) {
      if (!(error instanceof SteamKeyRejected)) throw error;
      personalKeyInvalid = true;
    }
  }
  const games = await fetchLibrary(http, serverKey, steamid);
  return { games, source: games ? "server" : null, personalKeyInvalid };
}
