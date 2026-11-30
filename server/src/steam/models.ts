export interface Deal {
  readonly appid: number;
  readonly name: string;
  readonly discountPct: number;
  readonly finalCents: number;
  readonly originalCents: number;
  readonly formattedPrice: string;
  readonly endsAt: Date | null;
}
