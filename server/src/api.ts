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
  /** La remise minimale du compte, appliquée aux nombres de jeux de `weeks`. */
  minDiscount: number;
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
  /** Toutes les étiquettes de la boutique, les plus votées d'abord, dans la langue du compte. */
  tags: string[];
  /** Apparu au dernier relevé du catalogue de la semaine, qui en avait déjà eu un. */
  isNew: boolean;
  /** Catégories où le jeu est entré lors d'au moins une collecte de la semaine. */
  forYou: boolean;
  topRated: boolean;
  topDiscount: boolean;
  endedAt: string | null;
  endsAt: string | null;
  collectedAt: string;
  storeUrl: string;
}

export interface WeekResponse {
  weekStart: string;
  /** Toujours vrai : conservé pour les versions de l'application qui le lisent encore. */
  ranked: boolean;
  /** La remise minimale du compte, appliquée à `games`. */
  minDiscount: number;
  /** Jeux de la semaine masqués parce que leur dernier relevé est sous ce seuil. */
  hidden: number;
  games: Game[];
  /** « À offrir » : jeux de la bibliothèque du compte en promo cette semaine, dès sa remise minimale. */
  gifts: Game[];
  /** Faux : « Pour vous » suit les avis, faute de temps de jeu pour deviner les goûts. Vrai sans collection. */
  taste: boolean;
}

export type AllSort = "discount" | "price" | "reviews" | "name";

/** Une page de « Tout » : le catalogue de la semaine, sans les jeux du compte. */
export interface AllResponse {
  /** Nombre de jeux correspondant à la recherche, toutes pages confondues. */
  total: number;
  games: Game[];
}

export type PushTestResult = { result: "sent" | "gone" | "failed" };

export type ApiErrorCode =
  | "invalid_request" | "too_many_requests" | "internal" | "not_signed_in" | "bad_origin" | "not_found"
  | "invalid_key_format" | "unsupported_push_service" | "unknown_subscription";
