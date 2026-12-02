import type { Game, Locale } from "../../../server/src/api.ts";
import { formatDate } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { MarkButtons } from "./MarkButtons.tsx";
import { Tags } from "./Tags.tsx";
import { PriceBlock } from "./PriceBlock.tsx";

/** Le contenu d'un jeu, commun à la fiche et à l'aperçu. */
export function GameDetails({ game, locale, t, headingId }: {
  game: Game; locale: Locale; t: Translate; headingId: string;
}) {
  return (
    <>
      <GameArt key={game.appid} src={game.imageUrl} name={game.name} />
      <div className="sheet-body">
        <h2 id={headingId}>{game.name}</h2>
        <p className="tile-meta">
          <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
          {game.isNew && !game.endedAt && <span className="badge">{t("game.new")}</span>}
          {game.endedAt && <span className="badge badge-ended">{t("game.ended")}</span>}
        </p>
        <Tags tags={game.tags} t={t} />
        <PriceBlock game={game} locale={locale} t={t} />
        {game.endedAt
          ? <p>{t("sheet.endedOn", { date: formatDate(game.endedAt, locale) })}</p>
          : game.endsAt && <p>{t("sheet.endsAt", { date: formatDate(game.endsAt, locale) })}</p>}
        <p className="muted">{t("sheet.collectedAt", { date: formatDate(game.collectedAt, locale) })}</p>
        <MarkButtons game={game} t={t} describedBy={headingId} labelled />
        <a className="button sheet-store" href={game.storeUrl} target="_blank" rel="noopener noreferrer">{t("sheet.store")}</a>
      </div>
    </>
  );
}
