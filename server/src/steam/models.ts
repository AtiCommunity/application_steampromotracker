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
}

export interface LibraryResult {
  /** `null` : bibliothèque inaccessible, à ne jamais confondre avec une bibliothèque vide. */
  readonly games: readonly OwnedGame[] | null;
  readonly source: "personal" | "server" | null;
  readonly personalKeyInvalid: boolean;
}
