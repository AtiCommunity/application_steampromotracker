import type { Game } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";

/** Les repères d'un jeu du compte : « Possédé », et « Acheté cette semaine-là » quand il est apparu dans la bibliothèque cette semaine-là. */
export function OwnedMarks({ game, t }: { game: Game; t: Translate }) {
  if (!game.owned && !game.boughtThisWeek) return null;
  return (
    <>
      {game.owned && <span className="pill-owned">{t("game.owned")}</span>}
      {game.boughtThisWeek && <span className="pill-owned pill-bought">{t("game.boughtThisWeek")}</span>}
    </>
  );
}
