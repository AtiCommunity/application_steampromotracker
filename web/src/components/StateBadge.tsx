import type { Game } from "../../../server/src/api.ts";
import { countdownMinutes, isEnded, useGameClock } from "../data/clock.ts";
import type { MessageKey, Translate } from "../i18n/index.ts";

export type GameState = "ended" | "lastDay" | "endingSoon" | "new";

const HOUR = 3_600_000;
const STATES: Record<GameState, { cls: string; key: MessageKey }> = {
  ended: { cls: "badge-ended", key: "game.ended" },
  lastDay: { cls: "badge-last", key: "game.lastDay" },
  endingSoon: { cls: "badge-soon", key: "game.endingSoon" },
  new: { cls: "", key: "game.new" },
};

/**
 * L'étiquette d'un jeu, une seule, par ordre d'urgence : Terminée, Dernier jour (moins de 24 h),
 * Se termine bientôt (moins de 3 jours), Nouveau. Une date de fin passée donne « Terminée » tout de suite,
 * sans attendre la collecte : si la promo revient (nouvelle période), la collecte suivante la redonne comme une promo normale.
 */
export function stateOf(game: Game, now: number): GameState | null {
  if (isEnded(game, now)) return "ended";
  if (game.endsAt) {
    const left = Date.parse(game.endsAt) - now;
    if (left > 0 && left < 24 * HOUR) return "lastDay";
    if (left >= 24 * HOUR && left < 72 * HOUR) return "endingSoon";
  }
  return game.isNew ? "new" : null;
}

/** Dans le coin haut gauche de la carte (`.tile`), ou en ligne (`corner={false}`) dans la fiche. */
export function StateBadge({ game, t, corner = true, now }: { game: Game; t: Translate; corner?: boolean; now?: number }) {
  const clock = useGameClock(game);
  const at = now ?? clock;
  const state = stateOf(game, at);
  if (!state) return null;
  const { cls, key } = STATES[state];
  // Dans la dernière heure, le temps restant remplace « Dernier jour » : « 42 min ».
  const minutes = state === "lastDay" ? countdownMinutes(game, at) : null;
  return <span className={["badge", corner && "badge-corner", cls].filter(Boolean).join(" ")}>{minutes === null ? t(key) : t("game.endsIn", { n: minutes })}</span>;
}
