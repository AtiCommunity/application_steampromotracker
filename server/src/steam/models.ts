export interface Deal {
  readonly appid: number;
  readonly name: string;
  readonly discountPct: number;
  readonly finalCents: number;
  readonly originalCents: number;
  readonly formattedPrice: string;
  readonly endsAt: Date | null;
}

export interface OwnedGame {
  readonly appid: number;
  readonly name: string;
  readonly playtimeMinutes: number;
  /** Minutes jouées ces deux dernières semaines (`playtime_2weeks`) ; absent des bibliothèques gardées avant. */
  readonly recentMinutes?: number;
}

export interface LibraryResult {
  /** `null` : bibliothèque inaccessible, à ne jamais confondre avec une bibliothèque vide. */
  readonly games: readonly OwnedGame[] | null;
  readonly source: "personal" | "server" | null;
  readonly personalKeyInvalid: boolean;
}

export interface GameInfo {
  readonly appid: number;
  readonly tagIds: readonly number[];
  readonly reviewPercent: number | null;
  readonly reviewCount: number;
  readonly imageUrl: string | null;
  readonly isGame: boolean;
}

export interface CatalogEntry {
  readonly deal: Deal;
  readonly info: GameInfo;
}
