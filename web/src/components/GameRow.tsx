import { useId } from "react";
import type { Game, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { MarkButtons } from "./MarkButtons.tsx";
import { PriceBlock } from "./PriceBlock.tsx";
import { LIST_TAGS, Tags } from "./Tags.tsx";
import { StateBadge } from "./StateBadge.tsx";
import { useGameLink } from "./useGameLink.ts";

/** « rating » : classement numéroté avec le nombre d'avis ; « discount » : la remise en grand. */
export type RowVariant = "plain" | "rating" | "discount";

export function GameRow({ game, variant, position, locale, t, selected = false, onOpen }: {
  game: Game; variant: RowVariant; position?: number; locale: Locale; t: Translate; selected?: boolean;
  onOpen(appid: number): void;
}) {
  const link = useGameLink(game.appid, onOpen);
  const nameId = useId();
  return (
    <li>
      <a className={`tile tile-row tile-row-${variant}${position !== undefined ? " tile-row-numbered" : ""}`} {...link} aria-current={selected ? "true" : undefined}>
        {position !== undefined && <span className="row-position">{position}</span>}
        <GameArt src={game.imageUrl} name={game.name} />
        <div className="row-body">
          <h3 id={nameId}>{game.name}</h3>
          <p className="tile-meta">
            <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
            {variant === "rating" && game.reviewPercent !== null &&
              <span className="row-count">{t("game.reviewCount", { count: game.reviewCount.toLocaleString(locale) })}</span>}
            <StateBadge game={game} t={t} />
          </p>
          <Tags tags={game.tags} t={t} limit={LIST_TAGS} />
        </div>
        <PriceBlock game={game} locale={locale} t={t} />
      </a>
      <MarkButtons game={game} t={t} describedBy={nameId} labelled={false} />
    </li>
  );
}
