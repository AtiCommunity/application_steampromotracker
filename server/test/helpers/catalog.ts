import type { CatalogEntry, GameInfo } from "../../src/steam/models.ts";

export const info = (appid: number, over: Partial<GameInfo> = {}): GameInfo => ({
  appid, tagIds: [], reviewPercent: 80, reviewCount: 100, imageUrl: null, isGame: true, ...over,
});

export function entry(appid: number, over: Partial<GameInfo> & { discountPct?: number } = {}): CatalogEntry {
  const { discountPct = 60, ...rest } = over;
  return {
    deal: { appid, name: `Jeu ${appid}`, discountPct, finalCents: 400, originalCents: 1000,
      formattedPrice: "4,00€", endsAt: null },
    info: info(appid, rest),
  };
}
