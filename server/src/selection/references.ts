/** Les jeux « de référence » d'un compte : ceux qu'il aime (poids de 0 à 1) et ceux qu'il écarte. */
import type { GameInfo, OwnedGame } from "../steam/models.ts";
import { DAY_MS, decay } from "./desires.ts";

export interface Reference {
  appid: number;
  /** Absent pour un souhait hors promo : il pèse dans le score mais ne devient jamais la raison affichée. */
  name: string | null;
  kind: "played" | "liked" | "wishlist";
  weight: number;
  info: GameInfo;
}
export interface NegativeReference { appid: number; weight: number; info: GameInfo }

export const MAX_POSITIVES = 40;
export const MAX_NEGATIVES = 20;
const FOLLOW_HALF_LIFE_DAYS = 30;
const WISHLIST_WEIGHT = 0.6;
const RECENT_BOOST = 0.5;
const FULL_RECENT_MINUTES = 600;
/** Essayé puis lâché : moins de 90 minutes au total et rien ces deux dernières semaines. */
const DROPPED_UNDER_MINUTES = 90;
const DROPPED_WEIGHT = 0.3;

function percentile90(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]!;
}

export function buildReferences(input: {
  now: Date;
  owned: readonly OwnedGame[];
  infos: ReadonlyMap<number, GameInfo>;
  follows: readonly { appid: number; name: string; at: Date }[];
  wishlist: readonly { appid: number; name: string | null }[];
  hidden: readonly number[];
}): { positives: Reference[]; negatives: NegativeReference[] } {
  const { now, infos } = input;
  const hidden = new Set(input.hidden);
  const scale = Math.log1p(percentile90(input.owned.map((g) => g.playtimeMinutes).filter((m) => m > 0)));
  const positives = new Map<number, Reference>();
  const negatives = new Map<number, NegativeReference>();
  const offer = (ref: Omit<Reference, "info">) => {
    const info = infos.get(ref.appid);
    if (!info || ref.weight <= 0 || hidden.has(ref.appid)) return;
    const kept = positives.get(ref.appid);
    if (!kept || ref.weight > kept.weight) positives.set(ref.appid, { ...ref, name: ref.name ?? kept?.name ?? null, info });
  };
  for (const g of input.owned) {
    if (hidden.has(g.appid)) continue;
    const info = infos.get(g.appid);
    const recent = g.recentMinutes ?? 0;
    if (g.playtimeMinutes > 0 && g.playtimeMinutes < DROPPED_UNDER_MINUTES && recent <= 0) {
      if (info) negatives.set(g.appid, { appid: g.appid, weight: DROPPED_WEIGHT, info });
      continue;
    }
    if (g.playtimeMinutes <= 0 || scale <= 0) continue;
    const boost = 1 + RECENT_BOOST * Math.min(1, Math.max(0, recent) / FULL_RECENT_MINUTES);
    offer({ appid: g.appid, name: g.name, kind: "played", weight: Math.min(1, (Math.log1p(g.playtimeMinutes) / scale) * boost) });
  }
  for (const f of input.follows) {
    offer({ appid: f.appid, name: f.name, kind: "liked", weight: decay((now.getTime() - f.at.getTime()) / DAY_MS, FOLLOW_HALF_LIFE_DAYS) });
  }
  for (const w of input.wishlist) offer({ appid: w.appid, name: w.name, kind: "wishlist", weight: WISHLIST_WEIGHT });
  for (const appid of hidden) {
    const info = infos.get(appid);
    if (info) negatives.set(appid, { appid, weight: 1, info });
  }
  const byWeight = <T extends { appid: number; weight: number }>(a: T, b: T) => b.weight - a.weight || a.appid - b.appid;
  return {
    positives: [...positives.values()].sort(byWeight).slice(0, MAX_POSITIVES),
    negatives: [...negatives.values()].sort(byWeight).slice(0, MAX_NEGATIVES),
  };
}
