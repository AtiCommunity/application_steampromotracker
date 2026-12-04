import type { Game } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/** « Terminée » l'emporte sur « Nouveau ». L'étiquette se pose dans le coin haut gauche de la carte (`.tile`). */
export function StateBadge({ game, t }: { game: Game; t: Translate }) {
  if (game.endedAt) return <span className="badge badge-corner badge-ended">{t("game.ended")}</span>;
  return game.isNew ? <span className="badge badge-corner">{t("game.new")}</span> : null;
}
