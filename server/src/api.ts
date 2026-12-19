/**
 * Contrat de l'API, partagé avec l'application web.
 * Types seuls (le seul import est un type) : le navigateur n'embarque rien du serveur.
 */
export type Country =
  "FR" | "US" | "GB" | "CA" | "AU" | "CH" | "PL" | "BR" | "JP" | "DE" | "NO" | "ID" | "MY" | "PH" | "SG" | "TH" | "VN" | "KR" | "TR" | "UA" | "MX" | "NZ" | "CN" | "IN" | "CL" | "PE" | "CO" | "ZA" | "HK" | "TW" | "SA" | "AE" | "IL" | "KZ" | "KW" | "QA" | "CR" | "UY" | "RU";
import type { Locale } from "./locales.ts";
export type { Locale };

/** Pays géré qui correspond à l'IP du visiteur ; `null` si inconnu ou hors des pays gérés. */
export interface GeoResponse {
  country: Country | null;
}

export type FailureReason =
  "steam_unavailable" | "steam_key_rejected" | "steam_format" | "library_inaccessible" | "internal";

export interface Profile {
  steamid: string;
  personaName: string | null;
  country: Country;
  /** Pays déduit pour le compte à sa création (profil Steam, sinon IP) ; null si inconnu. */
  detectedCountry: Country | null;
  minDiscount: number;
  locale: Locale;
  notifyFollow: boolean;
  notifyWishlist: boolean;
  notifyTaste: boolean;
  /** Résumé : nouveautés, grosses remises, mieux notés et derniers jours du site (désactivé par défaut). */
  notifySite: boolean;
  notifyHour: number;
  /** Masque les jeux à étiquette de contenu adulte (actif par défaut). */
  hideAdult: boolean;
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
  /** Faux tant que le catalogue du pays du compte n'a jamais été collecté (absent : prêt). */
  catalogReady?: boolean;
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
  /** Le compte suit ce jeu. */
  followed: boolean;
  /** Le jeu est dans la bibliothèque du compte (« Tout » le montre alors avec un repère). */
  owned?: boolean;
  endedAt: string | null;
  endsAt: string | null;
  collectedAt: string;
  storeUrl: string;
  /**
   * Pourquoi « Pour vous » (et « Tout » classé par goûts) propose ce jeu : le jeu de référence le plus proche.
   * Absent ailleurs, pour un visiteur, et sans nom à afficher.
   */
  reason?: { kind: "played" | "liked" | "wishlist"; appid: number; name: string };
}

/** Les catégories de la semaine ; chacune est une liste du catalogue, lue page par page. */
export type ListCategory = "forYou" | "topRated" | "discounts" | "news" | "ending" | "gifts" | "all" | "followed" | "wishlist";
/** « recommended » : l'ordre propre à la catégorie. */
export type ListSort = "recommended" | "discount" | "price" | "reviews" | "remaining" | "added" | "name";
/** Sens d'un tri choisi ; sans sens, chaque tri a le sien (remise et avis : décroissant, prix et nom : croissant). */
export type ListDirection = "asc" | "desc";

export interface WeekResponse {
  weekStart: string;
  /** La remise minimale du compte, appliquée à toutes les listes. */
  minDiscount: number;
  /** Jeux de la semaine (hors les siens) que la remise minimale garde. */
  total: number;
  /** Jeux de la semaine (hors les siens) que la remise minimale masque. */
  hidden: number;
  /** Faux : « Pour vous » suit les avis, faute de temps de jeu pour deviner les goûts. Vrai sans collection. */
  taste: boolean;
  /** État de la liste de souhaits à la dernière collecte de la semaine : « ok » lue, « stale » ancienne, « private » privée, « none » pas encore lue. */
  wishlistState: "ok" | "stale" | "private" | "none";
  /** Les premiers jeux en cours de chaque catégorie, pour l'accueil. */
  leads: Record<"forYou" | "topRated" | "discounts" | "news" | "ending" | "gifts" | "wishlist" | "followed", Game[]>;
}

/** L'aperçu de l'accueil pour un visiteur sans compte : le catalogue de son pays (ou de FR, puis US, à défaut de relevé). */
export interface PublicHomeResponse {
  weekStart: string | null;
  country: Country;
  locale: Locale;
  /** Les pays dont le catalogue existe : seuls ceux-là sont à proposer. */
  countries: Country[];
  leads: Record<"discounts" | "topRated" | "news" | "ending", Game[]>;
}

/** L'arrivée d'un compte : tout ce qu'il faut pour afficher l'accueil, en un seul appel. */
export interface HomeResponse {
  profile: Profile;
  weeks: WeeksResponse;
  /** La semaine la plus récente de `weeks`, ou null si le compte n'a encore aucune liste. */
  week: WeekResponse | null;
}

/** Une page d'une catégorie. */
/** L'historique d'un visiteur : les semaines relevées au pays choisi. */
export interface PublicWeeksResponse {
  country: Country;
  locale: Locale;
  countries: Country[];
  weeks: WeekSummary[];
}

export interface ListResponse {
  /** Nombre de jeux correspondant à la recherche, toutes pages confondues. */
  total: number;
  games: Game[];
}

/** Les étiquettes les plus présentes de la semaine, avec le nombre de jeux visibles qui les portent. */
export interface TagsResponse {
  tags: { id: number; name: string; count: number }[];
}

export type MarkKind = "follow" | "hide";

export interface Mark {
  appid: number;
  name: string;
}

/** Une étiquette des envies du moment ; `weight` de 0 à 1 pour une détectée. */
export interface InterestTag { tagId: number; name: string; weight: number }

/** Les envies du moment : étiquettes détectées (les plus fortes, épinglées exclues), épinglées et retirées. */
export interface InterestsResponse {
  detected: InterestTag[];
  pinned: InterestTag[];
  dropped: InterestTag[];
}

/** Les jeux que le compte suit et ceux qu'il masque. */
export interface MarksResponse {
  follow: Mark[];
  hide: Mark[];
}

/** Un point de l'historique : une semaine relevée par le serveur. */
export interface PricePoint {
  weekStart: string;
  discountPct: number;
  bestDiscountPct: number;
  finalCents: number;
  originalCents: number;
}

/** Les prix qu'a relevés ce serveur pour un jeu (26 semaines au plus) ; le plus bas ne vaut que depuis `sinceWeek`. */
export interface PriceHistory {
  points: PricePoint[];
  lowestCents: number | null;
  lowestWeek: string | null;
  sinceWeek: string | null;
}

export type PushTestResult = { result: "sent" | "gone" | "failed" };

/** Un appareil connecté : une session ouverte du compte. */
export interface PushDevice {
  id: number;
  /** Nom lisible donné par l'appareil, ou null tant qu'il ne l'a pas annoncé. */
  name: string | null;
  /** C'est l'appareil qui a posé la question. */
  current: boolean;
  /** « on » : activées ; « off » : désactivées depuis la liste ; « none » : jamais demandées. */
  notifications: "on" | "off" | "none";
  createdAt: string;
  lastSeenAt: string | null;
}

export interface PushDevicesResponse {
  devices: PushDevice[];
}

export type ApiErrorCode =
  | "invalid_request" | "too_many_requests" | "internal" | "not_signed_in" | "bad_origin" | "not_found"
  | "invalid_key_format" | "unsupported_push_service" | "unknown_subscription" | "too_many_marks";

/** Un fichier vidéo d'un trailer : « application/vnd.apple.mpegurl » est un flux adaptatif (HLS). */
export interface TrailerSource {
  src: string;
  type: "video/mp4" | "video/webm" | "application/vnd.apple.mpegurl";
}

/** Un trailer d'un jeu : l'affiche et ses fichiers vidéo, du meilleur au plus modeste ; le lecteur essaie le suivant en cas d'échec. */
export interface GameTrailer {
  name: string;
  poster: string | null;
  sources: TrailerSource[];
}

/** Les captures d'écran et les trailers de Steam pour un jeu (listes vides : rien à montrer). */
export interface GameMedia {
  trailers: GameTrailer[];
  screenshots: { thumb: string; full: string }[];
}

// --- Statistiques d'administration (/api/admin/*) ---
export interface AdminOverview {
  totals: { accounts: number; newAccounts7: number; active1: number; active7: number; active30: number;
    visitors30: number; pushDevices: number; pushAccounts: number };
  daily: Array<{ day: string; accounts: number; visitors: number }>;
  countries: Array<{ key: string; hits: number }>;
  locales: Array<{ key: string; hits: number }>;
  devices: Array<{ key: string; hits: number }>;
  views: Array<{ key: string; hits: number }>;
  /** Pages lues par rubrique et par jour (courbes de la page des statistiques). */
  viewsDaily: Array<{ day: string; key: string; hits: number }>;
  status: Array<{ day: string; key: string; hits: number }>;
}
export interface AdminAccountRow {
  id: number; steamid: string; personaName: string | null; createdAt: string; disabled: boolean;
  country: string; locale: string; lastSeen: string | null; devices: number;
}
export interface AdminAccountDetail extends AdminAccountRow {
  visits: Array<{ day: string; hits: number }>;
  views: Array<{ key: string; hits: number }>;
  sessions: Array<{ name: string | null; createdAt: string; lastSeenAt: string | null; notifications: "none" | "on" | "off" }>;
  notify: { follow: boolean; wishlist: boolean; taste: boolean; hour: number };
}
export interface AdminDevice { id: number; label: string | null; createdAt: string; lastSeenAt: string | null; current: boolean }
