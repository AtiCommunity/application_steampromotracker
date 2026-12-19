import type { Game, Locale } from "../../../server/src/api.ts";
import type { Api } from "../api/client.ts";
import { isEnded, useGameClock } from "../data/clock.ts";
import { useLiveInfo } from "../data/liveContext.ts";
import { useOpenGame } from "../data/useOpenGame.ts";
import { useHistory } from "../data/useHistory.ts";
import { useMedia } from "../data/useMedia.ts";
import { formatDate } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import { Gallery } from "./Gallery.tsx";
import { GameArt } from "./GameArt.tsx";
import { MarkMenu } from "./MarkMenu.tsx";
import { Tags } from "./Tags.tsx";
import { Reason } from "./Reason.tsx";
import { PriceBlock } from "./PriceBlock.tsx";
import { PriceChart } from "./PriceChart.tsx";
import { OwnedMarks } from "./OwnedMarks.tsx";
import { StateBadge } from "./StateBadge.tsx";

/** Le contenu d'un jeu, commun à la fiche et à l'aperçu. */
export function GameDetails({ game: listed, locale, t, headingId, api, offline = false, visitorCountry }: {
  game: Game; locale: Locale; t: Translate; headingId: string;
  /** Sans lui, pas d'historique de prix. */
  api?: Api; offline?: boolean;
  /** Visiteur : l'historique est lu sur la route publique, au pays choisi. */
  visitorCountry?: string;
}) {
  const { shown: game, fresh, gone, apply } = useOpenGame(listed, api, offline, useLiveInfo());
  const history = useHistory(api, game.appid, offline, visitorCountry);
  const media = useMedia(api, game.appid, offline, visitorCountry !== undefined);
  const ended = isEnded(game, useGameClock(game));
  return (
    <>
      {media
        ? <Gallery key={game.appid} media={media} cover={game.imageUrl} t={t} />
        : <GameArt key={game.appid} src={game.imageUrl} name={game.name} wide />}
      <div className="sheet-body">
        <div className="sheet-head">
          <h2 id={headingId}>{game.name}</h2>
          <MarkMenu game={game} t={t} describedBy={headingId} />
        </div>
        <p className="tile-meta">
          <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
          <StateBadge game={game} t={t} corner={false} /><OwnedMarks game={game} t={t} />
        </p>
        {(fresh || gone) && (
          <p className="notice sheet-changed" role="status">
            {fresh
              ? <span>{fresh.finalCents !== game.finalCents || fresh.discountPct !== game.discountPct
                ? t("game.priceChanged", { price: fresh.formattedPrice, discount: fresh.discountPct })
                : t("game.dealChanged")}</span>
              : <span>{t("game.noLongerListed")}</span>}
            {fresh && <button type="button" className="button" onClick={apply}>{t("game.update")}</button>}
          </p>
        )}
        <div className="sheet-blocks">
          <section className="sheet-card sheet-offer" aria-label={t("sheet.offer")}>
            <h3 className="sheet-card-title">{t("sheet.offer")}</h3>
            <PriceBlock game={game} locale={locale} t={t} />
            {ended
              ? <p>{t("sheet.endedOn", { date: formatDate(game.endedAt ?? game.endsAt!, locale) })}</p>
              : game.endsAt && <p>{t("sheet.endsAt", { date: formatDate(game.endsAt, locale) })}</p>}
            <a className="button sheet-store" href={game.storeUrl} target="_blank" rel="noopener noreferrer">{t("sheet.store")}</a>
            <p className="muted">{t("sheet.collectedAt", { date: formatDate(game.collectedAt, locale) })}</p>
          </section>
          {history && (
            <section className="sheet-card sheet-chart">
              <PriceChart points={history.points} lowestCents={history.lowestCents} sinceWeek={history.sinceWeek}
                currentCents={game.finalCents} country={game.country} locale={locale} t={t} />
            </section>
          )}
          <section className="sheet-card sheet-about" aria-label={t("sheet.about")}>
            <h3 className="sheet-card-title">{t("sheet.about")}</h3>
            <Reason game={game} t={t} full />
            <Tags tags={game.tags} t={t} expandable />
          </section>
        </div>
      </div>
    </>
  );
}
