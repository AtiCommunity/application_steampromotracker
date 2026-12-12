/** L'heure du site : celle de l'appareil, recalée sur celle du serveur, et les échéances d'un jeu. */
import { useEffect, useState } from "react";
import type { Game } from "../../../server/src/api.ts";

const MINUTE = 60_000;
const HOUR = 3_600_000;
/** Un `setTimeout` ne dépasse pas 2^31 − 1 ms (environ 24,8 jours). */
const MAX_WAIT = 2_147_483_647;

let offset = 0;
/** Vrai quand l'écart vient de l'heure exacte du flux (plus fine que l'en-tête `Date`). */
let exact = false;
const listeners = new Set<() => void>();
function change(ms: number) {
  const next = Number.isFinite(ms) ? ms : 0;
  if (next === offset) return;
  offset = next;
  listeners.forEach((listener) => listener());
}
/** Écart serveur − appareil, en millisecondes (un appareil en avance donne un écart négatif). */
export function setServerOffset(ms: number): void {
  exact = true;
  change(ms);
}
/** L'en-tête `Date` d'une réponse (à la seconde) : sert tant que le flux n'a pas donné l'heure exacte. */
export function observeServerDate(header: string | null): void {
  if (exact || !header) return;
  const time = Date.parse(header);
  if (!Number.isNaN(time)) change(Math.abs(time - Date.now()) < 5000 ? 0 : time - Date.now());
}
/** Pour les essais : retour à l'état de départ. */
export function resetServerOffset(): void { exact = false; change(0); }
export const nowMs = (): number => Date.now() + offset;

type Dates = Pick<Game, "endsAt" | "endedAt">;

/** Terminée : la collecte l'a constaté, ou l'heure de fin est passée (décision d'Antoine : le site n'attend pas la collecte). */
export function isEnded(game: Dates, now: number): boolean {
  return Boolean(game.endedAt) || (game.endsAt !== null && Date.parse(game.endsAt) <= now);
}

/** Les minutes restantes dans la dernière heure (1 à 60), sinon `null`. */
export function countdownMinutes(game: Dates, now: number): number | null {
  if (game.endedAt || !game.endsAt) return null;
  const left = Date.parse(game.endsAt) - now;
  return left > 0 && left <= HOUR ? Math.ceil(left / MINUTE) : null;
}

/** Le prochain instant où l'étiquette de ce jeu peut changer : 3 jours, 24 h, 1 h avant la fin, chaque minute ensuite, la fin. */
export function nextChange(game: Dates, now: number): number | null {
  if (game.endedAt || !game.endsAt) return null;
  const end = Date.parse(game.endsAt);
  if (Number.isNaN(end) || end <= now) return null;
  const left = end - now;
  if (left > HOUR) return [end - 72 * HOUR, end - 24 * HOUR, end - HOUR].find((at) => at > now) ?? end - HOUR;
  // Dans la dernière heure : la minute suivante, sans dépasser la fin.
  return Math.min(end, end - Math.floor((left - 1) / MINUTE) * MINUTE);
}

/** Le plus petit des délais jusqu'au prochain changement, ou `null` ; borné pour `setTimeout`. */
export function nextNowDeadline(games: readonly Dates[], now: number): number | null {
  let soonest: number | null = null;
  for (const game of games) {
    const at = nextChange(game, now);
    if (at !== null && (soonest === null || at < soonest)) soonest = at;
  }
  return soonest;
}

/**
 * L'heure à utiliser pour afficher ce jeu : elle ne se met à jour qu'aux instants où son étiquette peut changer
 * (jamais chaque seconde), donc une page de 50 cartes ne se réveille presque jamais.
 */
export function useGameClock(game: Dates): number {
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    const at = nextChange(game, now);
    if (at === null) return;
    const timer = setTimeout(() => setNow(nowMs()), Math.min(MAX_WAIT, Math.max(0, at - now) + 5));
    return () => clearTimeout(timer);
  }, [game.endsAt, game.endedAt, now]);
  // Un jeu relu (nouvelle date) repart de l'heure courante.
  useEffect(() => { setNow(nowMs()); }, [game.endsAt, game.endedAt]);
  // L'écart avec le serveur arrive après le premier rendu, et une veille ou un onglet en arrière-plan retarde les minuteurs.
  useEffect(() => {
    const refresh = () => setNow(nowMs());
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    listeners.add(refresh);
    document.addEventListener("visibilitychange", visible);
    return () => { listeners.delete(refresh); document.removeEventListener("visibilitychange", visible); };
  }, []);
  return now;
}

/** L'heure pour une liste : elle ne change qu'à la prochaine étiquette d'un de ses jeux (ex. pour retirer les promos qui se terminent). */
export function useListClock(games: readonly Dates[]): number {
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    const at = nextNowDeadline(games, now);
    if (at === null) return;
    const timer = setTimeout(() => setNow(nowMs()), Math.min(MAX_WAIT, Math.max(0, at - now) + 5));
    return () => clearTimeout(timer);
  }, [games, now]);
  useEffect(() => {
    const refresh = () => setNow(nowMs());
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    listeners.add(refresh);
    document.addEventListener("visibilitychange", visible);
    return () => { listeners.delete(refresh); document.removeEventListener("visibilitychange", visible); };
  }, []);
  return now;
}
