/**
 * Contrat de l'API, partagé avec l'application web.
 * Types seuls : aucun import ni code, pour que le navigateur n'embarque rien du serveur.
 */
export type Country = "FR" | "US";
export type Locale = "fr" | "en";

export type FailureReason =
  "steam_unavailable" | "steam_key_rejected" | "steam_format" | "library_inaccessible" | "internal";

export interface Profile {
  steamid: string;
  personaName: string | null;
  country: Country;
  minDiscount: number;
  locale: Locale;
  hasPersonalKey: boolean;
  personalKeyInvalid: boolean;
}

export interface WeekSummary {
  weekStart: string;
  count: number;
}

export interface WeeksResponse {
  weeks: WeekSummary[];
  lastSuccessAt: string | null;
  lastFailure: { at: string; reason: FailureReason } | null;
  libraryWarning: { readAt: string } | null;
}

export interface Game {
  appid: number;
  name: string;
  discountPct: number;
  finalCents: number;
  originalCents: number;
  formattedPrice: string;
  country: Country;
  imageUrl: string | null;
  reviewPercent: number | null;
  reviewCount: number;
  isNew: boolean;
  endedAt: string | null;
  endsAt: string | null;
  collectedAt: string;
  storeUrl: string;
}

export interface WeekResponse {
  weekStart: string;
  games: Game[];
}

export type PushTestResult = { result: "sent" | "gone" | "failed" };

export type ApiErrorCode =
  | "invalid_request" | "too_many_requests" | "internal" | "not_signed_in" | "bad_origin" | "not_found"
  | "signup_expired" | "invalid_code" | "invalid_key_format" | "unsupported_push_service" | "unknown_subscription";
