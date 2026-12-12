/** Calendrier de l'application : jours et heures de Paris, semaines du lundi au dimanche. */
const PARIS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});
export const COLLECT_HOUR = 5;
const DAY_MS = 86_400_000;

function parisParts(date: Date): { day: string; hour: number } {
  const parts = Object.fromEntries(PARIS.formatToParts(date).map((p) => [p.type, p.value]));
  return { day: `${parts["year"]}-${parts["month"]}-${parts["day"]}`, hour: Number(parts["hour"]) };
}

export const parisDate = (now: Date): string => parisParts(now).day;

const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export function weekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 : dimanche
  return shift(day, -((weekday + 6) % 7));
}

function collectTime(day: string): Date {
  // Paris est à UTC+1 ou UTC+2 ; 5 h existe une seule fois chaque jour.
  const utc = Date.parse(`${day}T0${COLLECT_HOUR}:00:00Z`);
  for (const offset of [2, 1]) {
    const candidate = new Date(utc - offset * 3_600_000);
    if (parisParts(candidate).hour === COLLECT_HOUR) return candidate;
  }
  throw new Error(`heure de collecte introuvable le ${day}`);
}

/** Le dernier 5 h de Paris déjà passé, plus un décalage (créneau propre à un pays, moins de 24 h). */
export function lastDue(now: Date, offsetMs = 0): Date {
  const day = parisDate(now);
  // Hier, aujourd'hui puis avant-hier : le décalage peut repousser le créneau d'un jour à l'autre.
  for (const back of [0, 1, 2]) {
    const slot = new Date(collectTime(shift(day, -back)).getTime() + offsetMs);
    if (slot <= now) return slot;
  }
  throw new Error("créneau de collecte introuvable");
}
