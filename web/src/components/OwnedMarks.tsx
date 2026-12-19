import type { Game } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/** Le repère « Possédé » d'un jeu de la bibliothèque du compte. */
export function OwnedMarks({ game, t }: { game: Game; t: Translate }) {
  return game.owned ? <span className="pill-owned">{t("game.owned")}</span> : null;
}
