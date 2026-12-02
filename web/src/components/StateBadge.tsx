import type { Game } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/** « Terminée » l'emporte sur « Nouveau ». */
export function StateBadge({ game, t }: { game: Game; t: Translate }) {
  if (game.endedAt) return <span className="badge badge-ended">{t("game.ended")}</span>;
  return game.isNew ? <span className="badge">{t("game.new")}</span> : null;
}
