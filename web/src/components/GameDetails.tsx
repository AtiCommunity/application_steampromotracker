import type { Game, Locale } from "../../../server/src/api.ts";
import type { Api } from "../api/client.ts";
import { useHistory } from "../data/useHistory.ts";
import { formatDate } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { MarkMenu } from "./MarkMenu.tsx";
import { Tags } from "./Tags.tsx";
import { PriceBlock } from "./PriceBlock.tsx";
import { PriceChart } from "./PriceChart.tsx";

/** Le contenu d'un jeu, commun à la fiche et à l'aperçu. */
export function GameDetails({ game, locale, t, headingId, api, offline = false }: {
  game: Game; locale: Locale; t: Translate; headingId: string;
  /** Sans lui, pas d'historique de prix. */
  api?: Api; offline?: boolean;
}) {
  const history = useHistory(api, game.appid, offline);
  return (
    <>
      <GameArt key={game.appid} src={game.imageUrl} name={game.name} />
      <div className="sheet-body">
        <div className="sheet-head">
          <h2 id={headingId}>{game.name}</h2>
          <MarkMenu game={game} t={t} describedBy={headingId} />
        </div>
        <p className="tile-meta">
          <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
          {game.isNew && !game.endedAt && <span className="badge">{t("game.new")}</span>}
          {game.endedAt && <span className="badge badge-ended">{t("game.ended")}</span>}
        </p>
        <Tags tags={game.tags} t={t} expandable />
        <PriceBlock game={game} locale={locale} t={t} />
        {history && (
          <PriceChart points={history.points} lowestCents={history.lowestCents} sinceWeek={history.sinceWeek}
            currentCents={game.finalCents} country={game.country} locale={locale} t={t} />
        )}
        {game.endedAt
          ? <p>{t("sheet.endedOn", { date: formatDate(game.endedAt, locale) })}</p>
          : game.endsAt && <p>{t("sheet.endsAt", { date: formatDate(game.endsAt, locale) })}</p>}
        <p className="muted">{t("sheet.collectedAt", { date: formatDate(game.collectedAt, locale) })}</p>
        <a className="button sheet-store" href={game.storeUrl} target="_blank" rel="noopener noreferrer">{t("sheet.store")}</a>
      </div>
    </>
  );
}
