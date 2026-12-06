/** Bibliothèque et liste de souhaits fictives d'un compte, stables d'un jour à l'autre (tirées de son SteamID). */
import type { AccountSource } from "../collect/classify.ts";
import type { OwnedGame } from "../steam/models.ts";
import { demoGames, unit } from "./data.ts";

export const DEMO_LIBRARY_SIZE = 25;
export const DEMO_WISHLIST_SIZE = 8;

function seedOf(steamid: string): number {
  let h = 17;
  for (const ch of steamid) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return h;
}

export class DemoAccountSource implements AccountSource {
  readonly #games = demoGames();

  /** Les jeux dans l'ordre propre au compte : le tri sert aux deux listes, sans jeu commun. */
  #ranked(steamid: string) {
    const seed = seedOf(steamid);
    return [...this.#games].sort((a, b) => unit(seed, a.index) - unit(seed, b.index));
  }

  library(steamid: string): OwnedGame[] {
    const seed = seedOf(steamid);
    return this.#ranked(steamid).slice(0, DEMO_LIBRARY_SIZE).map((g, k) => ({
      appid: g.appid, name: g.nameEn,
      // Quelques jeux jamais lancés, les autres de quelques minutes à plus de 1 000 heures.
      playtimeMinutes: k % 6 === 5 ? 0 : Math.floor(unit(seed, g.index + 1000) ** 3 * 70_000),
    }));
  }

  wishlist(steamid: string): number[] {
    return this.#ranked(steamid).slice(DEMO_LIBRARY_SIZE, DEMO_LIBRARY_SIZE + DEMO_WISHLIST_SIZE).map((g) => g.appid);
  }
}
