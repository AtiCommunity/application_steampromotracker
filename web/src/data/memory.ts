/**
 * Ce que le site vient de lire, gardé en mémoire d'une section à l'autre : revenir sur l'accueil ou ouvrir
 * l'historique montre tout de suite la dernière lecture, au lieu d'un écran vide pendant deux appels au serveur.
 * Rien n'est écrit sur l'appareil ici (c'est le rôle de `device/store.ts`) ; tout est perdu en fermant la page.
 */
import type { Profile, PublicHomeResponse, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";

/** En deçà, la lecture est tenue pour à jour et le site ne redemande rien (même règle que le retour sur l'onglet). */
export const FRESH_MS = 300_000;

/** Semaines gardées en mémoire : au-delà, les plus anciennes lectures sont oubliées (une longue visite ne fait pas grossir la page). */
const MAX_WEEKS = 12;

interface Read<T> { data: T; at: number }

interface Memory {
  owner: string;
  weeks: Read<WeeksResponse> | null;
  weekReads: Map<string, Read<WeekResponse>>;
}

let memory: Memory | null = null;

/** Tout ce qui change ce que le serveur répond à un compte : un autre compte, pays, langue ou remise minimale. */
export const ownerOf = (profile: Pick<Profile, "steamid" | "country" | "locale" | "minDiscount">): string =>
  [profile.steamid, profile.country, profile.locale, profile.minDiscount].join("|");

function current(owner: string): Memory {
  if (!memory || memory.owner !== owner) memory = { owner, weeks: null, weekReads: new Map() };
  return memory;
}

export const rememberedWeeks = (owner: string): Read<WeeksResponse> | null => current(owner).weeks;
export const rememberedWeek = (owner: string, weekStart: string): Read<WeekResponse> | null =>
  current(owner).weekReads.get(weekStart) ?? null;

export function rememberWeeks(owner: string, data: WeeksResponse, now: number): void {
  current(owner).weeks = { data, at: now };
}

export function rememberWeek(owner: string, data: WeekResponse, now: number): void {
  const reads = current(owner).weekReads;
  reads.delete(data.weekStart); // la relue redevient la plus récente
  reads.set(data.weekStart, { data, at: now });
  while (reads.size > MAX_WEEKS) reads.delete(reads.keys().next().value as string);
}

export const isFresh = (read: { at: number } | null, now: number): boolean => read !== null && now - read.at < FRESH_MS;

/** Déconnexion, session expirée : rien ne doit rester pour le compte suivant. */
export function forgetMemory(): void {
  memory = null;
  arrival = null;
}

/**
 * L'accueil d'un visiteur lu dès l'arrivée, en même temps que la vérification de la session : la vue qui s'affiche
 * ensuite le reprend une fois (elle ne le garde pas, il vaut pour ce premier écran seulement).
 */
let arrival: { key: string; data: PublicHomeResponse } | null = null;
export const publicHomeKey = (country: string, locale: string): string => `${country}:${locale}`;
export function rememberArrivalHome(key: string, data: PublicHomeResponse): void {
  arrival = { key, data };
}
export function takeArrivalHome(key: string): PublicHomeResponse | null {
  const kept = arrival?.key === key ? arrival.data : null;
  arrival = null;
  return kept;
}
